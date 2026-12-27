import type {
  ArrowSpec,
  Difficulty,
  GreaterSign,
  GridSize,
  KillerCage,
  KropkiDot,
  LittleKillerClue,
  MaxDigit,
  PuzzleConstraints,
  PuzzleData,
  QuadrupleClue,
  SandwichClues,
  SkyscraperClues,
  SubgridSpec,
  VariantId,
  XvMark,
} from './types.ts';
import { createRng, type Rng } from './prng.ts';
import { buildActiveMask, getSubgridsForVariant, VARIANT_MAP } from './variants.ts';
import {
  compileContext,
  computeSandwichSum,
  computeXSum,
  countVisibleSkyscrapers,
  solveWithContext,
  type CompiledContext,
} from './solver.ts';
import {
  ANTIKING_SEEDS,
  ANTIKNIGHT_SEEDS,
  DIAGONAL_SEEDS,
  JIGSAW_SEEDS,
  NONCONSECUTIVE_SEEDS,
  WINDOKU_SEEDS,
} from './seedPools.ts';

/** Target minimum remaining givens by variant & difficulty */
const TARGET_GIVENS: Record<VariantId, Record<Difficulty, number>> = {
  mini4:          { beginner: 10,  intermediate: 8,   expert: 6,   master: 4,   grandmaster: 4   },
  mini6:          { beginner: 20,  intermediate: 16,  expert: 13,  master: 10,  grandmaster: 8   },
  mega12:         { beginner: 84,  intermediate: 72,  expert: 60,  master: 50,  grandmaster: 44  },
  twin:           { beginner: 82,  intermediate: 68,  expert: 56,  master: 46,  grandmaster: 40  },
  staircase:      { beginner: 120, intermediate: 100, expert: 84,  master: 70,  grandmaster: 60  },
  flower:         { beginner: 102, intermediate: 84,  expert: 70,  master: 58,  grandmaster: 50  },
  sohei:          { beginner: 154, intermediate: 128, expert: 108, master: 92,  grandmaster: 80  },
  samurai:        { beginner: 195, intermediate: 162, expert: 138, master: 118, grandmaster: 102 },
  classic:        { beginner: 42,  intermediate: 34,  expert: 28,  master: 24,  grandmaster: 20  },
  diagonal:       { beginner: 38,  intermediate: 30,  expert: 24,  master: 20,  grandmaster: 16  },
  jigsaw:         { beginner: 40,  intermediate: 32,  expert: 26,  master: 22,  grandmaster: 17  },
  windoku:        { beginner: 36,  intermediate: 28,  expert: 22,  master: 18,  grandmaster: 14  },
  disjoint:       { beginner: 34,  intermediate: 27,  expert: 21,  master: 17,  grandmaster: 13  },
  antiknight:     { beginner: 34,  intermediate: 26,  expert: 20,  master: 16,  grandmaster: 12  },
  antiking:       { beginner: 36,  intermediate: 28,  expert: 22,  master: 18,  grandmaster: 14  },
  nonconsecutive: { beginner: 34,  intermediate: 26,  expert: 20,  master: 15,  grandmaster: 12  },
  fortress:       { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  whisper:        { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  dutchwhisper:   { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  nabner:         { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  renban:         { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  palindrome:     { beginner: 36,  intermediate: 28,  expert: 22,  master: 17,  grandmaster: 13  },
  between:        { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  lockout:        { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  entropic:       { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  modular:        { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  thermo:         { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  arrow:          { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  kropki:         { beginner: 36,  intermediate: 28,  expert: 22,  master: 17,  grandmaster: 13  },
  fog:            { beginner: 22,  intermediate: 16,  expert: 12,  master: 9,   grandmaster: 6   },
  oddeven:        { beginner: 38,  intermediate: 30,  expert: 24,  master: 19,  grandmaster: 15  },
  greater:        { beginner: 36,  intermediate: 28,  expert: 22,  master: 16,  grandmaster: 12  },
  killer:         { beginner: 28,  intermediate: 18,  expert: 8,   master: 0,   grandmaster: 0   },
  littlekiller:   { beginner: 36,  intermediate: 27,  expert: 20,  master: 14,  grandmaster: 11  },
  regionsum:      { beginner: 35,  intermediate: 26,  expert: 19,  master: 14,  grandmaster: 11  },
  xv:             { beginner: 35,  intermediate: 26,  expert: 19,  master: 14,  grandmaster: 11  },
  quadruple:      { beginner: 34,  intermediate: 26,  expert: 19,  master: 13,  grandmaster: 10  },
  skyscraper:     { beginner: 34,  intermediate: 24,  expert: 15,  master: 6,   grandmaster: 4   },
  sandwich:       { beginner: 34,  intermediate: 25,  expert: 17,  master: 10,  grandmaster: 7   },
  xsum:           { beginner: 34,  intermediate: 24,  expert: 15,  master: 8,   grandmaster: 5   },
};

/** Apply one of 8 D4 dihedral symmetries to a size x size grid */
function applyD4(grid: readonly number[], size: number, sym: number): number[] {
  const rot = sym & 3;
  const flip = (sym & 4) !== 0;
  const out = new Array<number>(size * size);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let nr = r;
      let nc = flip ? size - 1 - c : c;
      for (let k = 0; k < rot; k++) {
        const tmp = nr;
        nr = nc;
        nc = size - 1 - tmp;
      }
      out[nr * size + nc] = grid[r * size + c];
    }
  }
  return out;
}

/** Relabel digits 1..maxDigit by a random permutation */
function permuteDigits(grid: readonly number[], maxDigit: number, rng: Rng): number[] {
  const map = Array.from({ length: maxDigit }, (_, i) => i + 1);
  rng.shuffle(map);
  return grid.map((v) => (v === 0 ? 0 : map[v - 1]));
}

/** Generate a fresh random completed 4x4, 6x6, or 9x9 board in < 1ms */
function generateBaseLatinBoard(size: 4 | 6 | 9, rng: Rng): number[] {
  const variant: VariantId = size === 4 ? 'mini4' : size === 6 ? 'mini6' : 'classic';
  const ctx = compileContext(variant, size, {});
  const empty = new Array<number>(size * size).fill(0);
  const row0 = Array.from({ length: size }, (_, i) => i + 1);
  rng.shuffle(row0);
  for (let c = 0; c < size; c++) empty[c] = row0[c];
  const res = solveWithContext(ctx, empty, {
    limit: 1,
    maxNodes: 50000,
    rng,
    captureSolution: true,
  });
  if (res.solution) return res.solution;
  const fallback = solveWithContext(ctx, new Array<number>(size * size).fill(0), {
    limit: 1,
    maxNodes: 50000,
    captureSolution: true,
  });
  return fallback.solution!;
}

/**
 * Generate a rich random valid 12x12 (3x4 boxes) Latin solution in < 0.1ms via
 * structural band/stack/row/col/symbol permutations.
 */
function generateMega12Solution(rng: Rng): number[] {
  const base = new Array<number>(144);
  for (let r = 0; r < 12; r++) {
    const shift = Math.floor(r / 3) + (r % 3) * 4;
    for (let c = 0; c < 12; c++) {
      base[r * 12 + c] = ((shift + c) % 12) + 1;
    }
  }
  // Permute 4 bands of 3 rows and rows within each band
  const bands = [0, 1, 2, 3];
  rng.shuffle(bands);
  const rowOrder: number[] = [];
  for (const b of bands) {
    const inner = [0, 1, 2];
    rng.shuffle(inner);
    for (const dr of inner) rowOrder.push(b * 3 + dr);
  }
  // Permute 3 stacks of 4 cols and cols within each stack
  const stacks = [0, 1, 2];
  rng.shuffle(stacks);
  const colOrder: number[] = [];
  for (const s of stacks) {
    const inner = [0, 1, 2, 3];
    rng.shuffle(inner);
    for (const dc of inner) colOrder.push(s * 4 + dc);
  }
  const sym = Array.from({ length: 12 }, (_, i) => i + 1);
  rng.shuffle(sym);

  const out = new Array<number>(144);
  for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 12; c++) {
      out[r * 12 + c] = sym[base[rowOrder[r] * 12 + colOrder[c]] - 1];
    }
  }
  return out;
}

/**
 * Generate a valid 9x9 Disjoint Groups solution in < 0.5ms.
 * Uses randomized MRV solver with an algebraic fallback guaranteed to satisfy all 4 unit families.
 */
function generateDisjointSolution(rng: Rng): number[] {
  const ctx = compileContext('disjoint', 9, {});
  const seed = new Array<number>(81).fill(0);
  const row0 = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  rng.shuffle(row0);
  for (let c = 0; c < 9; c++) seed[c] = row0[c];
  const res = solveWithContext(ctx, seed, {
    limit: 1,
    maxNodes: 25000,
    rng,
    captureSolution: true,
  });
  if (res.solution) return res.solution;

  // Closed-form algebraic fallback: val = (3*dr + dc + br + 3*bc) % 9 + 1
  const out = new Array<number>(81);
  const bandPerm = [0, 1, 2];
  const stackPerm = [0, 1, 2];
  rng.shuffle(bandPerm);
  rng.shuffle(stackPerm);
  for (let r = 0; r < 9; r++) {
    const br = bandPerm[Math.floor(r / 3)];
    const dr = r % 3;
    for (let c = 0; c < 9; c++) {
      const bc = stackPerm[Math.floor(c / 3)];
      const dc = c % 3;
      out[r * 9 + c] = ((3 * dr + dc + br + 3 * bc) % 9) + 1;
    }
  }
  return permuteDigits(applyD4(out, 9, rng.int(0, 8)), 9, rng);
}

/**
 * Generate a complete composite multi-grid solution (Twin 15x15 or Samurai 21x21) in < 3ms!
 * Generates subgrid 0 first, then solves each attached 9x9 subgrid constrained by its shared 3x3 box.
 */
function generateCompositeSolution(size: 15 | 21, subgrids: SubgridSpec[], rng: Rng): number[] {
  const classicCtx = compileContext('classic', 9, {});
  const full = new Array<number>(size * size).fill(0);

  // Subgrid 0 (top-left for twin; center for samurai)
  const firstSol = generateBaseLatinBoard(9, rng);
  const sg0 = subgrids[0];
  for (let dr = 0; dr < 9; dr++) {
    for (let dc = 0; dc < 9; dc++) {
      full[(sg0.r0 + dr) * size + (sg0.c0 + dc)] = firstSol[dr * 9 + dc];
    }
  }

  // Fill every subsequent subgrid constrained by any overlapping cells already placed in `full`
  for (let s = 1; s < subgrids.length; s++) {
    const sg = subgrids[s];
    const subInit = new Array<number>(81).fill(0);
    for (let dr = 0; dr < 9; dr++) {
      for (let dc = 0; dc < 9; dc++) {
        subInit[dr * 9 + dc] = full[(sg.r0 + dr) * size + (sg.c0 + dc)];
      }
    }
    const res = solveWithContext(classicCtx, subInit, {
      limit: 1,
      maxNodes: 40000,
      rng,
      captureSolution: true,
    });
    const subSol = res.solution!;
    for (let dr = 0; dr < 9; dr++) {
      for (let dc = 0; dc < 9; dc++) {
        full[(sg.r0 + dr) * size + (sg.c0 + dc)] = subSol[dr * 9 + dc];
      }
    }
  }

  return full;
}

/**
 * Generate a complete Sohei 21x21 diamond ring solution (4 overlapping 9x9 grids with hollow center) in < 5ms!
 */
function generateSoheiSolution(rng: Rng): number[] {
  const soheiCtx = compileContext('sohei', 21, {});
  for (let attempt = 0; attempt < 8; attempt++) {
    const init = new Array<number>(21 * 21).fill(0);
    // Seed top row of top subgrid (r=0, c=6..14) randomly
    const row0 = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    rng.shuffle(row0);
    for (let dc = 0; dc < 9; dc++) init[6 + dc] = row0[dc];
    const res = solveWithContext(soheiCtx, init, {
      limit: 1,
      maxNodes: 80000,
      rng,
      captureSolution: true,
    });
    if (res.solution) return res.solution;
  }
  const fallback = solveWithContext(soheiCtx, new Array<number>(21 * 21).fill(0), {
    limit: 1,
    maxNodes: 150000,
    captureSolution: true,
  });
  return fallback.solution!;
}

/** Extract non-overlapping German Whispers orthogonal lines (length 3..6, adjacent diff >= 5) */
function extractWhispers(solution: readonly number[], rng: Rng): number[][] {
  const used = new Uint8Array(81);
  const lines: number[][] = [];
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  const starts = Array.from({ length: 81 }, (_, i) => i).filter((i) => solution[i] !== 5);
  rng.shuffle(starts);
  starts.sort((a, b) => {
    const score = (v: number) => (v === 1 || v === 9 ? 0 : v === 2 || v === 8 ? 1 : 2);
    return score(solution[a]) - score(solution[b]);
  });

  for (const start of starts) {
    if (lines.length >= 7) break;
    if (used[start]) continue;
    const targetLen = rng.pick([4, 4, 5, 5, 6]);
    const path = [start];
    const inPath = new Set<number>([start]);

    while (path.length < targetLen) {
      const cur = path[path.length - 1];
      const curVal = solution[cur];
      const r = Math.floor(cur / 9);
      const c = cur % 9;
      const nexts: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (!used[ni] && !inPath.has(ni) && Math.abs(solution[ni] - curVal) >= 5) {
          nexts.push(ni);
        }
      }
      if (nexts.length === 0) break;
      const pick = rng.pick(nexts);
      path.push(pick);
      inPath.add(pick);
    }

    if (path.length >= 3) {
      for (const c of path) used[c] = 1;
      lines.push(path);
    }
  }
  return lines;
}

/** Extract non-overlapping Renban orthogonal lines (length 3..5, distinct contiguous digits) */
function extractRenbans(solution: readonly number[], rng: Rng): number[][] {
  const used = new Uint8Array(81);
  const lines: number[][] = [];
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  const starts = Array.from({ length: 81 }, (_, i) => i);
  rng.shuffle(starts);

  for (const start of starts) {
    if (lines.length >= 8) break;
    if (used[start]) continue;
    const desiredLen = rng.pick([3, 4, 4, 5]);
    const path = [start];
    const seenVals = new Set<number>([solution[start]]);
    const bestHolder: { val: number[] | null } = { val: null };

    const dfs = (cur: number, minV: number, maxV: number): boolean => {
      if (path.length >= 3 && maxV - minV === path.length - 1) {
        bestHolder.val = path.slice();
        if (path.length >= desiredLen) return true;
      }
      if (path.length >= desiredLen) return false;
      const r = Math.floor(cur / 9);
      const c = cur % 9;
      const nbrs: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        const nv = solution[ni];
        if (!used[ni] && !seenVals.has(nv)) {
          const nMin = Math.min(minV, nv);
          const nMax = Math.max(maxV, nv);
          if (nMax - nMin <= desiredLen - 1) nbrs.push(ni);
        }
      }
      rng.shuffle(nbrs);
      for (const ni of nbrs) {
        const nv = solution[ni];
        path.push(ni);
        seenVals.add(nv);
        if (dfs(ni, Math.min(minV, nv), Math.max(maxV, nv))) return true;
        path.pop();
        seenVals.delete(nv);
      }
      return false;
    };

    dfs(start, solution[start], solution[start]);
    if (bestHolder.val) {
      for (const c of bestHolder.val) used[c] = 1;
      lines.push(bestHolder.val);
    }
  }
  return lines;
}

/** Extract non-overlapping orthogonal Palindrome lines (length 3, 5, or 7 grown symmetrically around pivot) */
function extractPalindromes(solution: readonly number[], rng: Rng): number[][] {
  const used = new Uint8Array(81);
  const lines: number[][] = [];
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  const getNbrs = (idx: number): number[] => {
    const r = Math.floor(idx / 9);
    const c = idx % 9;
    const out: number[] = [];
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) out.push(nr * 9 + nc);
    }
    return out;
  };

  const pivots = Array.from({ length: 81 }, (_, i) => i);
  rng.shuffle(pivots);

  for (const mid of pivots) {
    if (lines.length >= 7) break;
    if (used[mid]) continue;
    const nbrs = getNbrs(mid).filter((x) => !used[x]);
    const elbowPairs: Array<[number, number]> = [];
    for (let i = 0; i < nbrs.length; i++) {
      for (let j = i + 1; j < nbrs.length; j++) {
        if (solution[nbrs[i]] === solution[nbrs[j]]) {
          elbowPairs.push([nbrs[i], nbrs[j]]);
        }
      }
    }
    if (elbowPairs.length === 0) continue;

    const [a0, b0] = rng.pick(elbowPairs);
    const leftSide = [a0];
    const rightSide = [b0];
    const inLine = new Set<number>([mid, a0, b0]);

    for (let step = 0; step < 2; step++) {
      const lu = leftSide[leftSide.length - 1];
      const rv = rightSide[rightSide.length - 1];
      const lNbrs = getNbrs(lu).filter((x) => !used[x] && !inLine.has(x));
      const rNbrs = getNbrs(rv).filter((x) => !used[x] && !inLine.has(x));
      const pairs: Array<[number, number]> = [];
      for (const ln of lNbrs) {
        for (const rn of rNbrs) {
          if (ln !== rn && solution[ln] === solution[rn]) {
            pairs.push([ln, rn]);
          }
        }
      }
      if (pairs.length === 0) break;
      const [nl, nr] = rng.pick(pairs);
      leftSide.push(nl);
      rightSide.push(nr);
      inLine.add(nl);
      inLine.add(nr);
    }

    const path = [...leftSide.reverse(), mid, ...rightSide];
    for (const c of path) used[c] = 1;
    lines.push(path);
  }
  return lines;
}

/** Extract balanced XV marks (V = sum 5, X = sum 10) */
function extractXvMarks(solution: readonly number[], rng: Rng): XvMark[] {
  const vs: XvMark[] = [];
  const xs: XvMark[] = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const a = r * 9 + c;
      const va = solution[a];
      const neighbors: number[] = [];
      if (c + 1 < 9) neighbors.push(r * 9 + (c + 1));
      if (r + 1 < 9) neighbors.push((r + 1) * 9 + c);
      for (const b of neighbors) {
        const s = va + solution[b];
        if (s === 5) vs.push({ a, b, kind: 'V' });
        else if (s === 10) xs.push({ a, b, kind: 'X' });
      }
    }
  }
  rng.shuffle(vs);
  rng.shuffle(xs);
  const picked: XvMark[] = [];
  const deg = new Uint8Array(81);
  const take = (arr: XvMark[], maxTake: number): void => {
    let added = 0;
    for (const item of arr) {
      if (added >= maxTake) break;
      if (deg[item.a] >= 2 || deg[item.b] >= 2) continue;
      picked.push(item);
      deg[item.a]++;
      deg[item.b]++;
      added++;
    }
  };
  take(xs, 16);
  take(vs, 14);
  return picked;
}

/** Extract well-spaced Quadruple intersection circles (non-colliding circles with 2..4 required digits) */
function extractQuadruples(solution: readonly number[], rng: Rng): QuadrupleClue[] {
  const coords: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) coords.push({ r, c });
  }
  rng.shuffle(coords);

  const picked: QuadrupleClue[] = [];
  for (const pt of coords) {
    if (picked.length >= 13) break;
    // Keep visual separation so circles never overlap on adjacent intersections
    if (picked.some((p) => Math.abs(p.r - pt.r) <= 1 && Math.abs(p.c - pt.c) <= 1)) continue;
    const quadVals = [
      solution[pt.r * 9 + pt.c],
      solution[pt.r * 9 + (pt.c + 1)],
      solution[(pt.r + 1) * 9 + pt.c],
      solution[(pt.r + 1) * 9 + (pt.c + 1)],
    ];
    rng.shuffle(quadVals);
    const keep = rng.pick([2, 3, 3, 4]);
    const digits = quadVals.slice(0, keep).sort((a, b) => a - b);
    picked.push({ r: pt.r, c: pt.c, digits });
  }
  return picked;
}

