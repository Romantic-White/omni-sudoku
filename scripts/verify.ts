import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DIFFICULTIES, getDailyChallengeSpec, VARIANTS } from '../src/core/variants.ts';
import { generateDeterministicBase, generatePuzzle } from '../src/core/generator.ts';
import {
  compileContext,
  computeFogRevealed,
  computeSandwichSum,
  computeXSum,
  countSolutions,
  countVisibleSkyscrapers,
  findRuleConflicts,
  getLegalMask,
  validateCompletedBoard,
} from '../src/core/solver.ts';
import type { PuzzleData } from '../src/core/types.ts';
import { findTeachingHint } from '../src/core/hintEngine.ts';
import { getKillerCombinations } from '../src/core/killerCombos.ts';
import {
  addCompletionRecord,
  applyLayeredErase,
  applyMultiColorToCells,
  createEmptyStore,
  createFreshSession,
  getTopRecords,
} from '../src/data/storage.ts';
import {
  exportSaveCode,
  exportSaveCodeV1,
  exportSaveJson,
  isUntouchedEmptySession,
  parseSaveCode,
  parseSaveJson,
} from '../src/data/transfer.ts';
import { evaluateMarginMath } from '../src/ui/boardRenderer.ts';
import { auditRunIntegrity, maxErrorCheckMode } from '../src/utils/runAudit.ts';

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`  [FAIL] ${msg}`);
    failed++;
  } else {
    passed++;
  }
}

console.log(`=== 1. ${VARIANTS.length} Variants x ${DIFFICULTIES.length} Difficulties (${VARIANTS.length * DIFFICULTIES.length} Combinations) Verification ===`);
assert(VARIANTS.length === 40, `Expected 40 total variants, got ${VARIANTS.length}`);
assert(DIFFICULTIES.length === 5, `Expected 5 difficulties (including grandmaster), got ${DIFFICULTIES.length}`);

/**
 * Independent ground-truth mathematical verifier (zero reliance on solver.ts conflict rules!)
 */
