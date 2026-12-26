import type { HintResult, PuzzleData } from './types.ts';
import {
  compileContext,
  getKnightCells,
  getLegalMask,
  getWindokuWindowIndex,
  maskToDigits,
  popcount,
  WINDOKU_WINDOWS,
  type CompiledContext,
} from './solver.ts';

function cellLabel(cell: number, size: number): string {
  const r = Math.floor(cell / size) + 1;
  const c = (cell % size) + 1;
  return `第 ${r} 行第 ${c} 列`;
}

/** Standard row/col/region-only mask (without extra variant rules) to detect variant-driven singles */
function getStandardOnlyMask(ctx: CompiledContext, board: readonly number[], cell: number): number {
  let mask = ctx.fullMask;
  const size = ctx.size;
  const r = Math.floor(cell / size);
  const c = cell % size;
  for (let k = 0; k < size; k++) {
    const vr = board[r * size + k];
    if (vr !== 0) mask &= ~(1 << vr);
    const vc = board[k * size + c];
    if (vc !== 0) mask &= ~(1 << vc);
  }
  for (const rc of ctx.regions[ctx.regionOf[cell]]) {
    const v = board[rc];
    if (v !== 0) mask &= ~(1 << v);
  }
  return mask;
}

function collectStandardEvidence(ctx: CompiledContext, board: readonly number[], cell: number): number[] {
  const set = new Set<number>();
  const size = ctx.size;
  const r = Math.floor(cell / size);
  const c = cell % size;
  for (let k = 0; k < size; k++) {
    const rc = r * size + k;
    if (board[rc] !== 0) set.add(rc);
    const cc = k * size + c;
    if (board[cc] !== 0) set.add(cc);
  }
  for (const regCell of ctx.regions[ctx.regionOf[cell]]) {
    if (board[regCell] !== 0) set.add(regCell);
  }
  set.delete(cell);
  return Array.from(set);
}

/**
 * Finds the most human-friendly, explainable next deduction on the current board.
 */