/** Extract non-duplicate Little Killer outer diagonal sum clues across all 4 edges */
function extractLittleKillers(solution: readonly number[], rng: Rng): LittleKillerClue[] {
  const candidates: LittleKillerClue[] = [];

  const trace = (
    edge: 'top' | 'bottom' | 'left' | 'right',
    index: number,
    sr: number,
    sc: number,
    dr: 1 | -1,
    dc: 1 | -1
  ): void => {
    const cells: number[] = [];
    let r = sr;
    let c = sc;
    while (r >= 0 && r < 9 && c >= 0 && c < 9) {
      cells.push(r * 9 + c);
      r += dr;
      c += dc;
    }
    if (cells.length >= 2 && cells.length <= 8) {
      const sum = cells.reduce((acc, idx) => acc + solution[idx], 0);
      candidates.push({ edge, index, dr, dc, sum, cells });
    }
  };

  for (let i = 0; i < 9; i++) {
    trace('top', i, 0, i, 1, 1);
    trace('top', i, 0, i, 1, -1);
    trace('bottom', i, 8, i, -1, 1);
    trace('bottom', i, 8, i, -1, -1);
    trace('left', i, i, 0, 1, 1);
    trace('left', i, i, 0, -1, 1);
    trace('right', i, i, 8, 1, -1);
    trace('right', i, i, 8, -1, -1);
  }

  rng.shuffle(candidates);
  // Prefer shorter/medium diagonals (2..6) for crisp human deduction
  candidates.sort((a, b) => Math.abs(a.cells.length - 4) - Math.abs(b.cells.length - 4) + (rng.next() - 0.5) * 2);

  const usedSlots = new Set<string>();
  const usedDiagSets = new Set<string>();
  const picked: LittleKillerClue[] = [];

  for (const cand of candidates) {
    if (picked.length >= 13) break;
    const slotKey = `${cand.edge}:${cand.index}`;
    const setKey = cand.cells.slice().sort((a, b) => a - b).join(',');
    if (usedSlots.has(slotKey) || usedDiagSets.has(setKey)) continue;
    usedSlots.add(slotKey);
    usedDiagSets.add(setKey);
    picked.push(cand);
  }

  return picked;
}