function independentVerifySolution(p: PuzzleData): string | null {
  const n = p.size;
  const maxD = p.maxDigit ?? n;
  const sol = p.solution;
  const c = p.constraints;

  // 1. Check basic range & void cells
  for (let i = 0; i < n * n; i++) {
    if (p.activeCells && !p.activeCells[i]) {
      if (sol[i] !== 0) return `void cell ${i} non-zero`;
      continue;
    }
    if (sol[i] < 1 || sol[i] > maxD) return `cell ${i} out of range: ${sol[i]}`;
  }

  const checkDistinct = (cells: number[], label: string): string | null => {
    const seen = new Set<number>();
    for (const idx of cells) {
      const v = sol[idx];
      if (seen.has(v)) return `${label} duplicate ${v}`;
      seen.add(v);
    }
    return seen.size === maxD ? null : `${label} size ${seen.size} != ${maxD}`;
  };

  // 2. Rows, cols, boxes / jigsaw / subgrids
  if (p.subgrids && p.subgrids.length > 0) {
    for (let s = 0; s < p.subgrids.length; s++) {
      const { r0, c0 } = p.subgrids[s];
      for (let dr = 0; dr < 9; dr++) {
        const err = checkDistinct(Array.from({ length: 9 }, (_, dc) => (r0 + dr) * n + (c0 + dc)), `sg${s}.r${dr}`);
        if (err) return err;
      }
      for (let dc = 0; dc < 9; dc++) {
        const err = checkDistinct(Array.from({ length: 9 }, (_, dr) => (r0 + dr) * n + (c0 + dc)), `sg${s}.c${dc}`);
        if (err) return err;
      }
      for (let br = 0; br < 9; br += 3) {
        for (let bc = 0; bc < 9; bc += 3) {
          const box: number[] = [];
          for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) box.push((r0 + br + dr) * n + (c0 + bc + dc));
          const err = checkDistinct(box, `sg${s}.box`);
          if (err) return err;
        }
      }
    }
  } else {
    for (let r = 0; r < n; r++) {
      const err = checkDistinct(Array.from({ length: n }, (_, col) => r * n + col), `row${r}`);
      if (err) return err;
    }
    for (let col = 0; col < n; col++) {
      const err = checkDistinct(Array.from({ length: n }, (_, r) => r * n + col), `col${col}`);
      if (err) return err;
    }
    if (p.variant === 'jigsaw' && c.jigsawRegions) {
      const regs: number[][] = Array.from({ length: 9 }, () => []);
      for (let i = 0; i < 81; i++) regs[c.jigsawRegions[i]].push(i);
      for (let r = 0; r < 9; r++) {
        const err = checkDistinct(regs[r], `jigsaw${r}`);
        if (err) return err;
      }
    } else {
      for (let br = 0; br < n; br += p.boxRows) {
        for (let bc = 0; bc < n; bc += p.boxCols) {
          const box: number[] = [];
          for (let dr = 0; dr < p.boxRows; dr++) for (let dc = 0; dc < p.boxCols; dc++) box.push((br + dr) * n + (bc + dc));
          const err = checkDistinct(box, `box(${br},${bc})`);
          if (err) return err;
        }
      }
    }
  }

  // 3. Variant-specific independent math checks
  if (p.variant === 'diagonal') {
    const e1 = checkDistinct(Array.from({ length: 9 }, (_, k) => k * 9 + k), 'diag1');
    const e2 = checkDistinct(Array.from({ length: 9 }, (_, k) => k * 9 + (8 - k)), 'diag2');
    if (e1 || e2) return e1 || e2;
  }
  if (p.variant === 'windoku') {
    for (const [r0, c0] of [[1, 1], [1, 5], [5, 1], [5, 5]]) {
      const w: number[] = [];
      for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) w.push((r0 + dr) * 9 + (c0 + dc));
      const err = checkDistinct(w, `win(${r0},${c0})`);
      if (err) return err;
    }
  }
  if (p.variant === 'disjoint') {
    for (let gr = 0; gr < 3; gr++) {
      for (let gc = 0; gc < 3; gc++) {
        const grp: number[] = [];
        for (let br = 0; br < 3; br++) for (let bc = 0; bc < 3; bc++) grp.push((br * 3 + gr) * 9 + (bc * 3 + gc));
        const err = checkDistinct(grp, `disjoint(${gr},${gc})`);
        if (err) return err;
      }
    }
  }
  if (p.variant === 'antiknight') {
    const jumps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (let r = 0; r < 9; r++) for (let col = 0; col < 9; col++) {
      for (const [dr, dc] of jumps) {
        const nr = r + dr, nc = col + dc;
        if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && sol[r * 9 + col] === sol[nr * 9 + nc]) return 'antiknight violation';
      }
    }
  }
  if (p.variant === 'antiking') {
    for (let r = 0; r < 9; r++) for (let col = 0; col < 9; col++) {
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const nr = r + dr, nc = col + dc;
        if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && sol[r * 9 + col] === sol[nr * 9 + nc]) return 'antiking violation';
      }
    }
  }
  if (p.variant === 'nonconsecutive') {
    for (let r = 0; r < 9; r++) for (let col = 0; col < 9; col++) {
      if (col + 1 < 9 && Math.abs(sol[r * 9 + col] - sol[r * 9 + col + 1]) === 1) return 'nonconsecutive h';
      if (r + 1 < 9 && Math.abs(sol[r * 9 + col] - sol[(r + 1) * 9 + col]) === 1) return 'nonconsecutive v';
    }
  }
  if (c.fortressMask) {
    for (let r = 0; r < 9; r++) for (let col = 0; col < 9; col++) {
      const i = r * 9 + col;
      if (c.fortressMask[i] !== 1) continue;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr, nc = col + dc;
        if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) {
          const j = nr * 9 + nc;
          if (c.fortressMask[j] === 0 && sol[i] <= sol[j]) return `fortress ${i} <= ${j}`;
        }
      }
    }
  }
  if (c.whispers) {
    for (const line of c.whispers) {
      for (let i = 0; i < line.length; i++) {
        if (sol[line[i]] === 5) return 'whisper contains 5';
        if (i + 1 < line.length && Math.abs(sol[line[i]] - sol[line[i + 1]]) < 5) return 'whisper diff < 5';
      }
    }
  }
  if (c.dutchWhispers) {
    for (const line of c.dutchWhispers) {
      for (let i = 0; i + 1 < line.length; i++) {
        if (Math.abs(sol[line[i]] - sol[line[i + 1]]) < 4) return 'dutchwhisper diff < 4';
      }
    }
  }
  if (c.nabners) {
    for (const line of c.nabners) {
      for (let i = 0; i < line.length; i++) {
        for (let j = i + 1; j < line.length; j++) {
          if (Math.abs(sol[line[i]] - sol[line[j]]) < 2) return 'nabner pair diff < 2';
        }
      }
    }
  }
  if (c.renbans) {
    for (const line of c.renbans) {
      const vals = line.map((idx) => sol[idx]).sort((a, b) => a - b);
      for (let i = 1; i < vals.length; i++) if (vals[i] !== vals[i - 1] + 1) return 'renban non-contiguous';
    }
  }
  if (c.palindromes) {
    for (const line of c.palindromes) {
      for (let i = 0; i < Math.floor(line.length / 2); i++) {
        if (sol[line[i]] !== sol[line[line.length - 1 - i]]) return 'palindrome mismatch';
      }
    }
  }
  if (c.regionSumLines) {
    const boxOf = (idx: number) => Math.floor(Math.floor(idx / 9) / 3) * 3 + Math.floor((idx % 9) / 3);
    for (const line of c.regionSumLines) {
      const segSums: number[] = [];
      let curBox = -1;
      let curSum = 0;
      for (const idx of line) {
        const b = boxOf(idx);
        if (b !== curBox) {
          if (curBox >= 0) segSums.push(curSum);
          curBox = b;
          curSum = sol[idx];
        } else {
          curSum += sol[idx];
        }
      }
      if (curBox >= 0) segSums.push(curSum);
      if (segSums.length < 2) return 'regionsum < 2 segments';
      for (let i = 1; i < segSums.length; i++) if (segSums[i] !== segSums[0]) return 'regionsum mismatch';
    }
  }
  if (c.betweenLines) {
    for (const line of c.betweenLines) {
      const lo = Math.min(sol[line[0]], sol[line[line.length - 1]]);
      const hi = Math.max(sol[line[0]], sol[line[line.length - 1]]);
      for (let k = 1; k < line.length - 1; k++) {
        if (sol[line[k]] <= lo || sol[line[k]] >= hi) return 'between interior violation';
      }
    }
  }
  if (c.lockoutLines) {
    for (const line of c.lockoutLines) {
      const lo = Math.min(sol[line[0]], sol[line[line.length - 1]]);
      const hi = Math.max(sol[line[0]], sol[line[line.length - 1]]);
      if (hi - lo < 4) return 'lockout endpoint diff < 4';
      for (let k = 1; k < line.length - 1; k++) {
        if (sol[line[k]] >= lo && sol[line[k]] <= hi) return 'lockout interior inside forbidden interval';
      }
    }
  }
  if (c.entropicLines) {
    const bkt = (d: number) => (d <= 3 ? 0 : d <= 6 ? 1 : 2);
    for (const line of c.entropicLines) {
      for (let i = 0; i + 2 < line.length; i++) {
        const s = new Set([bkt(sol[line[i]]), bkt(sol[line[i + 1]]), bkt(sol[line[i + 2]])]);
        if (s.size !== 3) return 'entropic triple violation';
      }
    }
  }
  if (c.modularLines) {
    for (const line of c.modularLines) {
      for (let i = 0; i + 2 < line.length; i++) {
        const s = new Set([sol[line[i]] % 3, sol[line[i + 1]] % 3, sol[line[i + 2]] % 3]);
        if (s.size !== 3) return 'modular triple violation';
      }
    }
  }
  if (c.thermos) {
    for (const t of c.thermos) {
      for (let i = 0; i + 1 < t.length; i++) if (sol[t[i]] >= sol[t[i + 1]]) return 'thermo not increasing';
    }
  }
  if (c.arrows) {
    for (const a of c.arrows) {
      const sum = a.stem.reduce((acc, idx) => acc + sol[idx], 0);
      if (sum !== sol[a.bulb]) return 'arrow sum mismatch';
    }
  }
  if (c.kropkiDots) {
    for (const dot of c.kropkiDots) {
      const a = sol[dot.a], b = sol[dot.b];
      if (dot.kind === 'white' && Math.abs(a - b) !== 1) return 'kropki white violation';
      if (dot.kind === 'black' && a !== 2 * b && b !== 2 * a) return 'kropki black violation';
    }
  }
  if (c.oddEven) {
    for (let i = 0; i < 81; i++) {
      if (c.oddEven[i] === 1 && sol[i] % 2 === 0) return 'odd violation';
      if (c.oddEven[i] === 2 && sol[i] % 2 === 1) return 'even violation';
    }
  }
  if (c.greaterSigns) {
    for (const g of c.greaterSigns) {
      if (g.rel === 'gt' && sol[g.a] <= sol[g.b]) return 'greater gt violation';
      if (g.rel === 'lt' && sol[g.a] >= sol[g.b]) return 'greater lt violation';
    }
  }
  if (c.killerCages) {
    for (const cg of c.killerCages) {
      const seen = new Set<number>();
      let s = 0;
      for (const idx of cg.cells) {
        if (seen.has(sol[idx])) return 'killer cage repeat';
        seen.add(sol[idx]);
        s += sol[idx];
      }
      if (s !== cg.sum) return 'killer cage sum mismatch';
    }
  }
  if (c.littleKillers) {
    for (const lk of c.littleKillers) {
      const s = lk.cells.reduce((acc, idx) => acc + sol[idx], 0);
      if (s !== lk.sum) return 'littlekiller sum mismatch';
    }
  }
  if (c.xvMarks) {
    for (const xv of c.xvMarks) {
      const t = xv.kind === 'V' ? 5 : 10;
      if (sol[xv.a] + sol[xv.b] !== t) return 'xv sum mismatch';
    }
  }
  if (c.quadruples) {
    for (const q of c.quadruples) {
      const qVals = [sol[q.r * 9 + q.c], sol[q.r * 9 + q.c + 1], sol[(q.r + 1) * 9 + q.c], sol[(q.r + 1) * 9 + q.c + 1]];
      const rem = qVals.slice();
      for (const d of q.digits) {
        const pos = rem.indexOf(d);
        if (pos < 0) return 'quadruple missing digit';
        rem.splice(pos, 1);
      }
    }
  }
  if (c.skyscraper) {
    for (let i = 0; i < 9; i++) {
      if (c.skyscraper.left[i] > 0 && countVisibleSkyscrapers(Array.from({ length: 9 }, (_, k) => sol[i * 9 + k])) !== c.skyscraper.left[i]) return 'sky left';
      if (c.skyscraper.right[i] > 0 && countVisibleSkyscrapers(Array.from({ length: 9 }, (_, k) => sol[i * 9 + (8 - k)])) !== c.skyscraper.right[i]) return 'sky right';
      if (c.skyscraper.top[i] > 0 && countVisibleSkyscrapers(Array.from({ length: 9 }, (_, k) => sol[k * 9 + i])) !== c.skyscraper.top[i]) return 'sky top';
      if (c.skyscraper.bottom[i] > 0 && countVisibleSkyscrapers(Array.from({ length: 9 }, (_, k) => sol[(8 - k) * 9 + i])) !== c.skyscraper.bottom[i]) return 'sky bottom';
    }
  }
  if (c.sandwich) {
    for (let i = 0; i < 9; i++) {
      if (c.sandwich.left[i] >= 0 && computeSandwichSum(Array.from({ length: 9 }, (_, k) => sol[i * 9 + k])) !== c.sandwich.left[i]) return 'sandwich left';
      if (c.sandwich.top[i] >= 0 && computeSandwichSum(Array.from({ length: 9 }, (_, k) => sol[k * 9 + i])) !== c.sandwich.top[i]) return 'sandwich top';
    }
  }
  if (c.xSums) {
    for (let i = 0; i < 9; i++) {
      if (c.xSums.left[i] > 0 && computeXSum(Array.from({ length: 9 }, (_, k) => sol[i * 9 + k])) !== c.xSums.left[i]) return 'xsum left';
      if (c.xSums.right[i] > 0 && computeXSum(Array.from({ length: 9 }, (_, k) => sol[i * 9 + (8 - k)])) !== c.xSums.right[i]) return 'xsum right';
      if (c.xSums.top[i] > 0 && computeXSum(Array.from({ length: 9 }, (_, k) => sol[k * 9 + i])) !== c.xSums.top[i]) return 'xsum top';
      if (c.xSums.bottom[i] > 0 && computeXSum(Array.from({ length: 9 }, (_, k) => sol[(8 - k) * 9 + i])) !== c.xSums.bottom[i]) return 'xsum bottom';
    }
  }
  return null;
}

let maxGenMs = 0;
let totalGenMs = 0;
let comboCount = 0;

