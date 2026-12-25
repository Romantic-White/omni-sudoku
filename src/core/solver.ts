import type { PuzzleConstraints, VariantId } from './types.ts';
import type { Rng } from './prng.ts';

export const ODD_MASK = (1 << 1) | (1 << 3) | (1 << 5) | (1 << 7) | (1 << 9);
export const EVEN_MASK = (1 << 2) | (1 << 4) | (1 << 6) | (1 << 8);
export const BLACK_KROPKI_MASK = (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 6) | (1 << 8);

/** Bit count for 10-bit masks (bits 1..9 used, indices 0..1023) */
const POPCOUNT = new Uint8Array(1024);
for (let m = 1; m < 1024; m++) {
  POPCOUNT[m] = POPCOUNT[m >> 1] + (m & 1);
}

/** Precomputed range masks: RANGE_MASK[lo][hi] has bits lo..hi set (1 <= lo <= hi <= 9), else 0 */
const RANGE_MASK: number[][] = Array.from({ length: 12 }, () => new Array<number>(12).fill(0));
for (let lo = 1; lo <= 9; lo++) {
  let acc = 0;
  for (let hi = lo; hi <= 9; hi++) {
    acc |= 1 << hi;
    RANGE_MASK[lo][hi] = acc;
  }
}

/**
 * Precomputed min/max sum of `k` distinct digits from a 9-bit availability mask `avail9` (bit d-1 = digit d).
 * Indexed by `(avail9 * 10) + k`. 255 = impossible.
 */
const KILLER_MIN_SUM = new Uint8Array(512 * 10).fill(255);
const KILLER_MAX_SUM = new Uint8Array(512 * 10).fill(0);
for (let mask9 = 0; mask9 < 512; mask9++) {
  const digits: number[] = [];
  for (let d = 1; d <= 9; d++) {
    if (mask9 & (1 << (d - 1))) digits.push(d);
  }
  const base = mask9 * 10;
  KILLER_MIN_SUM[base] = 0;
  KILLER_MAX_SUM[base] = 0;
  let minAcc = 0;
  let maxAcc = 0;
  for (let k = 1; k <= digits.length; k++) {
    minAcc += digits[k - 1];
    maxAcc += digits[digits.length - k];
    KILLER_MIN_SUM[base + k] = minAcc;
    KILLER_MAX_SUM[base + k] = maxAcc;
  }
}

export function popcount(mask: number): number {
  return POPCOUNT[mask & 1023];
}

export function maskToDigits(mask: number, size: number = 9): number[] {
  const res: number[] = [];
  for (let d = 1; d <= size; d++) {
    if (mask & (1 << d)) res.push(d);
  }
  return res;
}

export function fullDigitMask(size: 6 | 9): number {
  return size === 6 ? 0b1111110 : 0b1111111110;
}

/** Windoku 4 windows (0-indexed rows 1..3 / 5..7 x cols 1..3 / 5..7) */
export const WINDOKU_WINDOWS: readonly number[][] = (() => {
  const wins: number[][] = [];
  const starts = [
    [1, 1],
    [1, 5],
    [5, 1],
    [5, 5],
  ];
  for (const [r0, c0] of starts) {
    const cells: number[] = [];
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        cells.push((r0 + dr) * 9 + (c0 + dc));
      }
    }
    wins.push(cells);
  }
  return wins;
})();

export function getWindokuWindowIndex(cell: number): number {
  const r = Math.floor(cell / 9);
  const c = cell % 9;
  const wr = r >= 1 && r <= 3 ? 0 : r >= 5 && r <= 7 ? 1 : -1;
  const wc = c >= 1 && c <= 3 ? 0 : c >= 5 && c <= 7 ? 1 : -1;
  if (wr === -1 || wc === -1) return -1;
  return wr * 2 + wc;
}