/** Partition a completed 9x9 board into connected 2..4 cell killer cages with unique digits per cage */
function extractKillerCages(solution: readonly number[], rng: Rng): KillerCage[] {
  const assigned = new Int8Array(81).fill(-1);
  const cages: KillerCage[] = [];
  const order = Array.from({ length: 81 }, (_, i) => i);
  rng.shuffle(order);

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (const start of order) {
    if (assigned[start] !== -1) continue;
    const cageId = cages.length;
    const desiredSize = rng.pick([2, 2, 3, 3, 3, 4]);
    const cells = [start];
    const usedDigits = new Set<number>([solution[start]]);
    assigned[start] = cageId;

    while (cells.length < desiredSize) {
      const frontier: number[] = [];
      for (const cur of cells) {
        const r = Math.floor(cur / 9);
        const c = cur % 9;
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
          const ni = nr * 9 + nc;
          if (assigned[ni] === -1 && !usedDigits.has(solution[ni]) && !frontier.includes(ni)) {
            frontier.push(ni);
          }
        }
      }
      if (frontier.length === 0) break;
      const pick = rng.pick(frontier);
      cells.push(pick);
      usedDigits.add(solution[pick]);
      assigned[pick] = cageId;
    }

    cells.sort((a, b) => a - b);
    const sum = cells.reduce((acc, idx) => acc + solution[idx], 0);
    cages.push({ id: cageId, cells, sum });
  }

  for (let i = cages.length - 1; i >= 0; i--) {
    const cage = cages[i];
    if (cage.cells.length !== 1) continue;
    const cell = cage.cells[0];
    const val = solution[cell];
    const r = Math.floor(cell / 9);
    const c = cell % 9;
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
      const ni = nr * 9 + nc;
      const otherId = assigned[ni];
      if (otherId === i || otherId < 0) continue;
      const target = cages[otherId];
      if (target.cells.length <= 3 && !target.cells.some((x) => solution[x] === val)) {
        target.cells.push(cell);
        target.cells.sort((a, b) => a - b);
        target.sum += val;
        assigned[cell] = otherId;
        cages[i] = { id: -1, cells: [], sum: 0 };
        break;
      }
    }
  }

  const finalCages: KillerCage[] = [];
  for (const c of cages) {
    if (c.cells.length > 0) {
      finalCages.push({ id: finalCages.length, cells: c.cells, sum: c.sum });
    }
  }
  return finalCages;
}