for (const v of VARIANTS) {
  for (const d of DIFFICULTIES) {
    comboCount++;
    const t0 = performance.now();
    const puzzle = generatePuzzle(v.id, d.id, { seed: `verify-${v.id}-${d.id}-2026` });
    const dt = performance.now() - t0;
    totalGenMs += dt;
    if (dt > maxGenMs) maxGenMs = dt;

    const tag = `${v.id.padEnd(10)} | ${d.id.padEnd(12)}`;

    // 1. Speed check (< 150ms)
    assert(dt < 150, `${tag}: generation took ${dt.toFixed(1)}ms (>= 150ms)`);

    // 2. Solution validity (both solver validator AND independent ground-truth math verifier!)
    const validSol = validateCompletedBoard(puzzle.solution, puzzle.variant, puzzle.size, puzzle.constraints);
    assert(validSol.valid, `${tag}: solution invalid (${validSol.reason ?? ''})`);
    const indepErr = independentVerifySolution(puzzle);
    assert(indepErr === null, `${tag}: independent math check failed: ${indepErr}`);

    // 3. Givens subset of solution (skipping void cells)
    let givenCount = 0;
    let activeCount = 0;
    let mismatch = false;
    for (let i = 0; i < puzzle.givens.length; i++) {
      if (puzzle.activeCells && !puzzle.activeCells[i]) {
        if (puzzle.givens[i] !== 0 || puzzle.solution[i] !== 0) mismatch = true;
        continue;
      }
      activeCount++;
      if (puzzle.givens[i] !== 0) {
        givenCount++;
        if (puzzle.givens[i] !== puzzle.solution[i]) mismatch = true;
      }
    }
    assert(!mismatch, `${tag}: given does not match solution`);
    assert(givenCount < activeCount, `${tag}: no empty cells carved`);

    // 4. Unique solution check
    const solCount = countSolutions(puzzle.givens, puzzle.variant, puzzle.size, puzzle.constraints, 2, 200000);
    assert(solCount === 1, `${tag}: expected 1 unique solution, got ${solCount}`);

    // 5. Variant-specific structural checks
    if (v.id === 'mini4') {
      assert(puzzle.size === 4 && puzzle.maxDigit === 4 && activeCount === 16, `${tag}: mini4 structure invalid`);
    } else if (v.id === 'mega12') {
      assert(puzzle.size === 12 && puzzle.maxDigit === 12 && activeCount === 144, `${tag}: mega12 structure invalid`);
    } else if (v.id === 'twin') {
      assert(puzzle.size === 15 && activeCount === 153 && (puzzle.subgrids?.length ?? 0) === 2, `${tag}: twin expected 153 active cells, got ${activeCount}`);
    } else if (v.id === 'staircase') {
      assert(puzzle.size === 21 && activeCount === 225 && (puzzle.subgrids?.length ?? 0) === 3, `${tag}: staircase expected 225 active cells, got ${activeCount}`);
    } else if (v.id === 'flower') {
      assert(puzzle.size === 15 && activeCount === 189 && (puzzle.subgrids?.length ?? 0) === 5, `${tag}: flower expected 189 active cells, got ${activeCount}`);
    } else if (v.id === 'sohei') {
      assert(puzzle.size === 21 && activeCount === 288 && (puzzle.subgrids?.length ?? 0) === 4, `${tag}: sohei expected 288 active cells, got ${activeCount}`);
    } else if (v.id === 'samurai') {
      assert(puzzle.size === 21 && activeCount === 369 && (puzzle.subgrids?.length ?? 0) === 5, `${tag}: samurai expected 369 active cells, got ${activeCount}`);
    } else if (v.id === 'whisper') {
      assert((puzzle.constraints.whispers?.length ?? 0) >= 3, `${tag}: too few whisper lines`);
    } else if (v.id === 'dutchwhisper') {
      assert((puzzle.constraints.dutchWhispers?.length ?? 0) >= 3, `${tag}: too few dutch whisper lines`);
    } else if (v.id === 'nabner') {
      assert((puzzle.constraints.nabners?.length ?? 0) >= 3, `${tag}: too few nabner lines`);
    } else if (v.id === 'regionsum') {
      assert((puzzle.constraints.regionSumLines?.length ?? 0) >= 3, `${tag}: too few region sum lines`);
    } else if (v.id === 'between') {
      assert((puzzle.constraints.betweenLines?.length ?? 0) >= 3, `${tag}: too few between lines`);
    } else if (v.id === 'lockout') {
      assert((puzzle.constraints.lockoutLines?.length ?? 0) >= 3, `${tag}: too few lockout lines`);
    } else if (v.id === 'entropic') {
      assert((puzzle.constraints.entropicLines?.length ?? 0) >= 3, `${tag}: too few entropic lines`);
    } else if (v.id === 'modular') {
      assert((puzzle.constraints.modularLines?.length ?? 0) >= 3, `${tag}: too few modular lines`);
    } else if (v.id === 'xsum') {
      const xs = puzzle.constraints.xSums;
      const clueTotal = xs ? [...xs.top, ...xs.bottom, ...xs.left, ...xs.right].filter((x) => x > 0).length : 0;
      assert(clueTotal >= 24, `${tag}: too few xsum clues (${clueTotal})`);
    } else if (v.id === 'fortress') {
      const cnt = (puzzle.constraints.fortressMask ?? []).filter((x) => x === 1).length;
      assert(cnt >= 14, `${tag}: too few fortress cells (${cnt})`);
    } else if (v.id === 'renban') {
      assert((puzzle.constraints.renbans?.length ?? 0) >= 4, `${tag}: too few renban lines`);
    } else if (v.id === 'palindrome') {
      assert((puzzle.constraints.palindromes?.length ?? 0) >= 3, `${tag}: too few palindrome lines`);
    } else if (v.id === 'xv') {
      assert((puzzle.constraints.xvMarks?.length ?? 0) >= 12, `${tag}: too few XV marks`);
    } else if (v.id === 'quadruple') {
      assert((puzzle.constraints.quadruples?.length ?? 0) >= 8, `${tag}: too few quadruple clues`);
    } else if (v.id === 'littlekiller') {
      assert((puzzle.constraints.littleKillers?.length ?? 0) >= 8, `${tag}: too few little killer clues`);
    } else if (v.id === 'killer') {
      const cages = puzzle.constraints.killerCages ?? [];
      const covered = new Set<number>();
      for (const c of cages) for (const idx of c.cells) covered.add(idx);
      assert(covered.size === 81, `${tag}: killer cages cover ${covered.size}/81 cells`);
    } else if (v.id === 'jigsaw') {
      assert((puzzle.constraints.jigsawRegions?.length ?? 0) === 81, `${tag}: missing jigsaw regions`);
    } else if (v.id === 'oddeven') {
      const cnt = (puzzle.constraints.oddEven ?? []).filter((x) => x !== 0).length;
      assert(cnt >= 30, `${tag}: too few odd/even marks (${cnt})`);
    } else if (v.id === 'kropki') {
      assert((puzzle.constraints.kropkiDots?.length ?? 0) >= 12, `${tag}: too few kropki dots`);
    } else if (v.id === 'fog') {
      assert((puzzle.constraints.kropkiDots?.length ?? 0) >= 12, `${tag}: too few hidden kropki dots in fog`);
      const revInit = computeFogRevealed(puzzle, puzzle.givens);
      let foggedCount = 0;
      for (let k = 0; k < revInit.length; k++) if (revInit[k] === 0) foggedCount++;
      assert(foggedCount >= 5 && foggedCount < 81, `${tag}: fog initial fogged cells out of range (${foggedCount})`);
      const borderIdx = puzzle.givens.findIndex((g, idx) => {
        if (g !== 0) return false;
        const r = Math.floor(idx / 9);
        const c = idx % 9;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && revInit[nr * 9 + nc] === 0) return true;
          }
        }
        return false;
      });
      if (borderIdx >= 0) {
        const wrongVals = puzzle.givens.slice();
        wrongVals[borderIdx] = (puzzle.solution[borderIdx] % 9) + 1;
        const revWrong = computeFogRevealed(puzzle, wrongVals);
        let wrongFogged = 0;
        for (let k = 0; k < revWrong.length; k++) if (revWrong[k] === 0) wrongFogged++;
        assert(wrongFogged === foggedCount, `${tag}: wrong digit MUST NOT lift fog`);

        const rightVals = puzzle.givens.slice();
        rightVals[borderIdx] = puzzle.solution[borderIdx];
        const revRight = computeFogRevealed(puzzle, rightVals);
        let rightFogged = 0;
        for (let k = 0; k < revRight.length; k++) if (revRight[k] === 0) rightFogged++;
        assert(rightFogged < foggedCount, `${tag}: right digit MUST lift adjacent 3x3 fog`);
      }
    } else if (v.id === 'thermo') {
      assert((puzzle.constraints.thermos?.length ?? 0) >= 4, `${tag}: too few thermos`);
    } else if (v.id === 'arrow') {
      assert((puzzle.constraints.arrows?.length ?? 0) >= 4, `${tag}: too few arrows`);
    } else if (v.id === 'greater') {
      assert((puzzle.constraints.greaterSigns?.length ?? 0) >= 20, `${tag}: too few greater signs`);
    } else if (v.id === 'skyscraper') {
      const sky = puzzle.constraints.skyscraper;
      const clueTotal = sky
        ? [...sky.top, ...sky.bottom, ...sky.left, ...sky.right].filter((x) => x > 0).length
        : 0;
      assert(clueTotal >= 20, `${tag}: too few skyscraper clues (${clueTotal})`);
    } else if (v.id === 'sandwich') {
      const sand = puzzle.constraints.sandwich;
      const clueTotal = sand
        ? [...sand.top, ...sand.left].filter((x) => x >= 0).length
        : 0;
      assert(clueTotal >= 14, `${tag}: too few sandwich clues (${clueTotal})`);
    }

    // 6. Auto-candidate legality check: every active empty cell's legal mask MUST include solution[i]
    const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
    let candOk = true;
    for (const i of ctx.activeIndices) {
      if (puzzle.givens[i] === 0) {
        const m = getLegalMask(ctx, puzzle.givens, i);
        if ((m & (1 << puzzle.solution[i])) === 0) {
          candOk = false;
          break;
        }
      }
    }
    assert(candOk, `${tag}: auto-candidate legal mask excluded true solution digit!`);

    // 7. Teaching hint check
    const hint = findTeachingHint(puzzle, puzzle.givens);
    assert(
      hint !== null && hint.digit === puzzle.solution[hint.cell] && hint.explanation.length > 8,
      `${tag}: teaching hint invalid`
    );

    console.log(
      `  [PASS] ${tag} | givens=${String(givenCount).padStart(2)} | unique=1 | ${dt.toFixed(1).padStart(5)}ms | hint=${hint?.title ?? '-'}`
    );
  }
}

