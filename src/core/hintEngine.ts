import type { HintResult, PuzzleData } from './types.ts';
import {
  compileContext,
  computeFogRevealed,
  DISJOINT_GROUPS,
  getDisjointGroupIndex,
  getKingDiagCells,
  getKnightCells,
  getLegalMask,
  getWindokuWindowIndex,
  maskToDigits,
  popcount,
  WINDOKU_WINDOWS,
  type CompiledContext,
} from './solver.ts';
import { formatSymbol, getColLabel } from './variants.ts';

function cellLabel(cell: number, size: number): string {
  const r = Math.floor(cell / size) + 1;
  const c = cell % size;
  return `第 ${r} 行第 ${getColLabel(c)} 列`;
}

/** Standard row/col/region-only mask (without extra variant rules) to detect variant-driven singles */
function getStandardOnlyMask(ctx: CompiledContext, board: readonly number[], cell: number): number {
  let mask = ctx.fullMask;
  if (ctx.isComposite) {
    for (const p of ctx.peers[cell]) {
      const v = board[p];
      if (v !== 0) mask &= ~(1 << v);
    }
    return mask;
  }
  const size = ctx.size;
  const r = Math.floor(cell / size);
  const c = cell % size;
  for (let k = 0; k < size; k++) {
    const vr = board[r * size + k];
    if (vr !== 0) mask &= ~(1 << vr);
    const vc = board[k * size + c];
    if (vc !== 0) mask &= ~(1 << vc);
  }
  if (ctx.regionOf[cell] >= 0) {
    for (const rc of ctx.regions[ctx.regionOf[cell]]) {
      const v = board[rc];
      if (v !== 0) mask &= ~(1 << v);
    }
  }
  return mask;
}

function collectStandardEvidence(ctx: CompiledContext, board: readonly number[], cell: number): number[] {
  const set = new Set<number>();
  if (ctx.isComposite) {
    for (const p of ctx.peers[cell]) {
      if (board[p] !== 0) set.add(p);
    }
    return Array.from(set);
  }
  const size = ctx.size;
  const r = Math.floor(cell / size);
  const c = cell % size;
  for (let k = 0; k < size; k++) {
    const rc = r * size + k;
    if (board[rc] !== 0) set.add(rc);
    const cc = k * size + c;
    if (board[cc] !== 0) set.add(cc);
  }
  if (ctx.regionOf[cell] >= 0) {
    for (const regCell of ctx.regions[ctx.regionOf[cell]]) {
      if (board[regCell] !== 0) set.add(regCell);
    }
  }
  set.delete(cell);
  return Array.from(set);
}

/**
 * Finds the most human-friendly, explainable next deduction on the current board (all 19 variants).
 */