/** Extract Odd-Even parity markers (approx 46% of cells) */
function extractOddEven(solution: readonly number[], rng: Rng): number[] {
  const marks = new Array<number>(81).fill(0);
  const indices = Array.from({ length: 81 }, (_, i) => i);
  rng.shuffle(indices);
  const count = 36 + rng.int(0, 8);
  for (let i = 0; i < count; i++) {
    const cell = indices[i];
    marks[cell] = solution[cell] % 2 === 1 ? 1 : 2;
  }
  return marks;
}

/** Extract balanced White (diff=1) & Black (2x ratio) Kropki dots */
function extractKropkiDots(solution: readonly number[], rng: Rng): KropkiDot[] {
  const whites: KropkiDot[] = [];
  const blacks: KropkiDot[] = [];

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const a = r * 9 + c;
      const va = solution[a];
      const neighbors: number[] = [];
      if (c + 1 < 9) neighbors.push(r * 9 + (c + 1));
      if (r + 1 < 9) neighbors.push((r + 1) * 9 + c);

      for (const b of neighbors) {
        const vb = solution[b];
        const isBlack = va === vb * 2 || vb === va * 2;
        const isWhite = Math.abs(va - vb) === 1;
        if (isBlack && isWhite) {
          if (rng.next() < 0.65) blacks.push({ a, b, kind: 'black' });
          else whites.push({ a, b, kind: 'white' });
        } else if (isBlack) {
          blacks.push({ a, b, kind: 'black' });
        } else if (isWhite) {
          whites.push({ a, b, kind: 'white' });
        }
      }
    }
  }

  rng.shuffle(blacks);
  rng.shuffle(whites);
  return [...blacks.slice(0, Math.min(blacks.length, 14)), ...whites.slice(0, Math.min(whites.length, 18))];
}

/** Extract non-overlapping strictly-increasing thermometers (length 3..5) */
function extractThermos(solution: readonly number[], rng: Rng): number[][] {
  const used = new Uint8Array(81);
  const thermos: number[][] = [];
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  const starts = Array.from({ length: 81 }, (_, i) => i).filter((i) => solution[i] <= 5);
  rng.shuffle(starts);
  starts.sort((a, b) => solution[a] - solution[b] + (rng.next() - 0.5) * 2);

  for (const start of starts) {
    if (thermos.length >= 9) break;
    if (used[start]) continue;

    const targetLen = rng.pick([3, 4, 4, 5]);
    const path = [start];
    const inPath = new Set<number>([start]);

    while (path.length < targetLen) {
      const cur = path[path.length - 1];
      const curVal = solution[cur];
      const r = Math.floor(cur / 9);
      const c = cur % 9;
      const nexts: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (!used[ni] && !inPath.has(ni) && solution[ni] > curVal) {
          nexts.push(ni);
        }
      }
      if (nexts.length === 0) break;
      nexts.sort((a, b) => solution[a] - solution[b]);
      const pick = nexts.length > 1 && rng.next() < 0.35 ? nexts[1] : nexts[0];
      path.push(pick);
      inPath.add(pick);
    }

    if (path.length >= 3) {
      for (const cell of path) used[cell] = 1;
      thermos.push(path);
    }
  }

  return thermos;
}

/** Extract non-overlapping arrows where bulb === sum(stem) and stem length is 2..4 */
function extractArrows(solution: readonly number[], rng: Rng): ArrowSpec[] {
  const used = new Uint8Array(81);
  const arrows: ArrowSpec[] = [];
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  const bulbs = Array.from({ length: 81 }, (_, i) => i).filter((i) => solution[i] >= 4);
  rng.shuffle(bulbs);
  bulbs.sort((a, b) => solution[b] - solution[a] + (rng.next() - 0.5) * 3);

  for (const bulb of bulbs) {
    if (arrows.length >= 8) break;
    if (used[bulb]) continue;
    const target = solution[bulb];

    const visited = new Set<number>([bulb]);
    const stem: number[] = [];

    const dfs = (cur: number, sumSoFar: number): number[] | null => {
      const r = Math.floor(cur / 9);
      const c = cur % 9;
      const nbrs: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (!used[ni] && !visited.has(ni)) nbrs.push(ni);
      }
      rng.shuffle(nbrs);

      for (const ni of nbrs) {
        const nextSum = sumSoFar + solution[ni];
        if (nextSum > target) continue;
        visited.add(ni);
        stem.push(ni);
        if (nextSum === target && stem.length >= 2) {
          return stem.slice();
        }
        if (nextSum < target && stem.length < 4) {
          const hit = dfs(ni, nextSum);
          if (hit) return hit;
        }
        stem.pop();
        visited.delete(ni);
      }
      return null;
    };

    const foundStem = dfs(bulb, 0);
    if (foundStem) {
      used[bulb] = 1;
      for (const sc of foundStem) used[sc] = 1;
      arrows.push({ bulb, stem: foundStem });
    }
  }

  return arrows;
}

/** Extract well-distributed > / < inequality signs */
function extractGreaterSigns(solution: readonly number[], rng: Rng): GreaterSign[] {
  const allEdges: GreaterSign[] = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const a = r * 9 + c;
      if (c + 1 < 9) {
        const b = r * 9 + (c + 1);
        allEdges.push({ a, b, rel: solution[a] > solution[b] ? 'gt' : 'lt' });
      }
      if (r + 1 < 9) {
        const b = (r + 1) * 9 + c;
        allEdges.push({ a, b, rel: solution[a] > solution[b] ? 'gt' : 'lt' });
      }
    }
  }
  rng.shuffle(allEdges);
  const degree = new Uint8Array(81);
  const picked: GreaterSign[] = [];
  for (const edge of allEdges) {
    if (picked.length >= 38) break;
    if (degree[edge.a] >= 2 || degree[edge.b] >= 2) continue;
    picked.push(edge);
    degree[edge.a]++;
    degree[edge.b]++;
  }
  return picked;
}