export function getKnightCells(cell: number, size: number = 9): number[] {
  const r = Math.floor(cell / size);
  const c = cell % size;
  const offsets = [
    [-2, -1],
    [-2, 1],
    [-1, -2],
    [-1, 2],
    [1, -2],
    [1, 2],
    [2, -1],
    [2, 1],
  ];
  const res: number[] = [];
  for (const [dr, dc] of offsets) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      res.push(nr * size + nc);
    }
  }
  return res;
}

export interface CompiledContext {
  variant: VariantId;
  size: 6 | 9;
  boxRows: 2 | 3;
  boxCols: 3;
  cellCount: number;
  fullMask: number;
  /** Standard + variant distinct-digit peer list per cell (deduplicated, excluding self) */
  peers: number[][];
  /** Box or Jigsaw region index per cell */
  regionOf: number[];
  /** Cells in each region */
  regions: number[][];
  /** Killer cage index per cell (-1 if none) */
  cageOf: number[];
  /** Kropki adjacency per cell */
  kropkiAdj: Array<Array<{ other: number; kind: 'white' | 'black' }>>;
  /** Thermo memberships per cell */
  thermoOf: Array<Array<{ thermoIdx: number; pos: number }>>;
  /** Arrows where cell is bulb */
  arrowBulbOf: number[][];
  /** Arrows where cell is in stem */
  arrowStemOf: number[][];
  /** Greater/Less adjacency per cell */
  greaterAdj: Array<Array<{ other: number; mustBeGreater: boolean }>>;
  constraints: PuzzleConstraints;
}

export function compileContext(
  variant: VariantId,
  size: 6 | 9,
  constraints: PuzzleConstraints = {}
): CompiledContext {
  const boxRows: 2 | 3 = size === 6 ? 2 : 3;
  const boxCols = 3;
  const cellCount = size * size;
  const fullMask = fullDigitMask(size);

  const regionOf = new Array<number>(cellCount).fill(0);
  const regions: number[][] = Array.from({ length: size }, () => []);

  if (variant === 'jigsaw' && constraints.jigsawRegions && constraints.jigsawRegions.length === cellCount) {
    for (let i = 0; i < cellCount; i++) {
      const reg = constraints.jigsawRegions[i];
      regionOf[i] = reg;
      regions[reg].push(i);
    }
  } else {
    const boxesPerRow = size / boxCols;
    for (let i = 0; i < cellCount; i++) {
      const r = Math.floor(i / size);
      const c = i % size;
      const b = Math.floor(r / boxRows) * boxesPerRow + Math.floor(c / boxCols);
      regionOf[i] = b;
      regions[b].push(i);
    }
  }

  const cageOf = new Array<number>(cellCount).fill(-1);
  if (constraints.killerCages) {
    constraints.killerCages.forEach((cage, idx) => {
      for (const cell of cage.cells) {
        cageOf[cell] = idx;
      }
    });
  }

  const peers: number[][] = Array.from({ length: cellCount }, (_, i) => {
    const set = new Set<number>();
    const r = Math.floor(i / size);
    const c = i % size;
    // Row & Col
    for (let k = 0; k < size; k++) {
      set.add(r * size + k);
      set.add(k * size + c);
    }
    // Box or Jigsaw region
    for (const cell of regions[regionOf[i]]) {
      set.add(cell);
    }
    // Diagonal
    if (variant === 'diagonal') {
      if (r === c) {
        for (let k = 0; k < size; k++) set.add(k * size + k);
      }
      if (r + c === size - 1) {
        for (let k = 0; k < size; k++) set.add(k * size + (size - 1 - k));
      }
    }
    // Windoku
    if (variant === 'windoku') {
      const wIdx = getWindokuWindowIndex(i);
      if (wIdx >= 0) {
        for (const cell of WINDOKU_WINDOWS[wIdx]) set.add(cell);
      }
    }
    // Anti-Knight
    if (variant === 'antiknight') {
      for (const kc of getKnightCells(i, size)) set.add(kc);
    }
    // Killer cage distinctness
    if (variant === 'killer' && cageOf[i] >= 0 && constraints.killerCages) {
      for (const cell of constraints.killerCages[cageOf[i]].cells) {
        set.add(cell);
      }
    }
    set.delete(i);
    return Array.from(set);
  });

  const kropkiAdj: Array<Array<{ other: number; kind: 'white' | 'black' }>> = Array.from(
    { length: cellCount },
    () => []
  );
  if (constraints.kropkiDots) {
    for (const dot of constraints.kropkiDots) {
      kropkiAdj[dot.a].push({ other: dot.b, kind: dot.kind });
      kropkiAdj[dot.b].push({ other: dot.a, kind: dot.kind });
    }
  }

  const thermoOf: Array<Array<{ thermoIdx: number; pos: number }>> = Array.from(
    { length: cellCount },
    () => []
  );
  if (constraints.thermos) {
    constraints.thermos.forEach((t, tIdx) => {
      t.forEach((cell, pos) => {
        thermoOf[cell].push({ thermoIdx: tIdx, pos });
      });
    });
  }

  const arrowBulbOf: number[][] = Array.from({ length: cellCount }, () => []);
  const arrowStemOf: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.arrows) {
    constraints.arrows.forEach((arr, aIdx) => {
      arrowBulbOf[arr.bulb].push(aIdx);
      for (const sc of arr.stem) {
        arrowStemOf[sc].push(aIdx);
      }
    });
  }

  const greaterAdj: Array<Array<{ other: number; mustBeGreater: boolean }>> = Array.from(
    { length: cellCount },
    () => []
  );
  if (constraints.greaterSigns) {
    for (const gs of constraints.greaterSigns) {
      greaterAdj[gs.a].push({ other: gs.b, mustBeGreater: gs.rel === 'gt' });
      greaterAdj[gs.b].push({ other: gs.a, mustBeGreater: gs.rel === 'lt' });
    }
  }

  return {
    variant,
    size,
    boxRows,
    boxCols,
    cellCount,
    fullMask,
    peers,
    regionOf,
    regions,
    cageOf,
    kropkiAdj,
    thermoOf,
    arrowBulbOf,
    arrowStemOf,
    greaterAdj,
    constraints,
  };
}