export function findTeachingHint(puzzle: PuzzleData, values: readonly number[]): HintResult | null {
  const { variant, size, constraints, solution } = puzzle;
  const ctx = compileContext(variant, size, constraints);
  const maxD = ctx.maxDigit;

  // 0. Check if user already placed an incorrect digit anywhere in active cells
  for (const i of ctx.activeIndices) {
    if (values[i] !== 0 && values[i] !== solution[i]) {
      return {
        cell: i,
        digit: solution[i],
        technique: 'correction',
        title: '发现填数偏差',
        explanation: `${cellLabel(i, size)}当前填入的「${formatSymbol(values[i])}」与本盘唯一解冲突。再次点击提示可直接更正为「${formatSymbol(solution[i])}」，或你也可以先自行调整。`,
        evidenceCells: [i],
      };
    }
  }

  // Compute legal masks for all active empty cells
  const masks = new Array<number>(ctx.cellCount).fill(0);
  const empties: number[] = [];
  for (const i of ctx.activeIndices) {
    if (values[i] === 0) {
      masks[i] = getLegalMask(ctx, values, i);
      empties.push(i);
    }
  }
  if (empties.length === 0) return null;

  if (variant === 'fog') {
    const rev = computeFogRevealed(puzzle, values);
    empties.sort((a, b) => rev[b] - rev[a]);
  }

  // 1. Prefer variant-specific singles first so players experience variant deduction!
  for (const cell of empties) {
    const mask = masks[cell];
    if (popcount(mask) !== 1) continue;
    const digit = maskToDigits(mask, maxD)[0];
    const sym = formatSymbol(digit);
    const stdMask = getStandardOnlyMask(ctx, values, cell);

    if (popcount(stdMask) > 1) {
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
            explanation: `${pos}所在的杀手笼目标和为 ${cage.sum}，笼内其余格已填之和为 ${sumSoFar}，因此该格必为 ${cage.sum} − ${sumSoFar} = ${sym}。`,
            evidenceCells: cage.cells.filter((x) => x !== cell),
          };
        }
        return {
          cell,
          digit,
          technique: 'killer-sum',
          title: '杀手笼求和推演',
          explanation: `${pos}所在杀手笼目标和为 ${cage.sum}，结合笼内拆分上限与行列宫排除，该格唯一可填数字为 ${sym}。`,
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
          explanation: `${pos}位于主对角线上，结合对角线已有数字与行列宫排除，其余候选数全部被划去，只剩唯一可填数字 ${sym}。`,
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
          explanation: `${pos}位于着色 3×3 窗口区内，结合该窗口区已有数字与行列宫限制，仅剩唯一数字 ${sym} 可填。`,
          evidenceCells: winEv,
        };
      }

      if (variant === 'disjoint') {
        const gid = getDisjointGroupIndex(cell);
        const dgEv = DISJOINT_GROUPS[gid].filter((x) => x !== cell && values[x] !== 0);
        return {
          cell,
          digit,
          technique: 'disjoint-single',
          title: '异位同宫排除',
          explanation: `${pos}与其他宫里相同相对位置的格子不能重复，结合同位组已有数字与行列宫排除，此处只能填 ${sym}。`,
          evidenceCells: dgEv,
        };
      }

      if (variant === 'antiknight') {
        const kEv = getKnightCells(cell, size).filter((x) => values[x] !== 0);
        return {
          cell,
          digit,
          technique: 'antiknight-single',
          title: '无马步排除',
          explanation: `${pos}的象棋“日”字步关联格中已有若干数字阻挡了其他候选，再结合行列宫排除，此处只能填 ${sym}。`,
          evidenceCells: kEv,
        };
      }

      if (variant === 'antiking') {
        const kEv = getKingDiagCells(cell, size).filter((x) => values[x] !== 0);
        return {
          cell,
          digit,
          technique: 'antiking-single',
          title: '无王步排除',
          explanation: `${pos}周围八方向紧邻格（含斜角一步）不能填相同数字，结合行列宫排除，此处唯一可填 ${sym}。`,
          evidenceCells: kEv,
        };
      }

      if (variant === 'nonconsecutive') {
        const nEv = ctx.orthoAdj[cell].filter((x) => values[x] !== 0);
        return {
          cell,
          digit,
          technique: 'nonconsecutive-single',
          title: '无相邻连号排除',
          explanation: `${pos}与上下左右相邻格不能填连续数字（差值不可为 1），结合行列宫排除后仅剩 ${sym}。`,
          evidenceCells: nEv,
        };
      }

      if (variant === 'whisper' && ctx.whisperAdj[cell].length > 0) {
        return {
          cell,
          digit,
          technique: 'whisper-single',
          title: '耳语线差值推演',
          explanation: `翠绿耳语线上相邻两格相差至少为 5（且不可为 5），结合线邻格与行列宫排除，${pos}只能填 ${sym}。`,
          evidenceCells: ctx.whisperAdj[cell],
        };
      }

      if (variant === 'renban' && ctx.renbanOf[cell].length > 0 && constraints.renbans) {
        const line = constraints.renbans[ctx.renbanOf[cell][0]];
        return {
          cell,
          digit,
          technique: 'renban-single',
          title: '连续彩带区间推演',
          explanation: `紫色彩带线上的 ${line.length} 格须构成不重复的连续整数区间，结合线上已知数与行列宫排除，${pos}必为 ${sym}。`,
          evidenceCells: line.filter((x) => x !== cell),
        };
      }

      if (variant === 'palindrome' && ctx.palindromeMirrors[cell].length > 0) {
        return {
          cell,
          digit,
          technique: 'palindrome-single',
          title: '回文镜线对称推演',
          explanation: `银蓝回文镜线首尾对称位置数字必须完全相同，结合对称格约束与行列宫排除，${pos}必为 ${sym}。`,
          evidenceCells: ctx.palindromeMirrors[cell],
        };
      }

      if (variant === 'xv' && ctx.xvAdj[cell].length > 0) {
        const ev = ctx.xvAdj[cell].map((e) => e.other);
        return {
          cell,
          digit,
          technique: 'xv-single',
          title: 'XV 和约束推演',
          explanation: `根据${pos}相邻的 V（和为 5）/ X（和为 10）标记与行列宫排除，此处唯一可填 ${sym}。`,
          evidenceCells: ev,
        };
      }

      if (variant === 'quadruple' && ctx.quadOf[cell].length > 0 && constraints.quadruples) {
        const q = constraints.quadruples[ctx.quadOf[cell][0]];
        const qCells = [
          q.r * size + q.c,
          q.r * size + (q.c + 1),
          (q.r + 1) * size + q.c,
          (q.r + 1) * size + (q.c + 1),
        ];
        return {
          cell,
          digit,
          technique: 'quadruple-single',
          title: '四格交点圆推演',
          explanation: `交点圆圈要求周围四格包含数字「${q.digits.join(' ')}」，结合其余三格与行列宫排除，${pos}只能填 ${sym}。`,
          evidenceCells: qCells.filter((x) => x !== cell),
        };
      }

      if (variant === 'littlekiller' && ctx.littleKillerOf[cell].length > 0 && constraints.littleKillers) {
        const lk = constraints.littleKillers[ctx.littleKillerOf[cell][0]];
        return {
          cell,
          digit,
          technique: 'littlekiller-single',
          title: '小杀手斜线和推演',
          explanation: `沿盘外标注目标和为 ${lk.sum} 的斜线核算余数，再结合行列宫排除，${pos}唯一可填 ${sym}。`,
          evidenceCells: lk.cells.filter((x) => x !== cell),
        };
      }

      if (variant === 'dutchwhisper' && ctx.dutchWhisperAdj[cell].length > 0) {
        return {
          cell,
          digit,
          technique: 'dutchwhisper-single',
          title: '荷兰耳语线差值推演',
          explanation: `暖橙色荷兰耳语线相邻两格差值须 ≥ 4，结合相邻格已有数字与行列宫排除，${pos}唯一可填 ${sym}。`,
          evidenceCells: ctx.dutchWhisperAdj[cell],
        };
      }

      if (variant === 'nabner' && ctx.nabnerOf[cell].length > 0 && constraints.nabners) {
        const line = constraints.nabners[ctx.nabnerOf[cell][0]];
        return {
          cell,
          digit,
          technique: 'nabner-single',
          title: '纳布纳线间距推演',
          explanation: `金黄纳布纳线上任意两格差值均须 ≥ 2（不重复且不连续），结合线上已知数与行列宫排除，${pos}只能填 ${sym}。`,
          evidenceCells: line.filter((x) => x !== cell),
        };
      }

      if (variant === 'regionsum' && ctx.regionSumOf[cell].length > 0 && constraints.regionSumLines) {
        const line = constraints.regionSumLines[ctx.regionSumOf[cell][0].lineIdx];
        return {
          cell,
          digit,
          technique: 'regionsum-single',
          title: '宫和相等线推演',
          explanation: `天蓝宫和线在每个经过的 3×3 宫内数字之和完全相等，核算各宫段和并结合行列宫排除，${pos}必为 ${sym}。`,
          evidenceCells: line.filter((x) => x !== cell),
        };
      }

      if (variant === 'between' && ctx.betweenOf[cell].length > 0 && constraints.betweenLines) {
        const line = constraints.betweenLines[ctx.betweenOf[cell][0].lineIdx];
        return {
          cell,
          digit,
          technique: 'between-single',
          title: '区间夹数线推演',
          explanation: `区间线内部各格须严格介于两端圆圈数字之间，结合端点上下界与行列宫排除，${pos}唯一可填 ${sym}。`,
          evidenceCells: line.filter((x) => x !== cell),
        };
      }

      if (variant === 'lockout' && ctx.lockoutOf[cell].length > 0 && constraints.lockoutLines) {
        const line = constraints.lockoutLines[ctx.lockoutOf[cell][0].lineIdx];
        return {
          cell,
          digit,
          technique: 'lockout-single',
          title: '隔离禁区线推演',
          explanation: `隔离线两端菱形差值 ≥ 4 且内部格须严格落在两端区间之外，结合行列宫排除，${pos}必为 ${sym}。`,
          evidenceCells: line.filter((x) => x !== cell),
        };
      }

      if (variant === 'entropic' && ctx.entropicPeers[cell].length > 0) {
        return {
          cell,
          digit,
          technique: 'entropic-single',
          title: '熵增三态线推演',
          explanation: `珊瑚粉熵增线任意连续 3 格必各含小{1-3}、中{4-6}、大{7-9}之一，排除已占档位并结合行列宫排除，${pos}只能填 ${sym}。`,
          evidenceCells: ctx.entropicPeers[cell],
        };
      }

      if (variant === 'modular' && ctx.modularPeers[cell].length > 0) {
        return {
          cell,
          digit,
          technique: 'modular-single',
          title: '模三余数线推演',
          explanation: `碧青色模三线任意连续 3 格除以 3 的余数各异，结合邻近余数与行列宫排除，${pos}唯一可填 ${sym}。`,
          evidenceCells: ctx.modularPeers[cell],
        };
      }

      if (variant === 'xsum' && constraints.xSums) {
        const r = Math.floor(cell / size);
        const c = cell % size;
        const ev: number[] = [];
        for (let k = 0; k < size; k++) {
          if (k !== c && values[r * size + k] !== 0) ev.push(r * size + k);
          if (k !== r && values[k * size + c] !== 0) ev.push(k * size + c);
        }
        return {
          cell,
          digit,
          technique: 'xsum-single',
          title: 'X 和首格求和推演',
          explanation: `结合盘外 X 和线索（首格定长求和）与行列宫排除，${pos}唯一合法数字为 ${sym}。`,
          evidenceCells: ev,
        };
      }

      if (variant === 'fortress' && ctx.greaterAdj[cell].length > 0) {
        return {
          cell,
          digit,
          technique: 'fortress-single',
          title: '堡垒高地比较推演',
          explanation: `阴影堡垒格须严格大于相邻白色平地格，结合邻格大小关系与行列宫排除，${pos}必为 ${sym}。`,
          evidenceCells: ctx.greaterAdj[cell].map((e) => e.other),
        };
      }

      if (variant === 'oddeven' && constraints.oddEven?.[cell]) {
        const parityText = constraints.oddEven[cell] === 1 ? '圆形奇数格（1,3,5,7,9）' : '方形偶数格（2,4,6,8）';
        return {
          cell,
          digit,
          technique: 'oddeven-single',
          title: '奇偶约束推演',
          explanation: `${pos}为${parityText}，排除了相反奇偶性的候选数，再结合行列宫已有数字，只剩唯一合法数字 ${sym}。`,
          evidenceCells: collectStandardEvidence(ctx, values, cell),
        };
      }

      if ((variant === 'kropki' || variant === 'fog') && ctx.kropkiAdj[cell].length > 0) {
        const ev = ctx.kropkiAdj[cell].map((e) => e.other);
        const hasBlack = ctx.kropkiAdj[cell].some((e) => e.kind === 'black');
        const hasWhite = ctx.kropkiAdj[cell].some((e) => e.kind === 'white');
        const desc = hasBlack && hasWhite ? '黑白点（2倍与差1）' : hasBlack ? '黑点（2倍关系）' : '白点（相差1）';
        return {
          cell,
          digit,
          technique: 'kropki-single',
          title: '黑白点约束',
          explanation: `${pos}相邻的${desc}严格限定了可填范围，结合同行同列同宫排除，此处唯一可填 ${sym}。`,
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
          explanation: `沿温度计从圆球起点到末端数字严格递增，结合管身上已有数字与上下界压缩，${pos}只剩唯一可填数字 ${sym}。`,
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
            explanation: `箭身各格数字之和须等于圆球起点格，结合箭头上已有数字与行列宫排除，${pos}只能填入 ${sym}。`,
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
          explanation: `根据${pos}相邻边界上的不等号（> / <）大小约束，再结合行列宫排除，此处仅剩唯一数字 ${sym}。`,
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
          explanation: `结合第 ${r + 1} 行与第 ${getColLabel(c)} 列盘外摩天大楼可见楼栋数限制（高楼遮挡矮楼）及行列宫排除，${pos}只能填入 ${sym}。`,
          evidenceCells: lineEv,
        };
      }

      if (variant === 'sandwich' && constraints.sandwich) {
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
          technique: 'sandwich-single',
          title: '三明治夹和推演',
          explanation: `结合第 ${r + 1} 行与第 ${getColLabel(c)} 列盘外「1与9之间数字之和」约束及行列宫排除，${pos}只剩唯一可填数字 ${sym}。`,
          evidenceCells: lineEv,
        };
      }
    }
  }

  // 2. Standard Naked Single
  for (const cell of empties) {
    const mask = masks[cell];
    if (popcount(mask) === 1) {
      const digit = maskToDigits(mask, maxD)[0];
      const regName = variant === 'jigsaw' ? '同锯齿区域' : '同宫';
      const rangeStr = maxD === 12 ? '1~9 及 A~C' : `1~${maxD}`;
      return {
        cell,
        digit,
        technique: 'naked-single',
        title: '唯一余数',
        explanation: `${cellLabel(cell, size)}受同行、同列及${regName}已有数字排除，${rangeStr} 中只剩下唯一可填符号 ${formatSymbol(digit)}。`,
        evidenceCells: collectStandardEvidence(ctx, values, cell),
      };
    }
  }

  // 3. Hidden Singles across all houses/units
  type UnitSpec = { name: string; technique: string; title: string; cells: number[] };
  const units: UnitSpec[] = [];

  if (ctx.isComposite) {
    ctx.regions.forEach((cells, idx) => {
      units.push({
        name: `第 ${idx + 1} 号 3×3 宫`,
        technique: 'hidden-box',
        title: '宫内排除',
        cells,
      });
    });
    ctx.subgrids.forEach((sg, sIdx) => {
      for (let dr = 0; dr < 9; dr++) {
        units.push({
          name: `第 ${sIdx + 1} 盘第 ${dr + 1} 行`,
          technique: 'hidden-row',
          title: '行内排除',
          cells: Array.from({ length: 9 }, (_, dc) => (sg.r0 + dr) * size + (sg.c0 + dc)),
        });
      }
      for (let dc = 0; dc < 9; dc++) {
        units.push({
          name: `第 ${sIdx + 1} 盘第 ${dc + 1} 列`,
          technique: 'hidden-col',
          title: '列内排除',
          cells: Array.from({ length: 9 }, (_, dr) => (sg.r0 + dr) * size + (sg.c0 + dc)),
        });
      }
    });
  } else {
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
        name: `第 ${getColLabel(c)} 列`,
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

    if (variant === 'disjoint') {
      DISJOINT_GROUPS.forEach((cells, gIdx) => {
        units.push({
          name: `第 ${gIdx + 1} 号同位组`,
          technique: 'hidden-disjoint',
          title: '异位同宫排除',
          cells,
        });
      });
    }
  }

  for (const unit of units) {
    for (let d = 1; d <= maxD; d++) {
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
          explanation: `在「${unit.name}」中，由于其他空格已被同行、同列或变体规则排除，符号 ${formatSymbol(d)} 只能落入${cellLabel(targetCell, size)}。`,
          evidenceCells: Array.from(ev),
        };
      }
    }
  }

  // 4. Advanced fallback: pick active empty cell with fewest legal candidates
  let bestCell = empties[0];
  let bestCount = 99;
  for (const cell of empties) {
    const c = popcount(masks[cell]);
    if (c > 0 && c < bestCount) {
      bestCount = c;
      bestCell = cell;
    }
  }
  const candList = maskToDigits(masks[bestCell], maxD).map(formatSymbol);
  const digit = solution[bestCell];
  return {
    cell: bestCell,
    digit,
    technique: 'advanced-guide',
    title: '进阶链式引导',
    explanation: `${cellLabel(bestCell, size)}当前候选最少（仅余 ${candList.join('、')}），结合全局数对与链式推演可排除其他分支，确定应填 ${formatSymbol(digit)}。`,
    evidenceCells: collectStandardEvidence(ctx, values, bestCell),
  };
}