/** Extract outside Skyscraper visibility clues from a completed 9x9 board */
function extractSkyscraperClues(
  solution: readonly number[],
  difficulty: Difficulty,
  rng: Rng
): SkyscraperClues {
  const top = new Array<number>(9).fill(0);
  const bottom = new Array<number>(9).fill(0);
  const left = new Array<number>(9).fill(0);
  const right = new Array<number>(9).fill(0);
  const buf = new Array<number>(9);

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) buf[c] = solution[r * 9 + c];
    left[r] = countVisibleSkyscrapers(buf);
    for (let c = 0; c < 9; c++) buf[c] = solution[r * 9 + (8 - c)];
    right[r] = countVisibleSkyscrapers(buf);
  }
  for (let c = 0; c < 9; c++) {
    for (let r = 0; r < 9; r++) buf[r] = solution[r * 9 + c];
    top[c] = countVisibleSkyscrapers(buf);
    for (let r = 0; r < 9; r++) buf[r] = solution[(8 - r) * 9 + c];
    bottom[c] = countVisibleSkyscrapers(buf);
  }

  const hideCount =
    difficulty === 'grandmaster'
      ? 2
      : difficulty === 'master'
        ? 4
        : difficulty === 'expert'
          ? 6
          : difficulty === 'intermediate'
            ? 8
            : 10;
  const slots: Array<{ arr: number[]; idx: number; val: number }> = [];
  for (let i = 0; i < 9; i++) {
    slots.push({ arr: top, idx: i, val: top[i] });
    slots.push({ arr: bottom, idx: i, val: bottom[i] });
    slots.push({ arr: left, idx: i, val: left[i] });
    slots.push({ arr: right, idx: i, val: right[i] });
  }
  rng.shuffle(slots);
  slots.sort((a, b) => {
    const score = (v: number) => (v === 2 || v === 3 ? 0 : 1);
    return score(a.val) - score(b.val);
  });
  for (let i = 0; i < hideCount && i < slots.length; i++) {
    slots[i].arr[slots[i].idx] = 0;
  }

  return { top, bottom, left, right };
}

/** Extract Sandwich top & left between-1-and-9 sums (-1 = hidden, 0..35 = exact clue) */
function extractSandwichClues(
  solution: readonly number[],
  difficulty: Difficulty,
  rng: Rng
): SandwichClues {
  const top = new Array<number>(9).fill(-1);
  const left = new Array<number>(9).fill(-1);
  const buf = new Array<number>(9);

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) buf[c] = solution[r * 9 + c];
    left[r] = computeSandwichSum(buf);
  }
  for (let c = 0; c < 9; c++) {
    for (let r = 0; r < 9; r++) buf[r] = solution[r * 9 + c];
    top[c] = computeSandwichSum(buf);
  }

  const hideCount =
    difficulty === 'grandmaster' || difficulty === 'master' ? 0 : difficulty === 'expert' ? 2 : 3;
  if (hideCount > 0) {
    const slots: Array<{ arr: number[]; idx: number }> = [];
    for (let i = 0; i < 9; i++) {
      slots.push({ arr: top, idx: i });
      slots.push({ arr: left, idx: i });
    }
    rng.shuffle(slots);
    for (let i = 0; i < hideCount; i++) {
      slots[i].arr[slots[i].idx] = -1;
    }
  }

  return { top, left };
}

/** Extract non-overlapping Dutch Whisper lines (adjacent |a - b| >= 4) */
function extractDutchWhispers(solution: readonly number[], rng: Rng): number[][] {
  const used = new Uint8Array(81);
  const lines: number[][] = [];
  const starts = Array.from({ length: 81 }, (_, i) => i);
  rng.shuffle(starts);
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  for (const s of starts) {
    if (lines.length >= 7) break;
    if (used[s]) continue;
    const path = [s];
    const inPath = new Set<number>([s]);
    const targetLen = rng.int(4, 7);
    while (path.length < targetLen) {
      const cur = path[path.length - 1];
      const r = Math.floor(cur / 9);
      const c = cur % 9;
      const cands: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (!used[ni] && !inPath.has(ni) && Math.abs(solution[cur] - solution[ni]) >= 4) {
          cands.push(ni);
        }
      }
      if (cands.length === 0) break;
      const pick = rng.pick(cands);
      path.push(pick);
      inPath.add(pick);
    }
    if (path.length >= 3) {
      for (const cell of path) used[cell] = 1;
      lines.push(path);
    }
  }
  return lines;
}

/** Extract non-overlapping Nabner lines (pairwise |a - b| >= 2 across entire line) */
function extractNabners(solution: readonly number[], rng: Rng): number[][] {
  const used = new Uint8Array(81);
  const lines: number[][] = [];
  const starts = Array.from({ length: 81 }, (_, i) => i);
  rng.shuffle(starts);
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  for (const s of starts) {
    if (lines.length >= 7) break;
    if (used[s]) continue;
    const path = [s];
    const inPath = new Set<number>([s]);
    const targetLen = rng.int(3, 6);
    while (path.length < targetLen) {
      const cur = path[path.length - 1];
      const r = Math.floor(cur / 9);
      const c = cur % 9;
      const cands: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (used[ni] || inPath.has(ni)) continue;
        const nv = solution[ni];
        if (path.every((p) => Math.abs(solution[p] - nv) >= 2)) {
          cands.push(ni);
        }
      }
      if (cands.length === 0) break;
      const pick = rng.pick(cands);
      path.push(pick);
      inPath.add(pick);
    }
    if (path.length >= 3) {
      for (const cell of path) used[cell] = 1;
      lines.push(path);
    }
  }
  return lines;
}

/** Extract non-overlapping Region Sum Lines crossing 2-3 boxes with equal per-box sums */
function extractRegionSumLines(solution: readonly number[], rng: Rng): number[][] {
  const used = new Uint8Array(81);
  const lines: number[][] = [];
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const boxOf = (idx: number): number => Math.floor(Math.floor(idx / 9) / 3) * 3 + Math.floor((idx % 9) / 3);

  const findSegmentInBox = (
    entry: number,
    targetSum: number,
    localUsed: Set<number>
  ): number[] | null => {
    const b = boxOf(entry);
    const v0 = solution[entry];
    if (v0 === targetSum) return [entry];
    if (v0 > targetSum) return null;
    const path = [entry];
    const visited = new Set<number>([entry]);
    const dfs = (cur: number, sum: number): number[] | null => {
      if (path.length >= 3) return null;
      const r = Math.floor(cur / 9);
      const c = cur % 9;
      const nbrs: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (boxOf(ni) === b && !used[ni] && !localUsed.has(ni) && !visited.has(ni)) {
          nbrs.push(ni);
        }
      }
      rng.shuffle(nbrs);
      for (const ni of nbrs) {
        const ns = sum + solution[ni];
        if (ns > targetSum) continue;
        path.push(ni);
        visited.add(ni);
        if (ns === targetSum) return path.slice();
        const hit = dfs(ni, ns);
        if (hit) return hit;
        path.pop();
        visited.delete(ni);
      }
      return null;
    };
    return dfs(entry, v0);
  };

  // Try starting from box-border cells
  const borderCells: number[] = [];
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9);
    const c = i % 9;
    if (r % 3 === 0 || r % 3 === 2 || c % 3 === 0 || c % 3 === 2) borderCells.push(i);
  }
  rng.shuffle(borderCells);

  for (const start of borderCells) {
    if (lines.length >= 6) break;
    if (used[start]) continue;
    const b1 = boxOf(start);

    // Build candidate segment 1 inside b1 of length 1..3 ending at a border cell touching another box
    const seg1s: number[][] = [[start]];
    const sr = Math.floor(start / 9);
    const sc = start % 9;
    for (const [dr, dc] of dirs) {
      const nr = sr + dr;
      const nc = sc + dc;
      if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
      const n1 = nr * 9 + nc;
      if (boxOf(n1) === b1 && !used[n1]) {
        seg1s.push([start, n1]);
      }
    }
    rng.shuffle(seg1s);

    let built: number[] | null = null;
    for (const seg1 of seg1s) {
      const targetSum = seg1.reduce((acc, idx) => acc + solution[idx], 0);
      if (targetSum < 5 || targetSum > 16) continue;
      const tail = seg1[seg1.length - 1];
      const tr = Math.floor(tail / 9);
      const tc = tail % 9;
      const localUsed = new Set<number>(seg1);
      const entries2: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = tr + dr;
        const nc = tc + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (boxOf(ni) !== b1 && !used[ni]) entries2.push(ni);
      }
      rng.shuffle(entries2);
      for (const e2 of entries2) {
        const seg2 = findSegmentInBox(e2, targetSum, localUsed);
        if (!seg2) continue;
        const b2 = boxOf(e2);
        const full = [...seg1, ...seg2];
        // Optionally extend into a 3rd distinct box!
        const tail2 = seg2[seg2.length - 1];
        const t2r = Math.floor(tail2 / 9);
        const t2c = tail2 % 9;
        const localUsed2 = new Set<number>(full);
        for (const [dr, dc] of dirs) {
          const nr = t2r + dr;
          const nc = t2c + dc;
          if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
          const e3 = nr * 9 + nc;
          const b3 = boxOf(e3);
          if (b3 !== b1 && b3 !== b2 && !used[e3]) {
            const seg3 = findSegmentInBox(e3, targetSum, localUsed2);
            if (seg3) {
              full.push(...seg3);
              break;
            }
          }
        }
        if (full.length >= 3) {
          built = full;
          break;
        }
      }
      if (built) break;
    }

    if (built) {
      for (const c of built) used[c] = 1;
      lines.push(built);
    }
  }
  return lines;
}