/**
 * Computes the bitmask of legal digits (bits 1..size) for empty cell `cell` given current board state.
 */
export function getLegalMask(ctx: CompiledContext, board: readonly number[], cell: number): number {
  let mask = ctx.fullMask;
  const size = ctx.size;

  // 1. Peer exclusion (Row, Col, Box/Jigsaw, Diagonal, Windoku, Anti-Knight, Killer cage distinctness)
  const peers = ctx.peers[cell];
  for (let i = 0; i < peers.length; i++) {
    const v = board[peers[i]];
    if (v !== 0) {
      mask &= ~(1 << v);
    }
  }
  if (mask === 0) return 0;

  // 2. Odd-Even
  const oe = ctx.constraints.oddEven;
  if (oe && oe[cell]) {
    mask &= oe[cell] === 1 ? ODD_MASK : EVEN_MASK;
    if (mask === 0) return 0;
  }

  // 3. Killer sum bounds
  const cageIdx = ctx.cageOf[cell];
  if (cageIdx >= 0 && ctx.constraints.killerCages) {
    const cage = ctx.constraints.killerCages[cageIdx];
    let usedMask = 0;
    let sumSoFar = 0;
    let emptyOthers = 0;
    for (let i = 0; i < cage.cells.length; i++) {
      const c = cage.cells[i];
      if (c === cell) continue;
      const v = board[c];
      if (v !== 0) {
        usedMask |= 1 << v;
        sumSoFar += v;
      } else {
        emptyOthers++;
      }
    }
    const target = cage.sum;
    if (emptyOthers === 0) {
      const need = target - sumSoFar;
      if (need < 1 || need > size) return 0;
      mask &= 1 << need;
    } else {
      let filtered = 0;
      const full9 = (1 << size) - 1;
      for (let d = 1; d <= size; d++) {
        const bit = 1 << d;
        if ((mask & bit) === 0) continue;
        const remSum = target - sumSoFar - d;
        if (remSum <= 0) continue;
        const avail9 = full9 & ~((usedMask | bit) >> 1);
        const idx = avail9 * 10 + emptyOthers;
        const lo = KILLER_MIN_SUM[idx];
        const hi = KILLER_MAX_SUM[idx];
        if (remSum >= lo && remSum <= hi) {
          filtered |= bit;
        }
      }
      mask = filtered;
    }
    if (mask === 0) return 0;
  }

  // 4. Kropki dots
  const kropkiList = ctx.kropkiAdj[cell];
  if (kropkiList.length > 0) {
    for (let i = 0; i < kropkiList.length; i++) {
      const edge = kropkiList[i];
      const ov = board[edge.other];
      if (ov !== 0) {
        let allowed = 0;
        if (edge.kind === 'white') {
          if (ov > 1) allowed |= 1 << (ov - 1);
          if (ov < size) allowed |= 1 << (ov + 1);
        } else {
          if (ov * 2 <= size) allowed |= 1 << (ov * 2);
          if ((ov & 1) === 0) allowed |= 1 << (ov >> 1);
        }
        mask &= allowed;
      } else if (edge.kind === 'black') {
        mask &= BLACK_KROPKI_MASK;
      }
      if (mask === 0) return 0;
    }
  }

  // 5. Thermometers
  const thermos = ctx.constraints.thermos;
  const tList = ctx.thermoOf[cell];
  if (thermos && tList.length > 0) {
    for (let i = 0; i < tList.length; i++) {
      const { thermoIdx, pos } = tList[i];
      const path = thermos[thermoIdx];
      let lo = pos + 1;
      let hi = size - (path.length - 1 - pos);
      for (let p = 0; p < pos; p++) {
        const v = board[path[p]];
        if (v !== 0) {
          const bound = v + (pos - p);
          if (bound > lo) lo = bound;
        }
      }
      for (let q = pos + 1; q < path.length; q++) {
        const v = board[path[q]];
        if (v !== 0) {
          const bound = v - (q - pos);
          if (bound < hi) hi = bound;
        }
      }
      if (lo > hi || lo > size || hi < 1) return 0;
      mask &= RANGE_MASK[Math.max(1, lo)][Math.min(size, hi)];
      if (mask === 0) return 0;
    }
  }

  // 6. Arrows
  const arrows = ctx.constraints.arrows;
  if (arrows) {
    const bulbArrows = ctx.arrowBulbOf[cell];
    for (let i = 0; i < bulbArrows.length; i++) {
      const arr = arrows[bulbArrows[i]];
      let filledSum = 0;
      let emptyCnt = 0;
      for (let j = 0; j < arr.stem.length; j++) {
        const v = board[arr.stem[j]];
        if (v !== 0) filledSum += v;
        else emptyCnt++;
      }
      const lo = filledSum + emptyCnt;
      const hi = Math.min(size, filledSum + emptyCnt * size);
      if (lo > hi || lo > size || hi < 1) return 0;
      mask &= RANGE_MASK[Math.max(1, lo)][hi];
      if (mask === 0) return 0;
    }

    const stemArrows = ctx.arrowStemOf[cell];
    for (let i = 0; i < stemArrows.length; i++) {
      const arr = arrows[stemArrows[i]];
      let filledSum = 0;
      let otherEmpty = 0;
      for (let j = 0; j < arr.stem.length; j++) {
        const sc = arr.stem[j];
        if (sc === cell) continue;
        const v = board[sc];
        if (v !== 0) filledSum += v;
        else otherEmpty++;
      }
      const bulbVal = board[arr.bulb];
      if (bulbVal !== 0) {
        const lo = Math.max(1, bulbVal - filledSum - otherEmpty * size);
        const hi = Math.min(size, bulbVal - filledSum - otherEmpty);
        if (lo > hi || lo > size || hi < 1) return 0;
        mask &= RANGE_MASK[lo][hi];
      } else {
        const hi = Math.min(size, size - filledSum - otherEmpty);
        if (hi < 1) return 0;
        mask &= RANGE_MASK[1][hi];
      }
      if (mask === 0) return 0;
    }
  }

  // 7. Greater / Less inequalities
  const gList = ctx.greaterAdj[cell];
  if (gList.length > 0) {
    for (let i = 0; i < gList.length; i++) {
      const edge = gList[i];
      const ov = board[edge.other];
      if (ov !== 0) {
        if (edge.mustBeGreater) {
          if (ov >= size) return 0;
          mask &= RANGE_MASK[ov + 1][size];
        } else {
          if (ov <= 1) return 0;
          mask &= RANGE_MASK[1][ov - 1];
        }
      } else {
        if (edge.mustBeGreater) {
          mask &= RANGE_MASK[2][size];
        } else {
          mask &= RANGE_MASK[1][size - 1];
        }
      }
      if (mask === 0) return 0;
    }
  }

  return mask;
}