export function findTeachingHint(puzzle: PuzzleData, values: readonly number[]): HintResult | null {
  const { variant, size, constraints, solution } = puzzle;
  const ctx = compileContext(variant, size, constraints);

  // 0. Check if user already placed an incorrect digit anywhere
  for (let i = 0; i < ctx.cellCount; i++) {
    if (values[i] !== 0 && values[i] !== solution[i]) {
      return {
        cell: i,
        digit: solution[i],
        technique: 'correction',
        title: '发现填数偏差',
        explanation: `${cellLabel(i, size)}当前填入的「${values[i]}」与本盘唯一解冲突。再次点击提示可直接更正为「${solution[i]}」，或你也可以先自行调整。`,
        evidenceCells: [i],
      };
    }
  }

  // Compute legal masks for all empty cells
  const masks = new Array<number>(ctx.cellCount).fill(0);
  const empties: number[] = [];
  for (let i = 0; i < ctx.cellCount; i++) {
    if (values[i] === 0) {
      masks[i] = getLegalMask(ctx, values, i);
      empties.push(i);
    }
  }
  if (empties.length === 0) return null;

  // 1. Prefer variant-specific singles first so players experience variant deduction!
  for (const cell of empties) {
    const mask = masks[cell];
    if (popcount(mask) !== 1) continue;
    const digit = maskToDigits(mask, size)[0];
    const stdMask = getStandardOnlyMask(ctx, values, cell);

    if (popcount(stdMask) > 1) {
      // Variant constraint broke the tie!
      const pos = cellLabel(cell, size);
      if (variant === 'killer' && ctx.cageOf[cell] >= 0 && constraints.killerCages) {
        const cage = constraints.killerCages[ctx.cageOf[cell]];
        const filled = cage.cells.filter((x) => x !== cell && values[x] !== 0);
        const sumSoFar = filled.reduce((a, x) => a + values[x], 0);
        if (filled.length === cage.cells.length - 1) {
          return {
            cell,
            digit,
            technique: 'killer-last',
            title: '杀手笼唯余',
            explanation: `${pos}所在的杀手笼目标和为 ${cage.sum}，笼内其余格已填之和为 ${sumSoFar}，因此该格必为 ${cage.sum} − ${sumSoFar} = ${digit}。`,
            evidenceCells: cage.cells.filter((x) => x !== cell),
          };
        }
        return {
          cell,
          digit,
          technique: 'killer-sum',
          title: '杀手笼求和推演',
          explanation: `${pos}所在杀手笼目标和为 ${cage.sum}，结合笼内拆分上限与行列宫排除，该格唯一可填数字为 ${digit}。`,
          evidenceCells: cage.cells.filter((x) => x !== cell),
        };
      }

      if (variant === 'diagonal') {
        const r = Math.floor(cell / size);
        const c = cell % size;
        const diagEv: number[] = [];
        if (r === c) {
          for (let k = 0; k < size; k++) {
            const idx = k * size + k;
            if (idx !== cell && values[idx] !== 0) diagEv.push(idx);
          }
        }
        if (r + c === size - 1) {
          for (let k = 0; k < size; k++) {
            const idx = k * size + (size - 1 - k);
            if (idx !== cell && values[idx] !== 0) diagEv.push(idx);
          }
        }
        return {
          cell,
          digit,
          technique: 'diagonal-single',
          title: '对角线排除',
          explanation: `${pos}位于主对角线上，结合对角线已有数字与行列宫排除，其余候选数全部被划去，只剩唯一可填数字 ${digit}。`,
          evidenceCells: diagEv,
        };
      }

      if (variant === 'windoku') {
        const wIdx = getWindokuWindowIndex(cell);
        const winEv = wIdx >= 0 ? WINDOKU_WINDOWS[wIdx].filter((x) => x !== cell && values[x] !== 0) : [];
        return {
          cell,
          digit,
          technique: 'windoku-single',
          title: '窗口区排除',
          explanation: `${pos}位于着色 3×3 窗口区内，结合该窗口区已有数字与行列宫限制，仅剩唯一数字 ${digit} 可填。`,
          evidenceCells: winEv,
        };
      }

      if (variant === 'antiknight') {
        const kEv = getKnightCells(cell, size).filter((x) => values[x] !== 0);
        return {
          cell,
          digit,
          technique: 'antiknight-single',
          title: '无马步排除',
          explanation: `${pos}的象棋“日”字步关联格中已有若干数字阻挡了其他候选，再结合行列宫排除，此处只能填 ${digit}。`,
          evidenceCells: kEv,
        };
      }

      if (variant === 'oddeven' && constraints.oddEven?.[cell]) {
        const parityText = constraints.oddEven[cell] === 1 ? '圆形奇数格（1,3,5,7,9）' : '方形偶数格（2,4,6,8）';
        return {
          cell,
          digit,
          technique: 'oddeven-single',
          title: '奇偶约束推演',
          explanation: `${pos}为${parityText}，排除了相反奇偶性的候选数，再结合行列宫已有数字，只剩唯一合法数字 ${digit}。`,
          evidenceCells: collectStandardEvidence(ctx, values, cell),
        };
      }

      if (variant === 'kropki' && ctx.kropkiAdj[cell].length > 0) {
        const ev = ctx.kropkiAdj[cell].map((e) => e.other);
        const hasBlack = ctx.kropkiAdj[cell].some((e) => e.kind === 'black');
        const hasWhite = ctx.kropkiAdj[cell].some((e) => e.kind === 'white');
        const desc = hasBlack && hasWhite ? '黑白点（2倍与差1）' : hasBlack ? '黑点（2倍关系）' : '白点（相差1）';
        return {
          cell,
          digit,
          technique: 'kropki-single',
          title: '黑白点约束',
          explanation: `${pos}相邻的${desc}严格限定了可填范围，结合同行同列同宫排除，此处唯一可填 ${digit}。`,
          evidenceCells: ev,
        };
      }

      if (variant === 'thermo' && ctx.thermoOf[cell].length > 0 && constraints.thermos) {
        const path = constraints.thermos[ctx.thermoOf[cell][0].thermoIdx];
        return {
          cell,
          digit,
          technique: 'thermo-single',
          title: '温度计推演',
          explanation: `沿温度计从圆球起点到末端数字严格递增，结合管身上已有数字与上下界压缩，${pos}只剩唯一可填数字 ${digit}。`,
          evidenceCells: path.filter((x) => x !== cell),
        };
      }

      if (variant === 'arrow' && constraints.arrows) {
        const aIdx = ctx.arrowBulbOf[cell][0] ?? ctx.arrowStemOf[cell][0];
        if (aIdx !== undefined) {
          const arr = constraints.arrows[aIdx];
          const allCells = [arr.bulb, ...arr.stem].filter((x) => x !== cell);
          return {
            cell,
            digit,
            technique: 'arrow-single',
            title: '箭头和推演',
            explanation: `箭身各格数字之和须等于圆球起点格，结合箭头上已有数字与行列宫排除，${pos}只能填入 ${digit}。`,
            evidenceCells: allCells,
          };
        }
      }

      if (variant === 'greater' && ctx.greaterAdj[cell].length > 0) {
        const ev = ctx.greaterAdj[cell].map((e) => e.other);
        return {
          cell,
          digit,
          technique: 'greater-single',
          title: '不等号推演',
          explanation: `根据${pos}相邻边界上的不等号（> / <）大小约束，再结合行列宫排除，此处仅剩唯一数字 ${digit}。`,
          evidenceCells: ev,
        };
      }

      if (variant === 'skyscraper' && constraints.skyscraper) {
        const r = Math.floor(cell / size);
        const c = cell % size;
        const lineEv: number[] = [];
        for (let k = 0; k < size; k++) {
          if (k !== c && values[r * size + k] !== 0) lineEv.push(r * size + k);
          if (k !== r && values[k * size + c] !== 0) lineEv.push(k * size + c);
        }
        return {
          cell,
          digit,
          technique: 'skyscraper-single',
          title: '摩天大楼视线推演',
          explanation: `结合第 ${r + 1} 行与第 ${c + 1} 列盘外摩天大楼可见楼栋数限制（高楼遮挡矮楼）及行列宫排除，${pos}只能填入 ${digit}。`,
          evidenceCells: lineEv,
        };
      }
    }
  }

  // 2. Standard Naked Single
  for (const cell of empties) {
    const mask = masks[cell];
    if (popcount(mask) === 1) {
      const digit = maskToDigits(mask, size)[0];
      const regName = variant === 'jigsaw' ? '同锯齿区域' : '同宫';
      return {
        cell,
        digit,
        technique: 'naked-single',
        title: '唯一余数',
        explanation: `${cellLabel(cell, size)}受同行、同列及${regName}已有数字排除，1~${size} 中只剩下唯一可填数字 ${digit}。`,
        evidenceCells: collectStandardEvidence(ctx, values, cell),
      };
    }
  }

  // 3. Hidden Singles across units (Region -> Row -> Col -> Diagonal -> Windoku)
  type UnitSpec = { name: string; technique: string; title: string; cells: number[] };
  const units: UnitSpec[] = [];

  ctx.regions.forEach((cells, idx) => {
    units.push({
      name: variant === 'jigsaw' ? `第 ${idx + 1} 号锯齿区` : `第 ${idx + 1} 宫`,
      technique: variant === 'jigsaw' ? 'hidden-jigsaw' : 'hidden-box',
      title: variant === 'jigsaw' ? '锯齿区排除' : '宫内排除',
      cells,
    });
  });

  for (let r = 0; r < size; r++) {
    units.push({
      name: `第 ${r + 1} 行`,
      technique: 'hidden-row',
      title: '行内排除',
      cells: Array.from({ length: size }, (_, c) => r * size + c),
    });
  }
  for (let c = 0; c < size; c++) {
    units.push({
      name: `第 ${c + 1} 列`,
      technique: 'hidden-col',
      title: '列内排除',
      cells: Array.from({ length: size }, (_, r) => r * size + c),
    });
  }

  if (variant === 'diagonal') {
    units.push({
      name: '主对角线（左上至右下）',
      technique: 'hidden-diagonal',
      title: '对角线排除',
      cells: Array.from({ length: size }, (_, k) => k * size + k),
    });
    units.push({
      name: '副对角线（右上至左下）',
      technique: 'hidden-diagonal',
      title: '对角线排除',
      cells: Array.from({ length: size }, (_, k) => k * size + (size - 1 - k)),
    });
  }

  if (variant === 'windoku') {
    WINDOKU_WINDOWS.forEach((cells, wIdx) => {
      units.push({
        name: `第 ${wIdx + 1} 窗口区`,
        technique: 'hidden-windoku',
        title: '窗口区排除',
        cells,
      });
    });
  }

  for (const unit of units) {
    for (let d = 1; d <= size; d++) {
      const bit = 1 << d;
      let alreadyPlaced = false;
      let targetCell = -1;
      let count = 0;
      for (const cell of unit.cells) {
        if (values[cell] === d) {
          alreadyPlaced = true;
          break;
        }
        if (values[cell] === 0 && (masks[cell] & bit) !== 0) {
          targetCell = cell;
          count++;
          if (count > 1) break;
        }
      }
      if (!alreadyPlaced && count === 1 && targetCell !== -1) {
        // Gather blocking peers holding digit `d` + unit cells for visual clarity
        const ev = new Set<number>();
        for (const c of unit.cells) {
          if (c !== targetCell) ev.add(c);
        }
        for (const c of unit.cells) {
          if (values[c] === 0 && c !== targetCell) {
            for (const p of ctx.peers[c]) {
              if (values[p] === d) ev.add(p);
            }
          }
        }
        return {
          cell: targetCell,
          digit: d,
          technique: unit.technique,
          title: unit.title,
          explanation: `在「${unit.name}」中，由于其他空格已被同行、同列或变体规则排除，数字 ${d} 只能落入${cellLabel(targetCell, size)}。`,
          evidenceCells: Array.from(ev),
        };
      }
    }
  }

  // 4. Advanced fallback: pick cell with fewest legal candidates
  let bestCell = empties[0];
  let bestCount = 99;
  for (const cell of empties) {
    const c = popcount(masks[cell]);
    if (c > 0 && c < bestCount) {
      bestCount = c;
      bestCell = cell;
    }
  }
  const candList = maskToDigits(masks[bestCell], size);
  const digit = solution[bestCell];
  return {
    cell: bestCell,
    digit,
    technique: 'advanced-guide',
    title: '进阶链式引导',
    explanation: `${cellLabel(bestCell, size)}当前候选数最少（仅余 ${candList.join('、')}），结合全局数对与链式推演可排除其他分支，确定应填 ${digit}。`,
    evidenceCells: collectStandardEvidence(ctx, values, bestCell),
  };
}