console.log(
  `\n${comboCount}-combo timing summary: avg=${(totalGenMs / comboCount).toFixed(1)}ms, max=${maxGenMs.toFixed(1)}ms (limit < 150ms)\n`
);

console.log('=== 1B. Negative Conflict-Detection Audit Across All 40 Variants ===');
let negTested = 0;
for (const v of VARIANTS) {
  const puzzle = generatePuzzle(v.id, 'beginner', { seed: `neg-${v.id}-2026` });
  const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
  const bad = puzzle.solution.slice();
  const maxD = ctx.maxDigit;

  // Deliberately break this variant's rule on a completed board (or isolated partial board for variant-only rule!)
  const partialBad = new Array<number>(ctx.cellCount).fill(0);
  let testedSpecific = false;

  if (v.id === 'dutchwhisper' && puzzle.constraints.dutchWhispers?.[0]) {
    const line = puzzle.constraints.dutchWhispers[0];
    partialBad[line[0]] = 4;
    partialBad[line[1]] = 6; // diff 2 < 4
    testedSpecific = true;
  } else if (v.id === 'whisper' && puzzle.constraints.whispers?.[0]) {
    const line = puzzle.constraints.whispers[0];
    partialBad[line[0]] = 5;
    testedSpecific = true;
  } else if (v.id === 'nabner' && puzzle.constraints.nabners?.[0]) {
    const line = puzzle.constraints.nabners[0];
    partialBad[line[0]] = 4;
    partialBad[line[line.length - 1]] = 5; // diff 1 < 2
    testedSpecific = true;
  } else if (v.id === 'renban' && puzzle.constraints.renbans?.[0]) {
    const line = puzzle.constraints.renbans[0];
    partialBad[line[0]] = 1;
    partialBad[line[1]] = 9; // span 9 > L
    testedSpecific = true;
  } else if (v.id === 'palindrome' && puzzle.constraints.palindromes?.[0]) {
    const line = puzzle.constraints.palindromes[0];
    partialBad[line[0]] = 2;
    partialBad[line[line.length - 1]] = 7;
    testedSpecific = true;
  } else if (v.id === 'regionsum' && puzzle.constraints.regionSumLines?.[0]) {
    const line = puzzle.constraints.regionSumLines[0];
    for (const c of line) partialBad[c] = puzzle.solution[c];
    // Mutate one cell to break segment sum equality
    partialBad[line[0]] = (partialBad[line[0]] % 9) + 1;
    testedSpecific = true;
  } else if (v.id === 'between' && puzzle.constraints.betweenLines?.[0]) {
    const line = puzzle.constraints.betweenLines[0];
    partialBad[line[0]] = 3;
    partialBad[line[line.length - 1]] = 7;
    partialBad[line[1]] = 8; // outside (3,7)
    testedSpecific = true;
  } else if (v.id === 'lockout' && puzzle.constraints.lockoutLines?.[0]) {
    const line = puzzle.constraints.lockoutLines[0];
    partialBad[line[0]] = 2;
    partialBad[line[line.length - 1]] = 7;
    partialBad[line[1]] = 5; // inside forbidden [2,7]
    testedSpecific = true;
  } else if (v.id === 'entropic' && puzzle.constraints.entropicLines?.[0]) {
    const line = puzzle.constraints.entropicLines[0];
    partialBad[line[0]] = 1;
    partialBad[line[1]] = 2; // both low {1,2,3}
    testedSpecific = true;
  } else if (v.id === 'modular' && puzzle.constraints.modularLines?.[0]) {
    const line = puzzle.constraints.modularLines[0];
    partialBad[line[0]] = 1;
    partialBad[line[1]] = 4; // both mod 1
    testedSpecific = true;
  } else if (v.id === 'fortress' && puzzle.constraints.fortressMask) {
    const fm = puzzle.constraints.fortressMask;
    for (let i = 0; i < 81 && !testedSpecific; i++) {
      if (fm[i] !== 1) continue;
      for (const nb of ctx.orthoAdj[i]) {
        if (fm[nb] === 0) {
          partialBad[i] = 2;
          partialBad[nb] = 7; // fortress 2 <= plain 7
          testedSpecific = true;
          break;
        }
      }
    }
  } else if (v.id === 'xsum' && puzzle.constraints.xSums) {
    const r = puzzle.constraints.xSums.left.findIndex((x) => x > 1);
    if (r >= 0) {
      partialBad[r * 9] = 1; // X=1 forces sum=1 != clue (>1)
      testedSpecific = true;
    }
  } else if (v.id === 'nonconsecutive') {
    partialBad[0] = 4;
    partialBad[1] = 5;
    testedSpecific = true;
  } else if (v.id === 'antiknight') {
    partialBad[0] = 7;
    partialBad[11] = 7; // (0,0) and (1,2) knight jump
    testedSpecific = true;
  } else if (v.id === 'antiking') {
    partialBad[0] = 7;
    partialBad[10] = 7; // (0,0) and (1,1) king diag
    testedSpecific = true;
  } else if (v.id === 'diagonal') {
    partialBad[0] = 7;
    partialBad[40] = 7; // main diag (0,0) and (4,4)
    testedSpecific = true;
  } else if (v.id === 'windoku') {
    partialBad[10] = 7;
    partialBad[20] = 7; // both in top-left window (1,1) and (2,2)
    testedSpecific = true;
  } else if (v.id === 'disjoint') {
    partialBad[0] = 7;
    partialBad[30] = 7; // (0,0) and (3,3) same offset (0,0)
    testedSpecific = true;
  } else if ((v.id === 'kropki' || v.id === 'fog') && puzzle.constraints.kropkiDots?.[0]) {
    const dot = puzzle.constraints.kropkiDots[0];
    partialBad[dot.a] = 1;
    partialBad[dot.b] = 9;
    testedSpecific = true;
  } else if (v.id === 'xv' && puzzle.constraints.xvMarks?.[0]) {
    const xv = puzzle.constraints.xvMarks[0];
    partialBad[xv.a] = 1;
    partialBad[xv.b] = 1;
    testedSpecific = true;
  } else if (v.id === 'thermo' && puzzle.constraints.thermos?.[0]) {
    const t = puzzle.constraints.thermos[0];
    partialBad[t[0]] = 8;
    partialBad[t[1]] = 3;
    testedSpecific = true;
  } else if (v.id === 'arrow' && puzzle.constraints.arrows?.[0]) {
    const a = puzzle.constraints.arrows[0];
    partialBad[a.bulb] = 2;
    for (const sc of a.stem) partialBad[sc] = 5;
    testedSpecific = true;
  } else if (v.id === 'greater' && puzzle.constraints.greaterSigns?.[0]) {
    const g = puzzle.constraints.greaterSigns[0];
    partialBad[g.a] = g.rel === 'gt' ? 2 : 8;
    partialBad[g.b] = g.rel === 'gt' ? 8 : 2;
    testedSpecific = true;
  } else if (v.id === 'oddeven' && puzzle.constraints.oddEven) {
    const idx = puzzle.constraints.oddEven.findIndex((x) => x !== 0);
    if (idx >= 0) {
      partialBad[idx] = puzzle.constraints.oddEven[idx] === 1 ? 2 : 1;
      testedSpecific = true;
    }
  } else if (v.id === 'killer' && puzzle.constraints.killerCages?.[0]) {
    const cg = puzzle.constraints.killerCages[0];
    for (const c of cg.cells) partialBad[c] = puzzle.solution[c];
    partialBad[cg.cells[0]] = (partialBad[cg.cells[0]] % 9) + 1;
    testedSpecific = true;
  } else if (v.id === 'littlekiller' && puzzle.constraints.littleKillers?.[0]) {
    const lk = puzzle.constraints.littleKillers[0];
    for (const c of lk.cells) partialBad[c] = puzzle.solution[c];
    partialBad[lk.cells[0]] = (partialBad[lk.cells[0]] % 9) + 1;
    testedSpecific = true;
  } else if (v.id === 'quadruple' && puzzle.constraints.quadruples?.[0]) {
    const q = puzzle.constraints.quadruples[0];
    const notIn = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((d) => !q.digits.includes(d)) ?? 9;
    partialBad[q.r * 9 + q.c] = notIn;
    partialBad[q.r * 9 + q.c + 1] = notIn;
    partialBad[(q.r + 1) * 9 + q.c] = notIn;
    partialBad[(q.r + 1) * 9 + q.c + 1] = notIn;
    testedSpecific = true;
  } else if (v.id === 'skyscraper' && puzzle.constraints.skyscraper) {
    const r = puzzle.constraints.skyscraper.left.findIndex((x) => x > 1);
    if (r >= 0) {
      partialBad[r * 9] = 9; // height 9 at edge forces visible=1 != clue
      testedSpecific = true;
    }
  } else if (v.id === 'sandwich' && puzzle.constraints.sandwich) {
    const r = puzzle.constraints.sandwich.left.findIndex((x) => x > 0);
    if (r >= 0) {
      partialBad[r * 9] = 1;
      partialBad[r * 9 + 1] = 9; // adjacent -> sum 0 != clue (>0)
      testedSpecific = true;
    }
  }

  if (testedSpecific) {
    assert(
      findRuleConflicts(ctx, partialBad).size > 0,
      `${v.id}: findRuleConflicts failed to catch deliberate variant-specific violation!`
    );
  }
  // Always also verify full-board mutation is rejected by validateCompletedBoard
  const firstAct = ctx.activeIndices[0];
  bad[firstAct] = (bad[firstAct] % maxD) + 1;
  assert(
    !validateCompletedBoard(bad, puzzle.variant, puzzle.size, puzzle.constraints).valid,
    `${v.id}: validateCompletedBoard failed to reject mutated board!`
  );
  negTested++;
}
console.log(`  [PASS] All ${negTested}/40 variants caught deliberate constraint violations cleanly!\n`);