export interface SolveOptions {
  limit?: number;
  maxNodes?: number;
  rng?: Rng;
  captureSolution?: boolean;
}

export interface SolveResult {
  count: number;
  nodes: number;
  aborted: boolean;
  solution?: number[];
}

/**
 * Ultra-fast MRV bitmask backtracking solver & solution counter.
 */
export function solveWithContext(
  ctx: CompiledContext,
  initialBoard: readonly number[],
  options: SolveOptions = {}
): SolveResult {
  const limit = options.limit ?? 2;
  const maxNodes = options.maxNodes ?? 200000;
  const rng = options.rng;
  const captureSolution = options.captureSolution ?? false;

  const board = initialBoard.slice();
  const cellCount = ctx.cellCount;
  const size = ctx.size;

  // Quick list of empty cells
  const empties: number[] = [];
  for (let i = 0; i < cellCount; i++) {
    if (board[i] === 0) empties.push(i);
  }

  let count = 0;
  let nodes = 0;
  let aborted = false;
  let firstSolution: number[] | undefined;

  function dfs(remaining: number): void {
    if (count >= limit || aborted) return;
    if (remaining === 0) {
      count++;
      if (captureSolution && !firstSolution) {
        firstSolution = board.slice();
      }
      return;
    }
    if (++nodes > maxNodes) {
      aborted = true;
      return;
    }

    // MRV: choose empty cell with fewest legal candidates
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 100;

    for (let i = 0; i < empties.length; i++) {
      const cell = empties[i];
      if (board[cell] !== 0) continue;
      const m = getLegalMask(ctx, board, cell);
      if (m === 0) return; // Dead end!
      const c = POPCOUNT[m];
      if (c < bestCount) {
        bestCount = c;
        bestIdx = cell;
        bestMask = m;
        if (c === 1) break;
      }
    }

    if (bestIdx === -1) return;

    if (rng && bestCount > 1) {
      const digits = maskToDigits(bestMask, size);
      rng.shuffle(digits);
      for (let i = 0; i < digits.length; i++) {
        board[bestIdx] = digits[i];
        dfs(remaining - 1);
        board[bestIdx] = 0;
        if (count >= limit || aborted) return;
      }
    } else {
      let m = bestMask;
      while (m !== 0) {
        const bit = m & -m;
        m ^= bit;
        // bit is 1 << d, find d via Math.clz32
        const d = 31 - Math.clz32(bit);
        board[bestIdx] = d;
        dfs(remaining - 1);
        board[bestIdx] = 0;
        if (count >= limit || aborted) return;
      }
    }
  }

  dfs(empties.length);

  return {
    count,
    nodes,
    aborted,
    solution: firstSolution,
  };
}