/** Extract non-overlapping Between Lines (interior strictly between endpoints) */
function extractBetweenLines(solution: readonly number[], rng: Rng): number[][] {
  const used = new Uint8Array(81);
  const lines: number[][] = [];
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const starts = Array.from({ length: 81 }, (_, i) => i).filter(
    (i) => solution[i] <= 3 || solution[i] >= 7
  );
  rng.shuffle(starts);

  for (const s of starts) {
    if (lines.length >= 6) break;
    if (used[s]) continue;
    const vs = solution[s];
    const goingUp = vs <= 3;

    const path = [s];
    const inPath = new Set<number>([s]);
    const targetMids = rng.int(1, 4); // 1..3 interior cells -> total length 3..5

    let minM = 99;
    let maxM = 0;
    let finished = false;
    while (path.length - 1 < targetMids) {
      const cur = path[path.length - 1];
      const r = Math.floor(cur / 9);
      const c = cur % 9;
      const mids: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (used[ni] || inPath.has(ni)) continue;
        const nv = solution[ni];
        if (goingUp ? nv > vs && nv <= 8 : nv < vs && nv >= 2) {
          mids.push(ni);
        }
      }
      if (mids.length === 0) break;
      const pick = rng.pick(mids);
      path.push(pick);
      inPath.add(pick);
      if (solution[pick] < minM) minM = solution[pick];
      if (solution[pick] > maxM) maxM = solution[pick];

      // Check if an immediate valid endpoint exists from current tail
      if (path.length >= 2) {
        const er = Math.floor(pick / 9);
        const ec = pick % 9;
        const ends: number[] = [];
        for (const [dr, dc] of dirs) {
          const nr = er + dr;
          const nc = ec + dc;
          if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
          const ni = nr * 9 + nc;
          if (used[ni] || inPath.has(ni)) continue;
          const nv = solution[ni];
          if (goingUp ? nv > maxM : nv < minM) ends.push(ni);
        }
        if (ends.length > 0 && path.length - 1 >= targetMids) {
          path.push(rng.pick(ends));
          finished = true;
          break;
        }
      }
    }

    if (!finished && path.length >= 2) {
      const tail = path[path.length - 1];
      const tr = Math.floor(tail / 9);
      const tc = tail % 9;
      const ends: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = tr + dr;
        const nc = tc + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (used[ni] || inPath.has(ni)) continue;
        const nv = solution[ni];
        if (goingUp ? nv > maxM : nv < minM) ends.push(ni);
      }
      if (ends.length > 0) {
        path.push(rng.pick(ends));
        finished = true;
      }
    }

    if (finished && path.length >= 3) {
      for (const cell of path) used[cell] = 1;
      lines.push(path);
    }
  }
  return lines;
}

/** Extract non-overlapping Lockout Lines (endpoints diff >= 4, interiors strictly outside [lo, hi]) */
function extractLockoutLines(solution: readonly number[], rng: Rng): number[][] {
  const used = new Uint8Array(81);
  const lines: number[][] = [];
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  // Good lockout intervals leaving 3..4 outside digits
  const pairs: Array<[number, number]> = [
    [2, 6], [2, 7], [2, 8],
    [3, 7], [3, 8],
    [4, 8],
    [1, 5], [1, 6], [1, 7],
    [3, 9], [4, 9], [5, 9],
  ];
  const starts = Array.from({ length: 81 }, (_, i) => i);
  rng.shuffle(starts);

  for (const s of starts) {
    if (lines.length >= 6) break;
    if (used[s]) continue;
    const vs = solution[s];
    const matchingPairs = pairs.filter(([a, b]) => a === vs || b === vs);
    if (matchingPairs.length === 0) continue;
    rng.shuffle(matchingPairs);

    let found: number[] | null = null;
    for (const [lo, hi] of matchingPairs) {
      const targetEnd = vs === lo ? hi : lo;
      const targetMids = rng.int(1, 4);
      const path = [s];
      const visited = new Set<number>([s]);

      const dfs = (cur: number): number[] | null => {
        const r = Math.floor(cur / 9);
        const c = cur % 9;
        const nbrs: number[] = [];
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
          const ni = nr * 9 + nc;
          if (!used[ni] && !visited.has(ni)) nbrs.push(ni);
        }
        rng.shuffle(nbrs);

        if (path.length >= 2) {
          for (const ni of nbrs) {
            if (solution[ni] === targetEnd) {
              return [...path, ni];
            }
          }
        }
        if (path.length - 1 >= targetMids) return null;
        for (const ni of nbrs) {
          const nv = solution[ni];
          if (nv < lo || nv > hi) {
            path.push(ni);
            visited.add(ni);
            const hit = dfs(ni);
            if (hit) return hit;
            path.pop();
            visited.delete(ni);
          }
        }
        return null;
      };

      const hit = dfs(s);
      if (hit && hit.length >= 3) {
        found = hit;
        break;
      }
    }

    if (found) {
      for (const cell of found) used[cell] = 1;
      lines.push(found);
    }
  }
  return lines;
}

/** Extract non-overlapping Entropic ({1-3},{4-6},{7-9}) or Modular (mod 3) lines */
function extractTriadLines(
  solution: readonly number[],
  bucketFn: (d: number) => number,
  rng: Rng
): number[][] {
  const used = new Uint8Array(81);
  const lines: number[][] = [];
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const starts = Array.from({ length: 81 }, (_, i) => i);
  rng.shuffle(starts);

  for (const s of starts) {
    if (lines.length >= 6) break;
    if (used[s]) continue;
    const path = [s];
    const inPath = new Set<number>([s]);
    const targetLen = rng.int(4, 7);
    while (path.length < targetLen) {
      const cur = path[path.length - 1];
      const r = Math.floor(cur / 9);
      const c = cur % 9;
      const bPrev1 = bucketFn(solution[cur]);
      const bPrev2 = path.length >= 2 ? bucketFn(solution[path[path.length - 2]]) : -1;
      const cands: number[] = [];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (used[ni] || inPath.has(ni)) continue;
        const bn = bucketFn(solution[ni]);
        if (bn !== bPrev1 && bn !== bPrev2) cands.push(ni);
      }
      if (cands.length === 0) break;
      const pick = rng.pick(cands);
      path.push(pick);
      inPath.add(pick);
    }
    if (path.length >= 4) {
      for (const cell of path) used[cell] = 1;
      lines.push(path);
    }
  }
  return lines;
}