console.log('=== 2. Killer Sum Partition, Margin Math & Daily Challenge Consistency Check ===');
// Daily challenge spec -> generated puzzle difficulty & variant must match 100% across multiple dates
for (const sampleDate of ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2027-01-01']) {
  const dSpec = getDailyChallengeSpec(sampleDate);
  const dPuzzle = generatePuzzle(dSpec.variant, dSpec.difficulty, {
    seed: dSpec.seed,
    dailyDate: dSpec.date,
  });
  assert(
    dPuzzle.variant === dSpec.variant &&
      dPuzzle.difficulty === dSpec.difficulty &&
      dPuzzle.dailyDate === dSpec.date &&
      dPuzzle.seed === dSpec.seed,
    `Daily puzzle mismatch for ${sampleDate}: expected ${dSpec.variant}/${dSpec.difficulty}, got ${dPuzzle.variant}/${dPuzzle.difficulty}`
  );
  const dSolCount = countSolutions(dPuzzle.givens, dPuzzle.variant, dPuzzle.size, dPuzzle.constraints, 2, 200000);
  assert(dSolCount === 1, `Daily puzzle for ${sampleDate} must have unique solution (got ${dSolCount})`);
}
const c3_7 = getKillerCombinations(3, 7);
assert(c3_7.length === 1 && c3_7[0].join('+') === '1+2+4', `3 cells sum 7 expected [1+2+4], got ${JSON.stringify(c3_7)}`);
const c2_17 = getKillerCombinations(2, 17);
assert(c2_17.length === 1 && c2_17[0].join('+') === '8+9', `2 cells sum 17 expected [8+9], got ${JSON.stringify(c2_17)}`);
assert(evaluateMarginMath('45-17-14') === 14, 'Margin math 45-17-14 must equal 14');
assert(evaluateMarginMath('13 + 11') === 24, 'Margin math 13 + 11 must equal 24');
assert(evaluateMarginMath('17') === null, 'Plain number should not trigger eval badge');
console.log('  [PASS] Killer combinations & Margin quick math auto-eval verified');

console.log('\n=== 3. Save / Transfer (OMNI2: deflate-raw + OMNI1: Compat + JSON + 4-Side Notes) Check ===');
// 3a. Verify 4-tier monotonic peakErrorCheckMode (strict < off < conflict < solution) & honest runAudit rules
assert(maxErrorCheckMode('strict', 'strict') === 'strict', 'strict -> strict must be strict');
assert(maxErrorCheckMode('strict', 'off') === 'off', 'strict -> off must escalate');
assert(maxErrorCheckMode('off', 'strict') === 'off', 'off -> strict MUST stay off (monotonic peak)');
assert(maxErrorCheckMode('off', 'conflict') === 'conflict', 'off -> conflict must escalate');
assert(maxErrorCheckMode('conflict', 'solution') === 'solution', 'conflict -> solution must escalate');
assert(maxErrorCheckMode('solution', 'strict') === 'solution', 'solution -> strict MUST stay solution (monotonic peak)');
assert(maxErrorCheckMode('conflict', 'off') === 'conflict', 'conflict -> off MUST stay conflict (monotonic peak)');

const auditStrict = auditRunIntegrity({
  hintsUsed: 0,
  peakErrorCheckMode: 'strict',
  usedAutoCandidates: false,
  usedBookmarkRestore: false,
});
assert(
  auditStrict.isPureHardcore &&
    auditStrict.honorTag === '硬核 · 零辅助盲解' &&
    auditStrict.errorCheckLabel === '硬核',
  'Strict zero-assist run must earn 硬核 · 零辅助盲解'
);

const auditPure = auditRunIntegrity({
  hintsUsed: 0,
  peakErrorCheckMode: 'off',
  usedAutoCandidates: false,
  usedBookmarkRestore: false,
});
assert(
  auditPure.isPureHardcore &&
    auditPure.honorTag === '中核 · 零辅助推理' &&
    auditPure.errorCheckLabel === '中核',
  'Off zero-assist run must earn 中核 · 零辅助推理'
);

const auditConflict = auditRunIntegrity({
  hintsUsed: 0,
  peakErrorCheckMode: 'conflict',
  usedAutoCandidates: false,
  usedBookmarkRestore: false,
});
assert(
  !auditConflict.isPureHardcore &&
    auditConflict.honorTag === '轻核 · 零提示通关' &&
    !auditConflict.honorTag.includes('零辅助') &&
    auditConflict.assistBadges.some((b) => b.label === '轻核'),
  'Conflict error-check run MUST earn 轻核 and NOT 零辅助'
);

const auditAutoCand = auditRunIntegrity({
  hintsUsed: 0,
  peakErrorCheckMode: 'strict',
  usedAutoCandidates: true,
  usedBookmarkRestore: false,
});
assert(
  !auditAutoCand.isPureHardcore &&
    auditAutoCand.honorTag === '硬核 · 自动候选' &&
    !auditAutoCand.honorTag.includes('零辅助') &&
    auditAutoCand.assistBadges.some((b) => b.label === '硬核') &&
    auditAutoCand.assistBadges.some((b) => b.label === '自动候选'),
  'Auto-candidates run MUST NOT receive 零辅助 even in 硬核 mode'
);

const auditSolutionAndBm = auditRunIntegrity({
  hintsUsed: 2,
  peakErrorCheckMode: 'solution',
  usedAutoCandidates: true,
  usedBookmarkRestore: true,
});
assert(
  !auditSolutionAndBm.isPureHardcore &&
    auditSolutionAndBm.assistBadges.some((b) => b.label === '无核') &&
    auditSolutionAndBm.assistBadges.some((b) => b.label === '自动候选') &&
    auditSolutionAndBm.assistBadges.some((b) => b.label === '提示 ×2') &&
    auditSolutionAndBm.assistBadges.some((b) => b.label === '快照回档'),
  'All used assists + peak 无核 tier must be explicitly badged'
);