export function countSolutions(
  board: readonly number[],
  variant: VariantId,
  size: 6 | 9,
  constraints: PuzzleConstraints = {},
  limit: number = 2,
  maxNodes: number = 120000
): number {
  const ctx = compileContext(variant, size, constraints);
  const res = solveWithContext(ctx, board, { limit, maxNodes });
  if (res.aborted) return -1;
  return res.count;
}

/**
 * Returns the set of cell indices that currently violate rules on a partially or fully filled board.
 */
export function findRuleConflicts(ctx: CompiledContext, board: readonly number[]): Set<number> {
  const conflicts = new Set<number>();
  const size = ctx.size;

  // 1. Peer duplicate checks
  for (let i = 0; i < ctx.cellCount; i++) {
    const v = board[i];
    if (v === 0) continue;
    const peers = ctx.peers[i];
    for (let j = 0; j < peers.length; j++) {
      if (board[peers[j]] === v) {
        conflicts.add(i);
        conflicts.add(peers[j]);
      }
    }
  }

  // 2. Odd-Even
  const oe = ctx.constraints.oddEven;
  if (oe) {
    for (let i = 0; i < ctx.cellCount; i++) {
      const v = board[i];
      if (v === 0 || !oe[i]) continue;
      if (oe[i] === 1 && v % 2 === 0) conflicts.add(i);
      if (oe[i] === 2 && v % 2 === 1) conflicts.add(i);
    }
  }

  // 3. Killer cages
  if (ctx.constraints.killerCages) {
    for (const cage of ctx.constraints.killerCages) {
      let sum = 0;
      let filled = 0;
      for (const c of cage.cells) {
        if (board[c] !== 0) {
          sum += board[c];
          filled++;
        }
      }
      if (sum > cage.sum || (filled === cage.cells.length && sum !== cage.sum)) {
        for (const c of cage.cells) {
          if (board[c] !== 0) conflicts.add(c);
        }
      }
    }
  }

  // 4. Kropki dots
  if (ctx.constraints.kropkiDots) {
    for (const dot of ctx.constraints.kropkiDots) {
      const va = board[dot.a];
      const vb = board[dot.b];
      if (va !== 0 && vb !== 0) {
        const ok =
          dot.kind === 'white'
            ? Math.abs(va - vb) === 1
            : va === vb * 2 || vb === va * 2;
        if (!ok) {
          conflicts.add(dot.a);
          conflicts.add(dot.b);
        }
      }
    }
  }

  // 5. Thermometers
  if (ctx.constraints.thermos) {
    for (const path of ctx.constraints.thermos) {
      for (let i = 0; i < path.length; i++) {
        const vi = board[path[i]];
        if (vi === 0) continue;
        // Also check impossibility bounds along path
        if (vi < i + 1 || vi > size - (path.length - 1 - i)) {
          conflicts.add(path[i]);
        }
        for (let j = i + 1; j < path.length; j++) {
          const vj = board[path[j]];
          if (vj !== 0 && vi + (j - i) > vj) {
            conflicts.add(path[i]);
            conflicts.add(path[j]);
          }
        }
      }
    }
  }

  // 6. Arrows
  if (ctx.constraints.arrows) {
    for (const arr of ctx.constraints.arrows) {
      const bv = board[arr.bulb];
      let sum = 0;
      let emptyStem = 0;
      for (const sc of arr.stem) {
        if (board[sc] !== 0) sum += board[sc];
        else emptyStem++;
      }
      if (bv !== 0) {
        if (sum + emptyStem > bv || (emptyStem === 0 && sum !== bv)) {
          conflicts.add(arr.bulb);
          for (const sc of arr.stem) {
            if (board[sc] !== 0) conflicts.add(sc);
          }
        }
      } else if (sum + emptyStem > size) {
        for (const sc of arr.stem) {
          if (board[sc] !== 0) conflicts.add(sc);
        }
      }
    }
  }

  // 7. Greater / Less signs
  if (ctx.constraints.greaterSigns) {
    for (const gs of ctx.constraints.greaterSigns) {
      const va = board[gs.a];
      const vb = board[gs.b];
      if (va !== 0 && vb !== 0) {
        const ok = gs.rel === 'gt' ? va > vb : va < vb;
        if (!ok) {
          conflicts.add(gs.a);
          conflicts.add(gs.b);
        }
      }
    }
  }

  return conflicts;
}