/** Extract X-Sums 4-edge clues (sum of first X cells from each edge) */
function extractXSumClues(
  solution: readonly number[],
  difficulty: Difficulty,
  rng: Rng
): SkyscraperClues {
  const top = new Array<number>(9).fill(0);
  const bottom = new Array<number>(9).fill(0);
  const left = new Array<number>(9).fill(0);
  const right = new Array<number>(9).fill(0);
  const buf = new Array<number>(9);

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) buf[c] = solution[r * 9 + c];
    left[r] = computeXSum(buf);
    for (let c = 0; c < 9; c++) buf[c] = solution[r * 9 + (8 - c)];
    right[r] = computeXSum(buf);
  }
  for (let c = 0; c < 9; c++) {
    for (let r = 0; r < 9; r++) buf[r] = solution[r * 9 + c];
    top[c] = computeXSum(buf);
    for (let r = 0; r < 9; r++) buf[r] = solution[(8 - r) * 9 + c];
    bottom[c] = computeXSum(buf);
  }

  const hideCount =
    difficulty === 'grandmaster' || difficulty === 'master' ? 0 : difficulty === 'expert' ? 2 : 6;
  const slots: Array<{ arr: number[]; idx: number }> = [];
  for (let i = 0; i < 9; i++) {
    slots.push({ arr: top, idx: i });
    slots.push({ arr: bottom, idx: i });
    slots.push({ arr: left, idx: i });
    slots.push({ arr: right, idx: i });
  }
  rng.shuffle(slots);
  for (let i = 0; i < hideCount; i++) slots[i].arr[slots[i].idx] = 0;
  return { top, bottom, left, right };
}

/** Extract mathematically valid Fortress mask (every fortress cell strictly > orthogonal plain neighbors) */
function extractFortressMask(solution: readonly number[], rng: Rng): number[] {
  const mask = new Array<number>(81).fill(0);
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const targetCount = rng.int(22, 29);
  let count = 0;

  // Induction by descending digit value guarantees adding u never invalidates already-marked fortress cells
  for (let val = 9; val >= 5 && count < targetCount; val--) {
    const cells: number[] = [];
    for (let i = 0; i < 81; i++) {
      if (solution[i] === val) cells.push(i);
    }
    rng.shuffle(cells);
    for (const idx of cells) {
      if (count >= targetCount) break;
      const r = Math.floor(idx / 9);
      const c = idx % 9;
      let valid = true;
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const ni = nr * 9 + nc;
        if (mask[ni] === 0 && solution[idx] <= solution[ni]) {
          valid = false;
          break;
        }
      }
      if (valid) {
        mask[idx] = 1;
        count++;
      }
    }
  }
  return mask;
}

function carveClues(
  ctx: CompiledContext,
  solution: readonly number[],
  targetGivens: number,
  rng: Rng,
  timeBudgetMs: number = 85,
  preferHard: boolean = false
): number[] {
  const puzzle = solution.slice();
  const order = ctx.activeIndices.slice();
  if (ctx.variant === 'fog') {
    // Cluster initial givens around 2 random lantern centers so ~45%-75% of the grid starts in atmospheric fog!
    const lanterns: Array<[number, number]> = [
      [rng.int(1, 4), rng.int(1, 4)],
      [rng.int(5, 8), rng.int(5, 8)],
    ];
    if (rng.next() < 0.5) {
      lanterns[0][1] = 8 - lanterns[0][1];
      lanterns[1][1] = 8 - lanterns[1][1];
    }
    const distScore = new Float64Array(81);
    for (let i = 0; i < 81; i++) {
      const r = Math.floor(i / 9);
      const c = i % 9;
      const d0 = Math.hypot(r - lanterns[0][0], c - lanterns[0][1]);
      const d1 = Math.hypot(r - lanterns[1][0], c - lanterns[1][1]);
      distScore[i] = Math.min(d0, d1) + rng.next() * 1.4;
    }
    // Carve farthest cells first so remaining givens stay organically clustered
    order.sort((a, b) => distScore[b] - distScore[a]);
  } else {
    rng.shuffle(order);
  }

  let remaining = order.length;
  const startTime = performance.now();
  const nodeLimit =
    ctx.variant === 'sandwich' || ctx.variant === 'xsum'
      ? 2400
      : ctx.variant === 'skyscraper'
        ? 3000
        : ctx.isComposite || ctx.variant === 'mega12'
          ? 4500
          : preferHard
            ? 8000
            : 6000;

  // For large boards (Samurai / Twin / Mega12), try small 2-cell pairs early for blazing speed!
  const allowBatch = ctx.activeIndices.length >= 140;
  let i = 0;

  while (i < order.length) {
    if (remaining <= targetGivens) break;
    if (i > 0 && performance.now() - startTime > timeBudgetMs) {
      break;
    }

    if (allowBatch && remaining - targetGivens >= 6 && i + 1 < order.length) {
      const a = order[i];
      const b = order[i + 1];
      const sa = puzzle[a];
      const sb = puzzle[b];
      puzzle[a] = 0;
      puzzle[b] = 0;
      const res = solveWithContext(ctx, puzzle, { limit: 2, maxNodes: nodeLimit });
      if (!res.aborted && res.count === 1) {
        remaining -= 2;
        i += 2;
        continue;
      }
      // Fallback: restore b, test a alone
      puzzle[b] = sb;
      const resA = solveWithContext(ctx, puzzle, { limit: 2, maxNodes: nodeLimit });
      if (!resA.aborted && resA.count === 1) {
        remaining--;
      } else {
        puzzle[a] = sa;
      }
      i += 1;
      continue;
    }

    const idx = order[i++];
    const saved = puzzle[idx];
    puzzle[idx] = 0;

    const res = solveWithContext(ctx, puzzle, {
      limit: 2,
      maxNodes: nodeLimit,
    });

    if (!res.aborted && res.count === 1) {
      remaining--;
    } else {
      puzzle[idx] = saved;
    }
  }

  // Grandmaster hardness pass (9x9 non-composite): prioritize removing clues that leave trivial naked singles
  // while strictly preserving unique solution (count === 1) within the time budget.
  if (
    preferHard &&
    !ctx.isComposite &&
    ctx.size === 9 &&
    ctx.variant !== 'fog' &&
    remaining > targetGivens &&
    performance.now() - startTime < timeBudgetMs * 0.92
  ) {
    const candidates: Array<{ idx: number; peerFilled: number }> = [];
    for (const idx of ctx.activeIndices) {
      if (puzzle[idx] === 0) continue;
      const peers = ctx.peers[idx];
      let filled = 0;
      for (let p = 0; p < peers.length; p++) {
        if (puzzle[peers[p]] !== 0) filled++;
      }
      candidates.push({ idx, peerFilled: filled });
    }
    // High peerFilled means removing this clue eliminates easy naked-single footholds first
    candidates.sort((a, b) => b.peerFilled - a.peerFilled);

    for (const cand of candidates) {
      if (remaining <= targetGivens) break;
      if (performance.now() - startTime > timeBudgetMs) break;
      const saved = puzzle[cand.idx];
      puzzle[cand.idx] = 0;
      const res = solveWithContext(ctx, puzzle, { limit: 2, maxNodes: nodeLimit });
      if (!res.aborted && res.count === 1) {
        remaining--;
      } else {
        puzzle[cand.idx] = saved;
      }
    }
  }

  return puzzle;
}

export interface DeterministicPuzzleBase {
  size: GridSize;
  maxDigit: MaxDigit;
  boxRows: 2 | 3;
  boxCols: 2 | 3 | 4;
  activeCells?: boolean[];
  subgrids?: SubgridSpec[];
  solution: number[];
  constraints: PuzzleConstraints;
}