// 3b. Verify 100% deterministic puzzle base reconstruction across diverse variants (including grandmaster!)
for (const detVariant of [
  'classic',
  'samurai',
  'killer',
  'fog',
  'thermo',
  'jigsaw',
  'sohei',
  'mega12',
  'whisper',
  'skyscraper',
  'sandwich',
  'xsum',
  'fortress',
] as const) {
  const p = generatePuzzle(detVariant, 'intermediate', { seed: `det-seed-${detVariant}` });
  assert(p.seed === `det-seed-${detVariant}`, `Puzzle seed must be stored for ${detVariant}`);
  const base = generateDeterministicBase(detVariant, 'intermediate', p.seed!);
  assert(
    JSON.stringify(base.solution) === JSON.stringify(p.solution) &&
      JSON.stringify(base.constraints) === JSON.stringify(p.constraints),
    `Deterministic base reconstruction mismatch for ${detVariant}`
  );
}

const store = createEmptyStore();
assert(store.preferences.showRulers === false, 'Default showRulers must be false');
assert(store.preferences.showMarginNotes === true, 'Default showMarginNotes must be true');
assert(store.preferences.allowRightDragPan === false, 'Default allowRightDragPan must be false');
assert(
  store.preferences.toolPanels.input === true &&
    store.preferences.toolPanels.candidates === true &&
    store.preferences.toolPanels.highlight === false &&
    store.preferences.toolPanels.cellColor === false &&
    store.preferences.toolPanels.calc45 === false,
  'Default toolPanels should open only input & candidates'
);

store.preferences.theme = 'bamboo';
store.preferences.largeFont = true;
store.preferences.errorCheckMode = 'off';
store.preferences.showRulers = true;
store.preferences.allowRightDragPan = true;
const pClassic = generatePuzzle('classic', 'grandmaster', { seed: 'save-test-classic-gm' });
const pKiller = generatePuzzle('killer', 'expert', { seed: 'save-test-killer' });
const sClassic = createFreshSession(pClassic, 'solution');
sClassic.usedAutoCandidates = true;
sClassic.autoCandidatesUsed = true;
sClassic.usedBookmarkRestore = true;
const firstEmpty = sClassic.values.indexOf(0);
sClassic.values[firstEmpty] = pClassic.solution[firstEmpty];
const secondEmpty = sClassic.values.indexOf(0);
sClassic.centerNotes[secondEmpty] = (1 << 2) | (1 << 5);
sClassic.cornerNotes[secondEmpty] = 1 << 9;
applyMultiColorToCells(sClassic, [firstEmpty], 7, true);
applyMultiColorToCells(sClassic, [firstEmpty], 2, true); // Multi-color stack: color 2 + color 7!
assert(sClassic.colorMasks[firstEmpty] === ((1 << 1) | (1 << 6)), 'Multi-color bitmask stacking failed');
sClassic.moveLog.push({ t: 3, c: firstEmpty, v: pClassic.solution[firstEmpty] });
sClassic.candidateColors[`${firstEmpty}:5`] = 3;
sClassic.links.push({ kind: 'solid-arrow', from: 0, to: 10, color: 'blue' });
sClassic.edgeWalls.push({ a: 4, b: 5, color: 'red' });
sClassic.jointNotes['0,1'] = { text: '11', color: 'amber' };
sClassic.jointNotes['2,2'] = { text: '47', color: 'blue' };
sClassic.jointNotes['18,17'] = { text: '3', color: 'red' };
sClassic.cellMarks[12] = { symbol: 'star', color: 'amber' };
sClassic.topNotes[2] = '13+11';
sClassic.bottomNotes[1] = '4+7';
sClassic.leftNotes[5] = '9';
sClassic.rightNotes[3] = '45-17-14';
sClassic.rightNotes[7] = '258';
sClassic.bookmark = {
  savedAt: 1700000000000,
  stepCount: 4,
  snapshot: {
    values: sClassic.values.slice(),
    centerNotes: sClassic.centerNotes.slice(),
    cornerNotes: sClassic.cornerNotes.slice(),
    colors: sClassic.colors.slice(),
    colorMasks: sClassic.colorMasks.slice(),
    candidateColors: { ...sClassic.candidateColors },
    links: sClassic.links.slice(),
    edgeWalls: sClassic.edgeWalls.slice(),
    jointNotes: { ...sClassic.jointNotes },
    cellMarks: { ...sClassic.cellMarks },
    killerEliminated: {},
  },
};
store.preferences.toolPanels.cellColor = true;
store.preferences.toolPanels.drawing = true;
store.preferences.toolPanels.calc45 = true;
store.preferences.toolPreset = 'recommended';
store.sessions.classic = sClassic;

// Active killer session (with user progress & strict error-check tier roundtrip check)
const sKiller = createFreshSession(pKiller, 'strict');
const killerEmpty = sKiller.values.indexOf(0);
sKiller.values[killerEmpty] = pKiller.solution[killerEmpty];
sKiller.centerNotes[sKiller.values.indexOf(0)] = (1 << 1) | (1 << 4);
store.sessions.killer = sKiller;

// Active mega12 session
const pMega12 = generatePuzzle('mega12', 'beginner', { seed: 'save-test-mega12' });
const pSamurai = generatePuzzle('samurai', 'beginner', { seed: 'save-test-samurai' });
const sMega12 = createFreshSession(pMega12);
sMega12.candidateColors['0:12'] = 4;
store.sessions.mega12 = sMega12;

// Active samurai session with edgeScratchNotes & jointNotes
const sSamurai = createFreshSession(pSamurai);
sSamurai.edgeScratchNotes['9,3'] = '14+9';
sSamurai.edgeScratchNotes['-1,0'] = '27';
sSamurai.jointNotes['12,12'] = { text: '9', color: 'green' };
store.sessions.samurai = sSamurai;

// Active whisper session with inline fallback test (strip seed on purpose to verify fallback!)
const pWhisper = generatePuzzle('whisper', 'intermediate', { seed: 'save-test-whisper' });
delete pWhisper.seed;
const sWhisper = createFreshSession(pWhisper);
const whisperEmpty = sWhisper.values.indexOf(0);
sWhisper.values[whisperEmpty] = pWhisper.solution[whisperEmpty];
store.sessions.whisper = sWhisper;

// Untouched empty sohei session (MUST be dropped in OMNI2: to keep save codes ultra-compact!)
const pSohei = generatePuzzle('sohei', 'beginner', { seed: 'save-test-sohei' });
const sSoheiUntouched = createFreshSession(pSohei);
assert(isUntouchedEmptySession(sSoheiUntouched), 'Fresh session must be detected as untouched empty');
store.sessions.sohei = sSoheiUntouched;

addCompletionRecord(store, {
  id: 'rec-1',
  variant: 'classic',
  difficulty: 'grandmaster',
  elapsedSeconds: 125,
  mistakes: 0,
  hintsUsed: 0,
  errorCheckMode: 'solution',
  peakErrorCheckMode: 'solution',
  usedAutoCandidates: true,
  usedBookmarkRestore: true,
  completedAt: Date.now(),
  boardSnap: {
    size: 9,
    maxDigit: 9,
    givens: pClassic.givens.join(''),
    solution: pClassic.solution.join(''),
  },
  moveLog: [{ t: 3, c: firstEmpty, v: pClassic.solution[firstEmpty] }],
});
store.dailyCompleted['2026-12-25'] = {
  date: '2026-12-25',
  variant: 'antiknight',
  difficulty: 'expert',
  elapsedSeconds: 240,
  mistakes: 0,
  hintsUsed: 1,
  completedAt: Date.now(),
};

// 3b. OMNI2: export/import roundtrip + exact OMNI1 vs OMNI2 size benchmark
const codeV1 = exportSaveCodeV1(store);
const codeV2 = await exportSaveCode(store);
assert(codeV1.startsWith('OMNI1:'), 'Legacy V1 save code must start with OMNI1:');
assert(codeV2.startsWith('OMNI2:'), 'Default V2 save code must start with OMNI2:');
const reductionPct = ((1 - codeV2.length / codeV1.length) * 100).toFixed(1);
console.log(
  `  [BENCH] Multi-variant save code (Classic + Killer + Mega12 + Samurai + Whisper + untouched Sohei + Record): OMNI1=${codeV1.length} chars -> OMNI2=${codeV2.length} chars (-${reductionPct}%)`
);
assert(codeV2.length < codeV1.length * 0.25, `OMNI2: must be dramatically smaller than OMNI1: (${codeV2.length} vs ${codeV1.length})`);