/**
 * Independent full-board validator verifying all digits 1..size are placed and every variant constraint holds.
 */
export function validateCompletedBoard(
  board: readonly number[],
  variant: VariantId,
  size: 6 | 9,
  constraints: PuzzleConstraints = {}
): { valid: boolean; reason?: string } {
  const cellCount = size * size;
  if (board.length !== cellCount) {
    return { valid: false, reason: 'Invalid board length' };
  }
  for (let i = 0; i < cellCount; i++) {
    if (board[i] < 1 || board[i] > size) {
      return { valid: false, reason: `Cell ${i} has invalid value ${board[i]}` };
    }
  }
  const ctx = compileContext(variant, size, constraints);
  const conflicts = findRuleConflicts(ctx, board);
  if (conflicts.size > 0) {
    return { valid: false, reason: `Conflicts at cells: ${Array.from(conflicts).join(',')}` };
  }
  return { valid: true };
}

/**
 * Returns categorized related cells for rich UI smart highlighting when `cell` is selected.
 */
export interface RelatedHighlight {
  standardPeers: Set<number>;
  variantPeers: Set<number>;
}

export function getRelatedHighlights(ctx: CompiledContext, cell: number): RelatedHighlight {
  const standardPeers = new Set<number>();
  const variantPeers = new Set<number>();
  const size = ctx.size;
  const r = Math.floor(cell / size);
  const c = cell % size;

  for (let k = 0; k < size; k++) {
    standardPeers.add(r * size + k);
    standardPeers.add(k * size + c);
  }
  for (const rc of ctx.regions[ctx.regionOf[cell]]) {
    standardPeers.add(rc);
  }
  standardPeers.delete(cell);

  if (ctx.variant === 'diagonal') {
    if (r === c) {
      for (let k = 0; k < size; k++) variantPeers.add(k * size + k);
    }
    if (r + c === size - 1) {
      for (let k = 0; k < size; k++) variantPeers.add(k * size + (size - 1 - k));
    }
  } else if (ctx.variant === 'windoku') {
    const wIdx = getWindokuWindowIndex(cell);
    if (wIdx >= 0) {
      for (const wc of WINDOKU_WINDOWS[wIdx]) variantPeers.add(wc);
    }
  } else if (ctx.variant === 'antiknight') {
    for (const kc of getKnightCells(cell, size)) variantPeers.add(kc);
  } else if (ctx.variant === 'killer' && ctx.cageOf[cell] >= 0 && ctx.constraints.killerCages) {
    for (const cc of ctx.constraints.killerCages[ctx.cageOf[cell]].cells) variantPeers.add(cc);
  } else if (ctx.variant === 'thermo' && ctx.constraints.thermos) {
    for (const { thermoIdx } of ctx.thermoOf[cell]) {
      for (const tc of ctx.constraints.thermos[thermoIdx]) variantPeers.add(tc);
    }
  } else if (ctx.variant === 'arrow' && ctx.constraints.arrows) {
    for (const aIdx of ctx.arrowBulbOf[cell]) {
      const a = ctx.constraints.arrows[aIdx];
      variantPeers.add(a.bulb);
      for (const sc of a.stem) variantPeers.add(sc);
    }
    for (const aIdx of ctx.arrowStemOf[cell]) {
      const a = ctx.constraints.arrows[aIdx];
      variantPeers.add(a.bulb);
      for (const sc of a.stem) variantPeers.add(sc);
    }
  } else if (ctx.variant === 'kropki') {
    for (const edge of ctx.kropkiAdj[cell]) variantPeers.add(edge.other);
  } else if (ctx.variant === 'greater') {
    for (const edge of ctx.greaterAdj[cell]) variantPeers.add(edge.other);
  }

  variantPeers.delete(cell);
  return { standardPeers, variantPeers };
}