export function getVariantGridSpec(variant: VariantId): {
  size: GridSize;
  maxDigit: MaxDigit;
  boxRows: 2 | 3;
  boxCols: 2 | 3 | 4;
  activeCells?: boolean[];
  subgrids?: SubgridSpec[];
} {
  const meta = VARIANT_MAP[variant];
  const subgrids = getSubgridsForVariant(variant);
  const activeCells = buildActiveMask(meta.size, subgrids);
  return {
    size: meta.size,
    maxDigit: meta.maxDigit,
    boxRows: meta.boxRows,
    boxCols: meta.boxCols,
    activeCells,
    subgrids,
  };
}

function buildBaseWithRng(
  variant: VariantId,
  difficulty: Difficulty,
  rng: Rng
): DeterministicPuzzleBase {
  const spec = getVariantGridSpec(variant);
  const { size, subgrids } = spec;

  let solution: number[];
  const constraints: PuzzleConstraints = {};

  if (variant === 'jigsaw') {
    const seed = rng.pick(JIGSAW_SEEDS);
    const sym = rng.int(0, 8);
    constraints.jigsawRegions = applyD4(seed.regions, 9, sym);
    solution = permuteDigits(applyD4(seed.solution, 9, sym), 9, rng);
  } else if (variant === 'diagonal') {
    const base = rng.pick(DIAGONAL_SEEDS);
    const sym = rng.int(0, 8);
    solution = permuteDigits(applyD4(base, 9, sym), 9, rng);
  } else if (variant === 'windoku') {
    const base = rng.pick(WINDOKU_SEEDS);
    const sym = rng.int(0, 8);
    solution = permuteDigits(applyD4(base, 9, sym), 9, rng);
  } else if (variant === 'antiknight') {
    const base = rng.pick(ANTIKNIGHT_SEEDS);
    const sym = rng.int(0, 8);
    solution = permuteDigits(applyD4(base, 9, sym), 9, rng);
  } else if (variant === 'antiking') {
    const base = rng.pick(ANTIKING_SEEDS);
    const sym = rng.int(0, 8);
    solution = permuteDigits(applyD4(base, 9, sym), 9, rng);
  } else if (variant === 'nonconsecutive') {
    const base = rng.pick(NONCONSECUTIVE_SEEDS);
    const sym = rng.int(0, 8);
    const transformed = applyD4(base, 9, sym);
    // Non-Consecutive is preserved under digit reversal (d -> 10 - d)
    solution = rng.next() < 0.5 ? transformed.map((v) => 10 - v) : transformed;
  } else if (variant === 'disjoint') {
    solution = generateDisjointSolution(rng);
  } else if (variant === 'mega12') {
    solution = generateMega12Solution(rng);
  } else if ((variant === 'twin' || variant === 'flower') && subgrids) {
    solution = generateCompositeSolution(15, subgrids, rng);
  } else if ((variant === 'samurai' || variant === 'staircase') && subgrids) {
    solution = generateCompositeSolution(21, subgrids, rng);
  } else if (variant === 'sohei') {
    solution = generateSoheiSolution(rng);
  } else {
    solution = generateBaseLatinBoard(size as 4 | 6 | 9, rng);
    if (variant === 'killer') {
      constraints.killerCages = extractKillerCages(solution, rng);
    } else if (variant === 'oddeven') {
      constraints.oddEven = extractOddEven(solution, rng);
    } else if (variant === 'kropki' || variant === 'fog') {
      constraints.kropkiDots = extractKropkiDots(solution, rng);
    } else if (variant === 'thermo') {
      constraints.thermos = extractThermos(solution, rng);
    } else if (variant === 'arrow') {
      constraints.arrows = extractArrows(solution, rng);
    } else if (variant === 'greater') {
      constraints.greaterSigns = extractGreaterSigns(solution, rng);
    } else if (variant === 'skyscraper') {
      constraints.skyscraper = extractSkyscraperClues(solution, difficulty, rng);
    } else if (variant === 'sandwich') {
      constraints.sandwich = extractSandwichClues(solution, difficulty, rng);
    } else if (variant === 'whisper') {
      constraints.whispers = extractWhispers(solution, rng);
    } else if (variant === 'renban') {
      constraints.renbans = extractRenbans(solution, rng);
    } else if (variant === 'palindrome') {
      constraints.palindromes = extractPalindromes(solution, rng);
    } else if (variant === 'xv') {
      constraints.xvMarks = extractXvMarks(solution, rng);
    } else if (variant === 'quadruple') {
      constraints.quadruples = extractQuadruples(solution, rng);
    } else if (variant === 'littlekiller') {
      constraints.littleKillers = extractLittleKillers(solution, rng);
    } else if (variant === 'dutchwhisper') {
      constraints.dutchWhispers = extractDutchWhispers(solution, rng);
    } else if (variant === 'nabner') {
      constraints.nabners = extractNabners(solution, rng);
    } else if (variant === 'regionsum') {
      constraints.regionSumLines = extractRegionSumLines(solution, rng);
    } else if (variant === 'between') {
      constraints.betweenLines = extractBetweenLines(solution, rng);
    } else if (variant === 'lockout') {
      constraints.lockoutLines = extractLockoutLines(solution, rng);
    } else if (variant === 'entropic') {
      constraints.entropicLines = extractTriadLines(solution, (d) => (d <= 3 ? 0 : d <= 6 ? 1 : 2), rng);
    } else if (variant === 'modular') {
      constraints.modularLines = extractTriadLines(solution, (d) => d % 3, rng);
    } else if (variant === 'xsum') {
      constraints.xSums = extractXSumClues(solution, difficulty, rng);
    } else if (variant === 'fortress') {
      constraints.fortressMask = extractFortressMask(solution, rng);
    }
  }

  return {
    ...spec,
    solution,
    constraints,
  };
}

/**
 * Deterministically reconstructs solution, layout, and variant constraints from (variant, difficulty, seed)
 * with zero wall-clock dependency (unlike clue carving).
 */
export function generateDeterministicBase(
  variant: VariantId,
  difficulty: Difficulty,
  seed: string | number
): DeterministicPuzzleBase {
  const rng = createRng(seed);
  return buildBaseWithRng(variant, difficulty, rng);
}

export function generatePuzzle(
  variant: VariantId,
  difficulty: Difficulty,
  options?: { seed?: string | number; dailyDate?: string }
): PuzzleData {
  const seed: string | number =
    options?.seed !== undefined
      ? options.seed
      : `${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffffff).toString(36)}`;
  const rng = createRng(seed);
  const base = buildBaseWithRng(variant, difficulty, rng);
  const { size, maxDigit, boxRows, boxCols, activeCells, subgrids, solution, constraints } = base;

  const ctx = compileContext(variant, size, constraints);
  const targetGivens = TARGET_GIVENS[variant][difficulty];
  const isGrandmaster = difficulty === 'grandmaster';
  const budgetMs = isGrandmaster
    ? ctx.isComposite
      ? 115
      : variant === 'sandwich' || variant === 'skyscraper' || variant === 'xsum'
        ? 95
        : 115
    : ctx.isComposite
      ? 95
      : variant === 'sandwich' || variant === 'skyscraper' || variant === 'xsum'
        ? 75
        : 85;
  const givens = carveClues(ctx, solution, targetGivens, rng, budgetMs, isGrandmaster);

  const idSuffix = Math.floor(rng.next() * 1e9).toString(36);
  return {
    id: `${variant}-${difficulty}-${idSuffix}`,
    variant,
    difficulty,
    size,
    maxDigit,
    boxRows,
    boxCols,
    activeCells,
    subgrids,
    givens,
    solution,
    constraints,
    dailyDate: options?.dailyDate,
    seed,
    createdAt: Date.now(),
  };
}