const decodedV2 = await parseSaveCode(codeV2);
assert(decodedV2.ok, `OMNI2: Save code decode failed: ${decodedV2.ok ? '' : decodedV2.error}`);
if (decodedV2.ok) {
  assert(decodedV2.store.preferences.theme === 'bamboo', 'OMNI2: Theme mismatch after roundtrip');
  assert(decodedV2.store.preferences.largeFont === true, 'OMNI2: largeFont mismatch after roundtrip');
  assert(decodedV2.store.preferences.showRulers === true, 'OMNI2: showRulers mismatch after roundtrip');
  assert(decodedV2.store.preferences.showMarginNotes === true, 'OMNI2: showMarginNotes mismatch after roundtrip');
  assert(decodedV2.store.preferences.allowRightDragPan === true, 'OMNI2: allowRightDragPan mismatch after roundtrip');
  assert(decodedV2.store.preferences.toolPanels.cellColor === true, 'OMNI2: toolPanels.cellColor lost after roundtrip');
  assert(decodedV2.store.preferences.toolPanels.drawing === true, 'OMNI2: toolPanels.drawing lost after roundtrip');
  assert(decodedV2.store.preferences.toolPanels.calc45 === true, 'OMNI2: toolPanels.calc45 lost after roundtrip');
  assert(decodedV2.store.preferences.toolPreset === 'recommended', 'OMNI2: toolPreset lost after roundtrip');
  assert(
    decodedV2.store.sessions.classic?.values[firstEmpty] === pClassic.solution[firstEmpty] &&
      decodedV2.store.sessions.classic?.centerNotes[secondEmpty] === ((1 << 2) | (1 << 5)) &&
      decodedV2.store.sessions.classic?.cornerNotes[secondEmpty] === (1 << 9),
    'OMNI2: Sparse values/centerNotes/cornerNotes lost after roundtrip'
  );
  assert(
    decodedV2.store.sessions.classic?.colorMasks[firstEmpty] === ((1 << 1) | (1 << 6)) &&
      decodedV2.store.sessions.classic?.colors[firstEmpty] === 2,
    'OMNI2: Multi-color mask or reconstructed primary color lost after roundtrip'
  );
  assert(decodedV2.store.sessions.classic?.candidateColors[`${firstEmpty}:5`] === 3, 'OMNI2: candidateColors lost after roundtrip');
  assert(decodedV2.store.sessions.classic?.links.length === 1 && decodedV2.store.sessions.classic.links[0].kind === 'solid-arrow', 'OMNI2: links lost after roundtrip');
  assert(decodedV2.store.sessions.classic?.edgeWalls.length === 1 && decodedV2.store.sessions.classic.edgeWalls[0].a === 4, 'OMNI2: edgeWalls lost after roundtrip');
  assert(
    decodedV2.store.sessions.classic?.jointNotes['0,1']?.text === '11' &&
      decodedV2.store.sessions.classic?.jointNotes['0,1']?.color === 'amber' &&
      decodedV2.store.sessions.classic?.jointNotes['2,2']?.text === '47' &&
      decodedV2.store.sessions.classic?.jointNotes['18,17']?.text === '3',
    'OMNI2: jointNotes lost after roundtrip'
  );
  assert(decodedV2.store.sessions.classic?.cellMarks[12]?.symbol === 'star', 'OMNI2: cellMarks lost after roundtrip');
  assert(
    decodedV2.store.sessions.classic?.topNotes[2] === '13+11' &&
      decodedV2.store.sessions.classic?.bottomNotes[1] === '4+7' &&
      decodedV2.store.sessions.classic?.leftNotes[5] === '9' &&
      decodedV2.store.sessions.classic?.rightNotes[3] === '45-17-14' &&
      decodedV2.store.sessions.classic?.rightNotes[7] === '258',
    'OMNI2: 4-side margin notes lost after roundtrip'
  );
  assert(
    decodedV2.store.sessions.classic?.bookmark?.stepCount === 4 &&
      decodedV2.store.sessions.classic?.bookmark?.snapshot.values[firstEmpty] === pClassic.solution[firstEmpty] &&
      decodedV2.store.sessions.classic?.bookmark?.snapshot.colorMasks?.[firstEmpty] === ((1 << 1) | (1 << 6)),
    'OMNI2: Bookmark snapshot lost after roundtrip'
  );
  assert(
    Boolean(decodedV2.store.sessions.killer) &&
      decodedV2.store.sessions.killer?.peakErrorCheckMode === 'strict' &&
      decodedV2.store.sessions.killer?.values[killerEmpty] === pKiller.solution[killerEmpty] &&
      JSON.stringify(decodedV2.store.sessions.killer?.puzzle.constraints) === JSON.stringify(pKiller.constraints),
    'OMNI2: Seed-reconstructed Killer session, strict peakErrorCheckMode, or cages mismatch after roundtrip'
  );
  assert(
    Boolean(decodedV2.store.sessions.mega12) && decodedV2.store.sessions.mega12?.candidateColors['0:12'] === 4,
    'OMNI2: Mega12 session or 12-symbol candidateColor lost after roundtrip'
  );
  assert(
    Boolean(decodedV2.store.sessions.samurai) &&
      decodedV2.store.sessions.samurai?.puzzle.size === 21 &&
      JSON.stringify(decodedV2.store.sessions.samurai?.puzzle.givens) === JSON.stringify(pSamurai.givens) &&
      decodedV2.store.sessions.samurai?.edgeScratchNotes['9,3'] === '14+9' &&
      decodedV2.store.sessions.samurai?.edgeScratchNotes['-1,0'] === '27' &&
      decodedV2.store.sessions.samurai?.jointNotes['12,12']?.text === '9' &&
      decodedV2.store.sessions.samurai?.jointNotes['12,12']?.color === 'green',
    'OMNI2: Samurai 21x21 session, givens, edgeScratchNotes or jointNotes lost after roundtrip'
  );
  assert(
    Boolean(decodedV2.store.sessions.whisper?.puzzle.constraints.whispers?.length) &&
      decodedV2.store.sessions.whisper?.values[whisperEmpty] === pWhisper.solution[whisperEmpty],
    'OMNI2: Inline fallback (seedless whisper session) lost after roundtrip'
  );
  assert(
    !decodedV2.store.sessions.sohei,
    'OMNI2: Untouched empty sohei session should be omitted for compactness'
  );
  assert(
    decodedV2.store.sessions.classic?.puzzle.difficulty === 'grandmaster' &&
      decodedV2.store.sessions.classic?.peakErrorCheckMode === 'solution' &&
      decodedV2.store.sessions.classic?.usedAutoCandidates === true &&
      decodedV2.store.sessions.classic?.usedBookmarkRestore === true,
    'OMNI2: grandmaster difficulty or session audit flags lost after roundtrip'
  );
  const gmRecs = getTopRecords(decodedV2.store, 'classic', 'grandmaster', 50);
  assert(
    gmRecs.length === 1 &&
      gmRecs[0].peakErrorCheckMode === 'solution' &&
      gmRecs[0].usedAutoCandidates === true &&
      gmRecs[0].usedBookmarkRestore === true,
    'OMNI2: Grandmaster top record or record audit flags lost after roundtrip'
  );
  assert(Boolean(decodedV2.store.dailyCompleted['2026-12-25']), 'OMNI2: Daily check-in lost after roundtrip');
}

// 3c. Legacy OMNI1: backwards-compatible decoding check
const decodedV1 = await parseSaveCode(codeV1);
assert(decodedV1.ok, `Legacy OMNI1: decode failed: ${decodedV1.ok ? '' : decodedV1.error}`);
if (decodedV1.ok) {
  assert(
    decodedV1.store.sessions.classic?.moveLog.length === 1 &&
      decodedV1.store.records[0]?.moveLog?.length === 1 &&
      decodedV1.store.sessions.sohei?.puzzle.size === 21,
    'Legacy OMNI1: backwards-compatibility decode mismatch'
  );
}

// Legacy save migration check (rowNotes -> rightNotes, colNotes -> bottomNotes, coloring -> cellColor + candColor)
const legacySession = {
  ...createFreshSession(pClassic),
  rowNotes: ['17', '', '', '45-12', '', '', '', '', ''],
  colNotes: ['', '4+7', '', '', '', '', '', '', ''],
} as Record<string, unknown>;
delete legacySession.topNotes;
delete legacySession.bottomNotes;
delete legacySession.leftNotes;
delete legacySession.rightNotes;
delete legacySession.jointNotes;
const legacyRawPayload = {
  app: 'omni-sudoku',
  schemaVersion: 1,
  appVersion: 'v0.1.0',
  preferences: {
    theme: 'paper',
    toolPanels: { input: true, coloring: true, scratchpad: true },
  },
  sessions: { classic: legacySession },
  dailySession: null,
  records: [],
  dailyCompleted: {},
};
const legacyRes = await parseSaveJson(JSON.stringify(legacyRawPayload));
assert(legacyRes.ok, `Legacy migration parse failed: ${legacyRes.ok ? '' : legacyRes.error}`);
if (legacyRes.ok) {
  const migSess = legacyRes.store.sessions.classic;
  assert(legacyRes.store.preferences.showRulers === false, 'Migrated legacy save showRulers should default false');
  assert(
    legacyRes.store.preferences.toolPanels.cellColor === true,
    'Legacy coloring panel should migrate to cellColor'
  );
  assert(
    migSess?.rightNotes[0] === '17' &&
      migSess?.rightNotes[3] === '45-12' &&
      migSess?.bottomNotes[1] === '4+7' &&
      migSess?.topNotes.length === 9 &&
      migSess?.leftNotes.length === 9 &&
      migSess?.topNotes[0] === '' &&
      migSess?.leftNotes[0] === '' &&
      Object.keys(migSess?.jointNotes ?? {}).length === 0,
    'Legacy rowNotes/colNotes migration to 4-side notes & empty jointNotes failed'
  );
}

// Tamper checks on OMNI2: and OMNI1:
const tamperedV2 = codeV2.slice(0, -1) + (codeV2.endsWith('A') ? 'B' : 'A');
const tamperedV2Res = await parseSaveCode(tamperedV2);
assert(!tamperedV2Res.ok, 'Tampered OMNI2: code MUST be rejected');

const tamperedV1 = codeV1.slice(0, -1) + (codeV1.endsWith('A') ? 'B' : 'A');
const tamperedV1Res = await parseSaveCode(tamperedV1);
assert(!tamperedV1Res.ok, 'Tampered OMNI1: code MUST be rejected');

// Cross-game rejection checks (CHESS1:, PRISM1:, PRISM2:, AURA1:, AURA2:)
for (const foreign of [
  'CHESS1:12345678:eyJhcHAiOiJjaGVzcyJ9',
  'PRISM1:12345678:eyJhcHAiOiJwcmlzbSJ9',
  'PRISM2:12345678:eyJhcHAiOiJwcmlzbSJ9',
  'AURA1:12345678:eyJhcHAiOiJhdXJhIn0',
  'AURA2:12345678:eyJhcHAiOiJhdXJhIn0',
]) {
  const crossRes = await parseSaveCode(foreign);
  assert(!crossRes.ok, `Cross-game code ${foreign.slice(0, 7)} MUST be rejected`);
}

// JSON export/import (preserves full moveLog!) + tamper check
const jsonText = exportSaveJson(store);
const jsonOk = await parseSaveJson(jsonText);
assert(
  jsonOk.ok &&
    jsonOk.store.sessions.classic?.moveLog.length === 1 &&
    jsonOk.store.records[0]?.moveLog?.length === 1,
  `JSON save import failed or lost moveLog: ${jsonOk.ok ? '' : jsonOk.error}`
);
const jsonV2FileRes = await parseSaveJson(codeV2);
assert(jsonV2FileRes.ok, 'parseSaveJson must also accept OMNI2: single-line text files');
const tamperedJson = jsonText.replace('"bamboo"', '"night"');
const jsonTamperRes = await parseSaveJson(tamperedJson);
assert(!jsonTamperRes.ok, 'Tampered JSON save MUST be rejected');
const foreignJsonRes = await parseSaveJson(JSON.stringify({ app: 'other-game', schemaVersion: 1 }));
assert(!foreignJsonRes.ok, 'Foreign game JSON MUST be rejected');

// Single-session benchmark (typical Classic + 10 moves)
const singleStore = createEmptyStore();
const sSingle = createFreshSession(pClassic);
for (let k = 0; k < 10; k++) {
  const idx = sSingle.values.indexOf(0);
  if (idx >= 0) sSingle.values[idx] = pClassic.solution[idx];
}
singleStore.sessions.classic = sSingle;
const singleV1 = exportSaveCodeV1(singleStore);
const singleV2 = await exportSaveCode(singleStore);
const singlePct = ((1 - singleV2.length / singleV1.length) * 100).toFixed(1);
console.log(
  `  [BENCH] Single Classic session (10 moves): OMNI1=${singleV1.length} chars -> OMNI2=${singleV2.length} chars (-${singlePct}%)`
);

// Verify 4-layer non-destructive erase (values -> active mode -> notes -> colors/marks)
const eraseTestSess = createFreshSession(pClassic);
const eCell = eraseTestSess.values.indexOf(0);
eraseTestSess.values[eCell] = 5;
eraseTestSess.centerNotes[eCell] = (1 << 2) | (1 << 5);
eraseTestSess.cornerNotes[eCell] = 1 << 9;
applyMultiColorToCells(eraseTestSess, [eCell], 3, true);
applyMultiColorToCells(eraseTestSess, [eCell], 6, true);
eraseTestSess.cellMarks[eCell] = { symbol: 'star', color: 'amber' };

const er1 = applyLayeredErase(eraseTestSess, [eCell], 'center');
assert(
  er1.layer === 'value' && eraseTestSess.values[eCell] === 0 && eraseTestSess.colorMasks[eCell] === ((1 << 2) | (1 << 5)),
  'Layer 1 erase must clear ONLY value and keep multi-color intact'
);
const er2 = applyLayeredErase(eraseTestSess, [eCell], 'center');
assert(
  er2.layer === 'mode' && eraseTestSess.centerNotes[eCell] === 0 && eraseTestSess.cornerNotes[eCell] === (1 << 9) && eraseTestSess.colorMasks[eCell] !== 0,
  'Layer 2 erase in center mode must clear ONLY centerNotes and keep cornerNotes & color intact'
);
const er3 = applyLayeredErase(eraseTestSess, [eCell], 'center');
assert(
  er3.layer === 'notes' && eraseTestSess.cornerNotes[eCell] === 0 && eraseTestSess.colorMasks[eCell] !== 0,
  'Layer 3 erase must clear remaining pencil notes while STILL keeping color intact'
);
const er4 = applyLayeredErase(eraseTestSess, [eCell], 'center');
assert(
  er4.layer === 'visual' && eraseTestSess.colorMasks[eCell] === 0 && !eraseTestSess.cellMarks[eCell],
  'Layer 4 erase must clear colors and quick marks'
);
console.log('  [PASS] OMNI2: (deflate-raw) & OMNI1: compat & JSON roundtrip, multi-color split, 4-layer erase, tamper & cross-game rejection all verified');

console.log('\n=== 4. Zero Native Dialog / HTML title Attribute Audit ===');
function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walkFiles(full));
    else if (/\.(ts|html|css)$/.test(name)) out.push(full);
  }
  return out;
}
const rootDir = process.cwd();
const filesToScan = [join(rootDir, 'index.html'), ...walkFiles(join(rootDir, 'src'))];
for (const file of filesToScan) {
  const content = readFileSync(file, 'utf8');
  assert(!/\b(alert|confirm|prompt)\s*\(/.test(content), `Forbidden native dialog call in ${file}`);
  assert(!/\btitle\s*=\s*["']/.test(content), `Forbidden HTML title attribute in ${file}`);
  assert(!/<select\b/i.test(content), `Forbidden native <select> element in ${file}`);
}
const appSource = readFileSync(join(rootDir, 'src/ui/app.ts'), 'utf8');
assert(
  !/centerNotes\[p\]\s*&=/.test(appSource) && !/cornerNotes\[p\]\s*&=/.test(appSource),
  'app.ts MUST NEVER auto-delete peer candidates when placing a digit'
);
const forbiddenRuleUiWords = /(悬浮|画布缩放|物理键盘|工作台|拆分速查|自动高亮|坐标标尺|四边手记)/;
for (const v of VARIANTS) {
  assert(
    v.recommendedTools.length >= 2 && v.recommendedNoteTip.length >= 6,
    `${v.id}: missing recommendedTools or recommendedNoteTip`
  );
  assert(
    !forbiddenRuleUiWords.test(v.ruleSummary) && !forbiddenRuleUiWords.test(v.ruleDetail),
    `${v.id}: variant rule text must NOT contain UI/system jargon`
  );
}
const ruleSheetSource = readFileSync(join(rootDir, 'src/ui/ruleSheet.ts'), 'utf8');
assert(
  !forbiddenRuleUiWords.test(ruleSheetSource),
  'ruleSheet.ts must contain 100% pure gameplay rules with ZERO UI/system talk'
);
console.log(`  [PASS] Scanned ${filesToScan.length} source files: 0 native dialogs/title/select, pure gameplay rules & ${VARIANTS.length} recommendedTools verified`);

console.log(`\n========================================`);
console.log(`TOTAL ASSERTIONS: ${passed} passed, ${failed} failed`);
console.log(`========================================`);

if (failed > 0) {
  process.exit(1);
}
