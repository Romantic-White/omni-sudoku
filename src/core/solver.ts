import type { GridSize, MaxDigit, PuzzleConstraints, PuzzleData, SubgridSpec, VariantId } from './types.ts';
import type { Rng } from './prng.ts';
import { buildActiveMask, getSubgridsForVariant, VARIANT_MAP } from './variants.ts';

export const ODD_MASK = (1 << 1) | (1 << 3) | (1 << 5) | (1 << 7) | (1 << 9);
export const EVEN_MASK = (1 << 2) | (1 << 4) | (1 << 6) | (1 << 8);
export const BLACK_KROPKI_MASK = (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 6) | (1 << 8);

/** Bit count for 13-bit masks (bits 1..12 used, indices 0..8191) */
const POPCOUNT = new Uint8Array(8192);
for (let m = 1; m < 8192; m++) {
  POPCOUNT[m] = POPCOUNT[m >> 1] + (m & 1);
}

/** Precomputed range masks: RANGE_MASK[lo][hi] has bits lo..hi set (1 <= lo <= hi <= 12), else 0 */
const RANGE_MASK: number[][] = Array.from({ length: 15 }, () => new Array<number>(15).fill(0));
for (let lo = 1; lo <= 12; lo++) {
  let acc = 0;
  for (let hi = lo; hi <= 12; hi++) {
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

/** Precomputed min/max sum of `k` distinct digits from {2..8} (k = 0..7) for Sandwich bounds */
const SANDWICH_MIN_K = [0, 2, 5, 9, 14, 20, 27, 35];
const SANDWICH_MAX_K = [0, 8, 15, 21, 26, 30, 33, 35];
const SANDWICH_MID_MASK9 = 0b011111110; // digits 2..8 in 0-based bitmask (bits 1..7, since bit d-1 = digit d)

/** Entropic buckets: {1,2,3}, {4,5,6}, {7,8,9} */
const ENTROPIC_MASKS = [
  (1 << 1) | (1 << 2) | (1 << 3),
  (1 << 4) | (1 << 5) | (1 << 6),
  (1 << 7) | (1 << 8) | (1 << 9),
] as const;

function entropicBucket(d: number): number {
  return d <= 3 ? 0 : d <= 6 ? 1 : 2;
}

/** Modular mod-3 buckets indexed by d % 3: 0->{3,6,9}, 1->{1,4,7}, 2->{2,5,8} */
const MOD3_MASKS = [
  (1 << 3) | (1 << 6) | (1 << 9),
  (1 << 1) | (1 << 4) | (1 << 7),
  (1 << 2) | (1 << 5) | (1 << 8),
] as const;

export function popcount(mask: number): number {
  return POPCOUNT[mask & 8191];
}

export function maskToDigits(mask: number, maxDigit: number = 9): number[] {
  const res: number[] = [];
  for (let d = 1; d <= maxDigit; d++) {
    if (mask & (1 << d)) res.push(d);
  }
  return res;
}

export function fullDigitMask(maxDigit: number): number {
  return ((1 << (maxDigit + 1)) - 2) & 8191;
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

/** Disjoint Groups (9 sets of 9 cells sharing the same (r%3, c%3) offset across all 9 boxes) */
export const DISJOINT_GROUPS: readonly number[][] = (() => {
  const groups: number[][] = Array.from({ length: 9 }, () => []);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const gid = (r % 3) * 3 + (c % 3);
      groups[gid].push(r * 9 + c);
    }
  }
  return groups;
})();

export function getDisjointGroupIndex(cell: number): number {
  const r = Math.floor(cell / 9);
  const c = cell % 9;
  return (r % 3) * 3 + (c % 3);
}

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

export function getKingDiagCells(cell: number, size: number = 9): number[] {
  const r = Math.floor(cell / size);
  const c = cell % size;
  const res: number[] = [];
  for (const dr of [-1, 1]) {
    for (const dc of [-1, 1]) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
        res.push(nr * size + nc);
      }
    }
  }
  return res;
}

export function getOrthoNeighbors(cell: number, size: number = 9): number[] {
  const r = Math.floor(cell / size);
  const c = cell % size;
  const res: number[] = [];
  if (r > 0) res.push((r - 1) * size + c);
  if (r + 1 < size) res.push((r + 1) * size + c);
  if (c > 0) res.push(r * size + (c - 1));
  if (c + 1 < size) res.push(r * size + (c + 1));
  return res;
}

export interface CompiledContext {
  variant: VariantId;
  size: GridSize;
  maxDigit: MaxDigit;
  boxRows: 2 | 3;
  boxCols: 2 | 3 | 4;
  cellCount: number;
  fullMask: number;
  /** 1 = active cell, 0 = inactive void cell (for twin/samurai) */
  activeMask: Uint8Array;
  activeIndices: number[];
  /** Subgrid origins (length 1 for single-board, 2 for twin, 5 for samurai) */
  subgrids: SubgridSpec[];
  isComposite: boolean;
  /** True if all constraints are pure distinct-digit peer relations (enables ultra-fast solver path) */
  isPurePeer: boolean;
  /** Distinct-digit houses (rows, cols, boxes, plus variant units) */
  units: number[][];
  /** Standard + variant distinct-digit peer list per cell (deduplicated, excluding self) */
  peers: number[][];
  /** Box or Jigsaw region index per cell (-1 for void or composite) */
  regionOf: number[];
  /** Cells in each box/jigsaw region */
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
  /** Orthogonal neighbors per cell (used by Non-Consecutive) */
  orthoAdj: number[][];
  /** German Whisper adjacent cells along whisper lines */
  whisperAdj: number[][];
  /** Renban line memberships per cell */
  renbanOf: number[][];
  /** Palindrome mirror partner cells per cell */
  palindromeMirrors: number[][];
  /** XV adjacency per cell */
  xvAdj: Array<Array<{ other: number; targetSum: 5 | 10 }>>;
  /** Quadruple clue indices touching each cell */
  quadOf: number[][];
  /** Little Killer diagonal clue indices containing each cell */
  littleKillerOf: number[][];
  /** Dutch Whisper adjacent cells (|a - b| >= 4) */
  dutchWhisperAdj: number[][];
  /** Nabner line memberships per cell */
  nabnerOf: number[][];
  /** Pre-split contiguous box segments for each Region Sum Line */
  regionSumSegs: number[][][];
  /** Region Sum Line memberships per cell */
  regionSumOf: Array<Array<{ lineIdx: number; segIdx: number }>>;
  /** Between Line memberships per cell */
  betweenOf: Array<Array<{ lineIdx: number; role: 'endA' | 'endB' | 'mid' }>>;
  /** Lockout Line memberships per cell */
  lockoutOf: Array<Array<{ lineIdx: number; role: 'endA' | 'endB' | 'mid' }>>;
  /** Entropic 3-window peer cells (distance <= 2 along any Entropic line) */
  entropicPeers: number[][];
  /** Modular 3-window peer cells (distance <= 2 along any Modular line) */
  modularPeers: number[][];
  constraints: PuzzleConstraints;
}

export function compileContext(
  variant: VariantId,
  size: GridSize,
  constraints: PuzzleConstraints = {}
): CompiledContext {
  const meta = VARIANT_MAP[variant];
  const maxDigit: MaxDigit = meta ? meta.maxDigit : size === 4 || size === 6 || size === 12 ? size : 9;
  const boxRows: 2 | 3 = meta ? meta.boxRows : size === 4 || size === 6 ? 2 : 3;
  const boxCols: 2 | 3 | 4 = meta ? meta.boxCols : size === 4 ? 2 : size === 12 ? 4 : 3;
  const cellCount = size * size;
  const fullMask = fullDigitMask(maxDigit);

  const subgrids = getSubgridsForVariant(variant) ?? [{ r0: 0, c0: 0 }];
  const isComposite = Boolean(meta?.isComposite);
  const rawActive = isComposite ? buildActiveMask(size, subgrids) : undefined;
  const activeMask = new Uint8Array(cellCount);
  const activeIndices: number[] = [];
  for (let i = 0; i < cellCount; i++) {
    const ok = !rawActive || rawActive[i];
    activeMask[i] = ok ? 1 : 0;
    if (ok) activeIndices.push(i);
  }

  const regionOf = new Array<number>(cellCount).fill(-1);
  const regions: number[][] = [];
  const units: number[][] = [];

  if (isComposite) {
    // Each subgrid is a standard 9x9 Sudoku (9 rows, 9 cols, 9 boxes); deduplicate shared boxes
    const seenBoxKeys = new Set<string>();
    for (const sg of subgrids) {
      for (let dr = 0; dr < 9; dr++) {
        const rowCells: number[] = [];
        for (let dc = 0; dc < 9; dc++) rowCells.push((sg.r0 + dr) * size + (sg.c0 + dc));
        units.push(rowCells);
      }
      for (let dc = 0; dc < 9; dc++) {
        const colCells: number[] = [];
        for (let dr = 0; dr < 9; dr++) colCells.push((sg.r0 + dr) * size + (sg.c0 + dc));
        units.push(colCells);
      }
      for (let br = 0; br < 3; br++) {
        for (let bc = 0; bc < 3; bc++) {
          const boxKey = `${sg.r0 + br * 3},${sg.c0 + bc * 3}`;
          if (seenBoxKeys.has(boxKey)) continue;
          seenBoxKeys.add(boxKey);
          const boxCells: number[] = [];
          const regIdx = regions.length;
          for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
              const cell = (sg.r0 + br * 3 + r) * size + (sg.c0 + bc * 3 + c);
              boxCells.push(cell);
              regionOf[cell] = regIdx;
            }
          }
          regions.push(boxCells);
          units.push(boxCells);
        }
      }
    }
  } else {
    // Single-board grid (4x4, 6x6, 9x9, 12x12)
    for (let k = 0; k < size; k++) regions.push([]);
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

    for (let r = 0; r < size; r++) {
      units.push(Array.from({ length: size }, (_, c) => r * size + c));
    }
    for (let c = 0; c < size; c++) {
      units.push(Array.from({ length: size }, (_, r) => r * size + c));
    }
    for (const reg of regions) {
      units.push(reg);
    }

    if (variant === 'diagonal') {
      units.push(Array.from({ length: size }, (_, k) => k * size + k));
      units.push(Array.from({ length: size }, (_, k) => k * size + (size - 1 - k)));
    }
    if (variant === 'windoku') {
      for (const win of WINDOKU_WINDOWS) units.push(win);
    }
    if (variant === 'disjoint') {
      for (const grp of DISJOINT_GROUPS) units.push(grp);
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

  // Build peer sets from all units + variant extra peer edges (Anti-Knight, Killer distinctness)
  const peerSets: Array<Set<number>> = Array.from({ length: cellCount }, () => new Set<number>());
  for (const unit of units) {
    for (let a = 0; a < unit.length; a++) {
      const ca = unit[a];
      const set = peerSets[ca];
      for (let b = 0; b < unit.length; b++) {
        if (a !== b) set.add(unit[b]);
      }
    }
  }
  if (variant === 'antiknight') {
    for (let i = 0; i < cellCount; i++) {
      for (const kc of getKnightCells(i, size)) peerSets[i].add(kc);
    }
  }
  if (variant === 'antiking') {
    for (let i = 0; i < cellCount; i++) {
      for (const dc of getKingDiagCells(i, size)) peerSets[i].add(dc);
    }
  }
  if (variant === 'killer' && constraints.killerCages) {
    for (const cage of constraints.killerCages) {
      for (const a of cage.cells) {
        for (const b of cage.cells) {
          if (a !== b) peerSets[a].add(b);
        }
      }
    }
  }
  if (variant === 'renban' && constraints.renbans) {
    for (const line of constraints.renbans) {
      for (const a of line) {
        for (const b of line) {
          if (a !== b) peerSets[a].add(b);
        }
      }
    }
  }
  const peers = peerSets.map((s) => Array.from(s));

  const orthoAdj: number[][] = Array.from({ length: cellCount }, (_, i) =>
    variant === 'nonconsecutive' ? getOrthoNeighbors(i, size) : []
  );

  const whisperAdj: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.whispers) {
    for (const path of constraints.whispers) {
      for (let i = 0; i + 1 < path.length; i++) {
        const a = path[i];
        const b = path[i + 1];
        if (!whisperAdj[a].includes(b)) whisperAdj[a].push(b);
        if (!whisperAdj[b].includes(a)) whisperAdj[b].push(a);
      }
    }
  }

  const renbanOf: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.renbans) {
    constraints.renbans.forEach((line, idx) => {
      for (const c of line) renbanOf[c].push(idx);
    });
  }

  const palindromeMirrors: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.palindromes) {
    for (const path of constraints.palindromes) {
      const len = path.length;
      for (let i = 0; i < len; i++) {
        const m = path[len - 1 - i];
        if (m !== path[i] && !palindromeMirrors[path[i]].includes(m)) {
          palindromeMirrors[path[i]].push(m);
        }
      }
    }
  }

  const xvAdj: Array<Array<{ other: number; targetSum: 5 | 10 }>> = Array.from(
    { length: cellCount },
    () => []
  );
  if (constraints.xvMarks) {
    for (const xv of constraints.xvMarks) {
      const targetSum: 5 | 10 = xv.kind === 'V' ? 5 : 10;
      xvAdj[xv.a].push({ other: xv.b, targetSum });
      xvAdj[xv.b].push({ other: xv.a, targetSum });
    }
  }

  const quadOf: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.quadruples) {
    constraints.quadruples.forEach((q, qIdx) => {
      const cells = [
        q.r * size + q.c,
        q.r * size + (q.c + 1),
        (q.r + 1) * size + q.c,
        (q.r + 1) * size + (q.c + 1),
      ];
      for (const c of cells) quadOf[c].push(qIdx);
    });
  }

  const littleKillerOf: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.littleKillers) {
    constraints.littleKillers.forEach((lk, lkIdx) => {
      for (const c of lk.cells) littleKillerOf[c].push(lkIdx);
    });
  }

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
  if (constraints.fortressMask) {
    const fm = constraints.fortressMask;
    for (let i = 0; i < cellCount; i++) {
      if (fm[i] !== 1) continue;
      for (const nb of orthoAdj[i]) {
        if (fm[nb] === 0) {
          greaterAdj[i].push({ other: nb, mustBeGreater: true });
          greaterAdj[nb].push({ other: i, mustBeGreater: false });
        }
      }
    }
  }

  const dutchWhisperAdj: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.dutchWhispers) {
    for (const path of constraints.dutchWhispers) {
      for (let i = 0; i + 1 < path.length; i++) {
        const a = path[i];
        const b = path[i + 1];
        if (!dutchWhisperAdj[a].includes(b)) dutchWhisperAdj[a].push(b);
        if (!dutchWhisperAdj[b].includes(a)) dutchWhisperAdj[b].push(a);
      }
    }
  }

  const nabnerOf: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.nabners) {
    constraints.nabners.forEach((line, idx) => {
      for (const c of line) nabnerOf[c].push(idx);
    });
  }

  const regionSumSegs: number[][][] = [];
  const regionSumOf: Array<Array<{ lineIdx: number; segIdx: number }>> = Array.from(
    { length: cellCount },
    () => []
  );
  if (constraints.regionSumLines) {
    constraints.regionSumLines.forEach((line, lineIdx) => {
      const segs: number[][] = [];
      for (let k = 0; k < line.length; k++) {
        const cell = line[k];
        const reg = regionOf[cell];
        if (segs.length === 0 || regionOf[segs[segs.length - 1][0]] !== reg) {
          segs.push([cell]);
        } else {
          segs[segs.length - 1].push(cell);
        }
      }
      regionSumSegs.push(segs);
      segs.forEach((seg, segIdx) => {
        for (const c of seg) regionSumOf[c].push({ lineIdx, segIdx });
      });
    });
  }

  const betweenOf: Array<Array<{ lineIdx: number; role: 'endA' | 'endB' | 'mid' }>> = Array.from(
    { length: cellCount },
    () => []
  );
  if (constraints.betweenLines) {
    constraints.betweenLines.forEach((line, lineIdx) => {
      if (line.length < 3) return;
      betweenOf[line[0]].push({ lineIdx, role: 'endA' });
      betweenOf[line[line.length - 1]].push({ lineIdx, role: 'endB' });
      for (let k = 1; k < line.length - 1; k++) {
        betweenOf[line[k]].push({ lineIdx, role: 'mid' });
      }
    });
  }

  const lockoutOf: Array<Array<{ lineIdx: number; role: 'endA' | 'endB' | 'mid' }>> = Array.from(
    { length: cellCount },
    () => []
  );
  if (constraints.lockoutLines) {
    constraints.lockoutLines.forEach((line, lineIdx) => {
      if (line.length < 3) return;
      lockoutOf[line[0]].push({ lineIdx, role: 'endA' });
      lockoutOf[line[line.length - 1]].push({ lineIdx, role: 'endB' });
      for (let k = 1; k < line.length - 1; k++) {
        lockoutOf[line[k]].push({ lineIdx, role: 'mid' });
      }
    });
  }

  const entropicPeers: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.entropicLines) {
    for (const line of constraints.entropicLines) {
      for (let i = 0; i < line.length; i++) {
        const a = line[i];
        for (let d = 1; d <= 2 && i + d < line.length; d++) {
          const b = line[i + d];
          if (!entropicPeers[a].includes(b)) entropicPeers[a].push(b);
          if (!entropicPeers[b].includes(a)) entropicPeers[b].push(a);
        }
      }
    }
  }

  const modularPeers: number[][] = Array.from({ length: cellCount }, () => []);
  if (constraints.modularLines) {
    for (const line of constraints.modularLines) {
      for (let i = 0; i < line.length; i++) {
        const a = line[i];
        for (let d = 1; d <= 2 && i + d < line.length; d++) {
          const b = line[i + d];
          if (!modularPeers[a].includes(b)) modularPeers[a].push(b);
          if (!modularPeers[b].includes(a)) modularPeers[b].push(a);
        }
      }
    }
  }

  const isPurePeer =
    variant !== 'nonconsecutive' &&
    !constraints.oddEven &&
    !constraints.killerCages &&
    !constraints.kropkiDots &&
    !constraints.thermos &&
    !constraints.arrows &&
    !constraints.greaterSigns &&
    !constraints.fortressMask &&
    !constraints.skyscraper &&
    !constraints.sandwich &&
    !constraints.xSums &&
    !constraints.whispers &&
    !constraints.dutchWhispers &&
    !constraints.nabners &&
    !constraints.renbans &&
    !constraints.palindromes &&
    !constraints.regionSumLines &&
    !constraints.betweenLines &&
    !constraints.lockoutLines &&
    !constraints.entropicLines &&
    !constraints.modularLines &&
    !constraints.xvMarks &&
    !constraints.quadruples &&
    !constraints.littleKillers;

  return {
    variant,
    size,
    maxDigit,
    boxRows,
    boxCols,
    cellCount,
    fullMask,
    activeMask,
    activeIndices,
    subgrids,
    isComposite,
    isPurePeer,
    units,
    peers,
    regionOf,
    regions,
    cageOf,
    kropkiAdj,
    thermoOf,
    arrowBulbOf,
    arrowStemOf,
    greaterAdj,
    orthoAdj,
    whisperAdj,
    renbanOf,
    palindromeMirrors,
    xvAdj,
    quadOf,
    littleKillerOf,
    dutchWhisperAdj,
    nabnerOf,
    regionSumSegs,
    regionSumOf,
    betweenOf,
    lockoutOf,
    entropicPeers,
    modularPeers,
    constraints,
  };
}

// ==================== SKYSCRAPER EVALUATION ====================

export function countVisibleSkyscrapers(seq: readonly number[]): number {
  let maxH = 0;
  let visible = 0;
  for (let i = 0; i < seq.length; i++) {
    const v = seq[i];
    if (v > maxH) {
      maxH = v;
      visible++;
    }
  }
  return visible;
}

export type LineClueStatus = 'neutral' | 'satisfied' | 'violated';
export type SkyscraperLineStatus = LineClueStatus;

export function evaluateSkyscraperLine(seq: readonly number[], clue: number): SkyscraperLineStatus {
  if (clue <= 0) return 'neutral';
  const n = seq.length;

  let allFilled = true;
  for (let i = 0; i < n; i++) {
    const v = seq[i];
    if (v === 0) {
      allFilled = false;
      continue;
    }
    if (clue === 1 && i === 0 && v !== n) return 'violated';
    if (clue === n && v !== i + 1) return 'violated';
    if (v > n - clue + 1 + i) return 'violated';
  }

  if (allFilled) {
    return countVisibleSkyscrapers(seq) === clue ? 'satisfied' : 'violated';
  }

  let maxH = 0;
  let seen = 0;
  let prefixEnd = 0;
  while (prefixEnd < n && seq[prefixEnd] !== 0) {
    const v = seq[prefixEnd];
    if (v > maxH) {
      maxH = v;
      seen++;
    }
    prefixEnd++;
  }
  if (seen > clue) return 'violated';
  if (maxH === n && seen !== clue) return 'violated';
  const remaining = n - prefixEnd;
  if (seen + Math.min(remaining, n - maxH) < clue) return 'violated';

  return 'neutral';
}

export interface SkyscraperClueStatuses {
  top: SkyscraperLineStatus[];
  bottom: SkyscraperLineStatus[];
  left: SkyscraperLineStatus[];
  right: SkyscraperLineStatus[];
}

export function evaluateAllSkyscraperClues(
  board: readonly number[],
  clues: NonNullable<PuzzleConstraints['skyscraper']>,
  size: number = 9
): SkyscraperClueStatuses {
  const top: SkyscraperLineStatus[] = new Array(size);
  const bottom: SkyscraperLineStatus[] = new Array(size);
  const left: SkyscraperLineStatus[] = new Array(size);
  const right: SkyscraperLineStatus[] = new Array(size);
  const buf = new Array<number>(size);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) buf[c] = board[r * size + c];
    left[r] = evaluateSkyscraperLine(buf, clues.left[r] ?? 0);
    for (let c = 0; c < size; c++) buf[c] = board[r * size + (size - 1 - c)];
    right[r] = evaluateSkyscraperLine(buf, clues.right[r] ?? 0);
  }
  for (let c = 0; c < size; c++) {
    for (let r = 0; r < size; r++) buf[r] = board[r * size + c];
    top[c] = evaluateSkyscraperLine(buf, clues.top[c] ?? 0);
    for (let r = 0; r < size; r++) buf[r] = board[(size - 1 - r) * size + c];
    bottom[c] = evaluateSkyscraperLine(buf, clues.bottom[c] ?? 0);
  }

  return { top, bottom, left, right };
}

// ==================== SANDWICH EVALUATION ====================

export function computeSandwichSum(seq: readonly number[]): number {
  let p1 = -1;
  let p9 = -1;
  for (let i = 0; i < seq.length; i++) {
    if (seq[i] === 1) p1 = i;
    else if (seq[i] === 9) p9 = i;
  }
  if (p1 < 0 || p9 < 0) return -1;
  const lo = Math.min(p1, p9) + 1;
  const hi = Math.max(p1, p9) - 1;
  let sum = 0;
  for (let i = lo; i <= hi; i++) sum += seq[i];
  return sum;
}

export function evaluateSandwichLine(seq: readonly number[], clue: number): LineClueStatus {
  if (clue < 0) return 'neutral';
  const n = seq.length; // 9
  let p1 = -1;
  let p9 = -1;
  let usedMidMask9 = 0;
  for (let i = 0; i < n; i++) {
    const v = seq[i];
    if (v === 1) p1 = i;
    else if (v === 9) p9 = i;
    else if (v >= 2 && v <= 8) usedMidMask9 |= 1 << (v - 1);
  }

  if (p1 >= 0 && p9 >= 0) {
    const lo = Math.min(p1, p9) + 1;
    const hi = Math.max(p1, p9) - 1;
    let sum = 0;
    let empties = 0;
    for (let i = lo; i <= hi; i++) {
      if (seq[i] === 0) empties++;
      else sum += seq[i];
    }
    if (empties === 0) return sum === clue ? 'satisfied' : 'violated';
    const rem = clue - sum;
    if (rem <= 0) return 'violated';
    const availMid = SANDWICH_MID_MASK9 & ~usedMidMask9;
    const idx = availMid * 10 + empties;
    const minS = KILLER_MIN_SUM[idx];
    const maxS = KILLER_MAX_SUM[idx];
    if (rem < minS || rem > maxS) return 'violated';
    return 'neutral';
  }

  // If only one of 1 or 9 is placed, check if any empty slot can hold the other with feasible distance
  const anchor = p1 >= 0 ? p1 : p9;
  if (anchor >= 0) {
    for (let pos = 0; pos < n; pos++) {
      if (seq[pos] !== 0) continue;
      const k = Math.abs(pos - anchor) - 1;
      if (clue >= SANDWICH_MIN_K[k] && clue <= SANDWICH_MAX_K[k]) {
        // Quick sum feasibility on already-filled cells strictly between anchor and pos
        const lo = Math.min(anchor, pos) + 1;
        const hi = Math.max(anchor, pos) - 1;
        let sum = 0;
        let empties = 0;
        for (let i = lo; i <= hi; i++) {
          if (seq[i] === 0) empties++;
          else sum += seq[i];
        }
        if (empties === 0) {
          if (sum === clue) return 'neutral';
        } else {
          const rem = clue - sum;
          const availMid = SANDWICH_MID_MASK9 & ~usedMidMask9;
          const idx = availMid * 10 + empties;
          if (rem >= KILLER_MIN_SUM[idx] && rem <= KILLER_MAX_SUM[idx]) return 'neutral';
        }
      }
    }
    return 'violated';
  }

  return 'neutral';
}

export interface SandwichClueStatuses {
  top: LineClueStatus[];
  left: LineClueStatus[];
}

export function evaluateAllSandwichClues(
  board: readonly number[],
  clues: NonNullable<PuzzleConstraints['sandwich']>,
  size: number = 9
): SandwichClueStatuses {
  const top: LineClueStatus[] = new Array(size);
  const left: LineClueStatus[] = new Array(size);
  const buf = new Array<number>(size);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) buf[c] = board[r * size + c];
    left[r] = evaluateSandwichLine(buf, clues.left[r] ?? -1);
  }
  for (let c = 0; c < size; c++) {
    for (let r = 0; r < size; r++) buf[r] = board[r * size + c];
    top[c] = evaluateSandwichLine(buf, clues.top[c] ?? -1);
  }
  return { top, left };
}

// ==================== LITTLE KILLER DIAGONAL SUM EVALUATION ====================

export function evaluateLittleKillerClue(
  board: readonly number[],
  clue: NonNullable<PuzzleConstraints['littleKillers']>[number],
  maxDigit: number = 9
): LineClueStatus {
  let sum = 0;
  let empties = 0;
  for (let i = 0; i < clue.cells.length; i++) {
    const v = board[clue.cells[i]];
    if (v === 0) empties++;
    else sum += v;
  }
  if (empties === 0) return sum === clue.sum ? 'satisfied' : 'violated';
  if (sum + empties > clue.sum || sum + empties * maxDigit < clue.sum) return 'violated';
  return 'neutral';
}

export function evaluateAllLittleKillerClues(
  board: readonly number[],
  clues: NonNullable<PuzzleConstraints['littleKillers']>,
  maxDigit: number = 9
): LineClueStatus[] {
  return clues.map((c) => evaluateLittleKillerClue(board, c, maxDigit));
}

// ==================== LEGAL CANDIDATE MASK ====================

/**
 * Computes the bitmask of legal digits (bits 1..maxDigit) for empty active cell `cell`.
 */
export function getLegalMask(ctx: CompiledContext, board: readonly number[], cell: number): number {
  if (!ctx.activeMask[cell]) return 0;
  let mask = ctx.fullMask;
  const maxD = ctx.maxDigit;
  const size = ctx.size;

  // 1. Peer exclusion
  const peers = ctx.peers[cell];
  for (let i = 0; i < peers.length; i++) {
    const v = board[peers[i]];
    if (v !== 0) {
      mask &= ~(1 << v);
    }
  }
  if (mask === 0 || ctx.isPurePeer) return mask;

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
      if (need < 1 || need > maxD) return 0;
      mask &= 1 << need;
    } else {
      let filtered = 0;
      const full9 = (1 << maxD) - 1;
      for (let d = 1; d <= maxD; d++) {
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
          if (ov < maxD) allowed |= 1 << (ov + 1);
        } else {
          if (ov * 2 <= maxD) allowed |= 1 << (ov * 2);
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
      let hi = maxD - (path.length - 1 - pos);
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
      if (lo > hi || lo > maxD || hi < 1) return 0;
      mask &= RANGE_MASK[Math.max(1, lo)][Math.min(maxD, hi)];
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
      const hi = Math.min(maxD, filledSum + emptyCnt * maxD);
      if (lo > hi || lo > maxD || hi < 1) return 0;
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
        const lo = Math.max(1, bulbVal - filledSum - otherEmpty * maxD);
        const hi = Math.min(maxD, bulbVal - filledSum - otherEmpty);
        if (lo > hi || lo > maxD || hi < 1) return 0;
        mask &= RANGE_MASK[lo][hi];
      } else {
        const hi = Math.min(maxD, maxD - filledSum - otherEmpty);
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
          if (ov >= maxD) return 0;
          mask &= RANGE_MASK[ov + 1][maxD];
        } else {
          if (ov <= 1) return 0;
          mask &= RANGE_MASK[1][ov - 1];
        }
      } else {
        if (edge.mustBeGreater) {
          mask &= RANGE_MASK[2][maxD];
        } else {
          mask &= RANGE_MASK[1][maxD - 1];
        }
      }
      if (mask === 0) return 0;
    }
  }

  // 8. Skyscraper visibility clues
  const sky = ctx.constraints.skyscraper;
  if (sky) {
    const r = Math.floor(cell / size);
    const c = cell % size;
    const cLeft = sky.left[r] ?? 0;
    const cRight = sky.right[r] ?? 0;
    const cTop = sky.top[c] ?? 0;
    const cBottom = sky.bottom[c] ?? 0;

    const applyStaticBound = (clue: number, pos: number): void => {
      if (clue <= 0 || mask === 0) return;
      if (clue === 1 && pos === 0) {
        mask &= 1 << size;
        return;
      }
      if (clue === size) {
        mask &= 1 << (pos + 1);
        return;
      }
      const maxH = Math.min(size, size - clue + 1 + pos);
      mask &= RANGE_MASK[1][maxH];
    };

    applyStaticBound(cLeft, c);
    applyStaticBound(cRight, size - 1 - c);
    applyStaticBound(cTop, r);
    applyStaticBound(cBottom, size - 1 - r);
    if (mask === 0) return 0;

    if (cLeft > 0 || cRight > 0 || cTop > 0 || cBottom > 0) {
      const rowFwd = new Array<number>(size);
      const rowRev = new Array<number>(size);
      const colFwd = new Array<number>(size);
      const colRev = new Array<number>(size);

      if (cLeft > 0 || cRight > 0) {
        for (let k = 0; k < size; k++) {
          const v = board[r * size + k];
          rowFwd[k] = v;
          rowRev[size - 1 - k] = v;
        }
      }
      if (cTop > 0 || cBottom > 0) {
        for (let k = 0; k < size; k++) {
          const v = board[k * size + c];
          colFwd[k] = v;
          colRev[size - 1 - k] = v;
        }
      }

      let filtered = 0;
      let m = mask;
      while (m !== 0) {
        const bit = m & -m;
        m ^= bit;
        const d = 31 - Math.clz32(bit);
        let ok = true;
        if (cLeft > 0) {
          rowFwd[c] = d;
          if (evaluateSkyscraperLine(rowFwd, cLeft) === 'violated') ok = false;
        }
        if (ok && cRight > 0) {
          rowRev[size - 1 - c] = d;
          if (evaluateSkyscraperLine(rowRev, cRight) === 'violated') ok = false;
        }
        if (ok && cTop > 0) {
          colFwd[r] = d;
          if (evaluateSkyscraperLine(colFwd, cTop) === 'violated') ok = false;
        }
        if (ok && cBottom > 0) {
          colRev[size - 1 - r] = d;
          if (evaluateSkyscraperLine(colRev, cBottom) === 'violated') ok = false;
        }
        if (ok) filtered |= bit;
      }
      mask = filtered;
    }
  }

  // 9. Sandwich between-1-and-9 sum clues
  const sand = ctx.constraints.sandwich;
  if (sand) {
    const r = Math.floor(cell / size);
    const c = cell % size;
    const rowClue = sand.left[r] ?? -1;
    const colClue = sand.top[c] ?? -1;
    if (rowClue >= 0 || colClue >= 0) {
      const rowBuf = rowClue >= 0 ? Array.from({ length: size }, (_, k) => board[r * size + k]) : null;
      const colBuf = colClue >= 0 ? Array.from({ length: size }, (_, k) => board[k * size + c]) : null;
      let filtered = 0;
      let m = mask;
      while (m !== 0) {
        const bit = m & -m;
        m ^= bit;
        const d = 31 - Math.clz32(bit);
        let ok = true;
        if (rowBuf) {
          rowBuf[c] = d;
          if (evaluateSandwichLine(rowBuf, rowClue) === 'violated') ok = false;
        }
        if (ok && colBuf) {
          colBuf[r] = d;
          if (evaluateSandwichLine(colBuf, colClue) === 'violated') ok = false;
        }
        if (ok) filtered |= bit;
      }
      mask = filtered;
    }
  }

  // 10. Non-Consecutive orthogonal neighbors (|a - b| != 1)
  if (ctx.variant === 'nonconsecutive') {
    const orthos = ctx.orthoAdj[cell];
    for (let i = 0; i < orthos.length; i++) {
      const ov = board[orthos[i]];
      if (ov !== 0) {
        if (ov > 1) mask &= ~(1 << (ov - 1));
        if (ov < maxD) mask &= ~(1 << (ov + 1));
        if (mask === 0) return 0;
      }
    }
  }

  // 11. German Whispers (|a - b| >= 5 along green line; 5 can never sit on a whisper line)
  const wAdj = ctx.whisperAdj[cell];
  if (wAdj.length > 0) {
    mask &= ~(1 << 5);
    for (let i = 0; i < wAdj.length; i++) {
      const ov = board[wAdj[i]];
      if (ov !== 0) {
        if (ov <= 4) {
          const lo = ov + 5;
          if (lo > maxD) return 0;
          mask &= RANGE_MASK[lo][maxD];
        } else if (ov >= 6) {
          const hi = ov - 5;
          if (hi < 1) return 0;
          mask &= RANGE_MASK[1][hi];
        } else {
          return 0;
        }
        if (mask === 0) return 0;
      }
    }
  }

  // 12. Renban lines (distinct consecutive digits of length L)
  const renbans = ctx.constraints.renbans;
  const rList = ctx.renbanOf[cell];
  if (renbans && rList.length > 0) {
    for (let i = 0; i < rList.length; i++) {
      const line = renbans[rList[i]];
      const L = line.length;
      let minV = 99;
      let maxV = 0;
      for (let j = 0; j < L; j++) {
        const c2 = line[j];
        if (c2 === cell) continue;
        const v = board[c2];
        if (v !== 0) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
      if (maxV > 0) {
        const lo = Math.max(1, maxV - L + 1);
        const hi = Math.min(maxD, minV + L - 1);
        if (lo > hi) return 0;
        mask &= RANGE_MASK[lo][hi];
        if (mask === 0) return 0;
      }
    }
  }

  // 13. Palindrome lines (mirror partners must be equal)
  const mirrors = ctx.palindromeMirrors[cell];
  if (mirrors.length > 0) {
    for (let i = 0; i < mirrors.length; i++) {
      const m = mirrors[i];
      const mv = board[m];
      if (mv !== 0) {
        mask &= 1 << mv;
      } else {
        // Also exclude digits already used by mirror cell's peers
        const mPeers = ctx.peers[m];
        for (let p = 0; p < mPeers.length; p++) {
          const pv = board[mPeers[p]];
          if (pv !== 0) mask &= ~(1 << pv);
        }
      }
      if (mask === 0) return 0;
    }
  }

  // 14. XV marks (V = sum 5, X = sum 10)
  const xvList = ctx.xvAdj[cell];
  if (xvList.length > 0) {
    for (let i = 0; i < xvList.length; i++) {
      const edge = xvList[i];
      const ov = board[edge.other];
      if (ov !== 0) {
        const need = edge.targetSum - ov;
        if (need < 1 || need > maxD || need === ov) return 0;
        mask &= 1 << need;
      } else if (edge.targetSum === 5) {
        mask &= RANGE_MASK[1][4];
      } else {
        mask &= ~(1 << 5);
      }
      if (mask === 0) return 0;
    }
  }

  // 15. Quadruple intersection circles
  const quads = ctx.constraints.quadruples;
  const qList = ctx.quadOf[cell];
  if (quads && qList.length > 0) {
    for (let i = 0; i < qList.length; i++) {
      const q = quads[qList[i]];
      const qCells = [
        q.r * size + q.c,
        q.r * size + (q.c + 1),
        (q.r + 1) * size + q.c,
        (q.r + 1) * size + (q.c + 1),
      ];
      // Count required multiset vs already placed in other 3 cells
      const needCnt = new Int8Array(maxD + 1);
      for (let k = 0; k < q.digits.length; k++) needCnt[q.digits[k]]++;
      let otherEmpty = 0;
      for (let k = 0; k < 4; k++) {
        const qc = qCells[k];
        if (qc === cell) continue;
        const v = board[qc];
        if (v === 0) otherEmpty++;
        else if (needCnt[v] > 0) needCnt[v]--;
      }
      let remNeeded = 0;
      let neededMask = 0;
      for (let d = 1; d <= maxD; d++) {
        if (needCnt[d] > 0) {
          remNeeded += needCnt[d];
          neededMask |= 1 << d;
        }
      }
      if (remNeeded > otherEmpty + 1) return 0;
      if (remNeeded === otherEmpty + 1) {
        mask &= neededMask;
        if (mask === 0) return 0;
      }
    }
  }

  // 16. Little Killer diagonal sums (repeats allowed along diagonal)
  const lks = ctx.constraints.littleKillers;
  const lkList = ctx.littleKillerOf[cell];
  if (lks && lkList.length > 0) {
    for (let i = 0; i < lkList.length; i++) {
      const lk = lks[lkList[i]];
      let filledSum = 0;
      let otherEmpty = 0;
      for (let j = 0; j < lk.cells.length; j++) {
        const c2 = lk.cells[j];
        if (c2 === cell) continue;
        const v = board[c2];
        if (v !== 0) filledSum += v;
        else otherEmpty++;
      }
      const lo = Math.max(1, lk.sum - filledSum - otherEmpty * maxD);
      const hi = Math.min(maxD, lk.sum - filledSum - otherEmpty);
      if (lo > hi) return 0;
      mask &= RANGE_MASK[lo][hi];
      if (mask === 0) return 0;
    }
  }

  // 17. Dutch Whispers (|a - b| >= 4 along orange line)
  const dwAdj = ctx.dutchWhisperAdj[cell];
  if (dwAdj.length > 0) {
    for (let i = 0; i < dwAdj.length; i++) {
      const ov = board[dwAdj[i]];
      if (ov !== 0) {
        let allowed = 0;
        if (ov - 4 >= 1) allowed |= RANGE_MASK[1][ov - 4];
        if (ov + 4 <= maxD) allowed |= RANGE_MASK[ov + 4][maxD];
        mask &= allowed;
        if (mask === 0) return 0;
      }
    }
  }

  // 18. Nabner lines (any two cells on line differ by >= 2)
  const nabners = ctx.constraints.nabners;
  const nabList = ctx.nabnerOf[cell];
  if (nabners && nabList.length > 0) {
    for (let i = 0; i < nabList.length; i++) {
      const line = nabners[nabList[i]];
      for (let j = 0; j < line.length; j++) {
        const c2 = line[j];
        if (c2 === cell) continue;
        const ov = board[c2];
        if (ov !== 0) {
          mask &= ~(1 << ov);
          if (ov > 1) mask &= ~(1 << (ov - 1));
          if (ov < maxD) mask &= ~(1 << (ov + 1));
          if (mask === 0) return 0;
        }
      }
    }
  }

  // 19. Region Sum Lines (all box segments on line share identical sum)
  const rsList = ctx.regionSumOf[cell];
  if (rsList.length > 0) {
    for (let i = 0; i < rsList.length; i++) {
      const { lineIdx, segIdx } = rsList[i];
      const segs = ctx.regionSumSegs[lineIdx];
      let otherLo = 1;
      let otherHi = 45;
      for (let s = 0; s < segs.length; s++) {
        if (s === segIdx) continue;
        const seg = segs[s];
        let sum = 0;
        let empty = 0;
        let avail9 = 0x1ff;
        for (let k = 0; k < seg.length; k++) {
          const v = board[seg[k]];
          if (v !== 0) {
            sum += v;
            avail9 &= ~(1 << (v - 1));
          } else {
            empty++;
          }
        }
        const sMin = sum + KILLER_MIN_SUM[avail9 * 10 + empty];
        const sMax = sum + KILLER_MAX_SUM[avail9 * 10 + empty];
        if (sMin > otherLo) otherLo = sMin;
        if (sMax < otherHi) otherHi = sMax;
      }
      if (otherLo > otherHi) return 0;

      const mySeg = segs[segIdx];
      let mySum = 0;
      let myOtherEmpty = 0;
      let myAvail9 = 0x1ff;
      for (let k = 0; k < mySeg.length; k++) {
        const c2 = mySeg[k];
        if (c2 === cell) continue;
        const v = board[c2];
        if (v !== 0) {
          mySum += v;
          myAvail9 &= ~(1 << (v - 1));
        } else {
          myOtherEmpty++;
        }
      }
      let filtered = 0;
      let m = mask;
      while (m !== 0) {
        const bit = m & -m;
        m ^= bit;
        const d = 31 - Math.clz32(bit);
        const bit9 = 1 << (d - 1);
        if ((myAvail9 & bit9) === 0) continue;
        const remAvail = myAvail9 & ~bit9;
        const segMin = mySum + d + KILLER_MIN_SUM[remAvail * 10 + myOtherEmpty];
        const segMax = mySum + d + KILLER_MAX_SUM[remAvail * 10 + myOtherEmpty];
        if (segMin <= otherHi && segMax >= otherLo) {
          filtered |= bit;
        }
      }
      mask = filtered;
      if (mask === 0) return 0;
    }
  }

  // 20. Between Lines (interior strictly between endpoints)
  const btLines = ctx.constraints.betweenLines;
  const btList = ctx.betweenOf[cell];
  if (btLines && btList.length > 0) {
    for (let i = 0; i < btList.length; i++) {
      const { lineIdx, role } = btList[i];
      const line = btLines[lineIdx];
      const endA = line[0];
      const endB = line[line.length - 1];
      if (role === 'mid') {
        mask &= RANGE_MASK[2][maxD - 1];
        const va = board[endA];
        const vb = board[endB];
        if (va !== 0 && vb !== 0) {
          const lo = Math.min(va, vb) + 1;
          const hi = Math.max(va, vb) - 1;
          if (lo > hi) return 0;
          mask &= RANGE_MASK[lo][hi];
        } else {
          const ve = va !== 0 ? va : vb;
          if (ve !== 0) {
            mask &= ~(1 << ve);
            if (ve === 2) mask &= RANGE_MASK[3][maxD - 1];
            else if (ve === maxD - 1) mask &= RANGE_MASK[2][maxD - 2];
          }
        }
      } else {
        const otherEnd = role === 'endA' ? endB : endA;
        const vo = board[otherEnd];
        let minMid = 99;
        let maxMid = 0;
        for (let k = 1; k < line.length - 1; k++) {
          const mv = board[line[k]];
          if (mv !== 0) {
            if (mv < minMid) minMid = mv;
            if (mv > maxMid) maxMid = mv;
          }
        }
        if (vo !== 0) {
          if (maxMid > 0) {
            if (vo < minMid) {
              if (maxMid + 1 > maxD) return 0;
              mask &= RANGE_MASK[maxMid + 1][maxD];
            } else if (vo > maxMid) {
              if (minMid - 1 < 1) return 0;
              mask &= RANGE_MASK[1][minMid - 1];
            } else {
              return 0;
            }
          } else {
            let allowed = 0;
            if (vo - 2 >= 1) allowed |= RANGE_MASK[1][vo - 2];
            if (vo + 2 <= maxD) allowed |= RANGE_MASK[vo + 2][maxD];
            mask &= allowed;
          }
        } else if (maxMid > 0) {
          let allowed = 0;
          if (minMid - 1 >= 1) allowed |= RANGE_MASK[1][minMid - 1];
          if (maxMid + 1 <= maxD) allowed |= RANGE_MASK[maxMid + 1][maxD];
          mask &= allowed;
        }
      }
      if (mask === 0) return 0;
    }
  }

  // 21. Lockout Lines (endpoints differ by >= 4; interiors strictly outside [min, max])
  const loLines = ctx.constraints.lockoutLines;
  const loList = ctx.lockoutOf[cell];
  if (loLines && loList.length > 0) {
    for (let i = 0; i < loList.length; i++) {
      const { lineIdx, role } = loList[i];
      const line = loLines[lineIdx];
      const endA = line[0];
      const endB = line[line.length - 1];
      if (role === 'mid') {
        const va = board[endA];
        const vb = board[endB];
        if (va !== 0 && vb !== 0) {
          const lo = Math.min(va, vb);
          const hi = Math.max(va, vb);
          let allowed = 0;
          if (lo > 1) allowed |= RANGE_MASK[1][lo - 1];
          if (hi < maxD) allowed |= RANGE_MASK[hi + 1][maxD];
          mask &= allowed;
        } else {
          const ve = va !== 0 ? va : vb;
          if (ve !== 0) mask &= ~(1 << ve);
        }
      } else {
        const otherEnd = role === 'endA' ? endB : endA;
        const vo = board[otherEnd];
        const mids: number[] = [];
        for (let k = 1; k < line.length - 1; k++) {
          const mv = board[line[k]];
          if (mv !== 0) mids.push(mv);
        }
        let filtered = 0;
        let m = mask;
        while (m !== 0) {
          const bit = m & -m;
          m ^= bit;
          const d = 31 - Math.clz32(bit);
          let ok = false;
          if (vo !== 0) {
            const lo = Math.min(d, vo);
            const hi = Math.max(d, vo);
            if (hi - lo >= 4 && (lo > 1 || hi < maxD)) {
              ok = true;
              for (let k = 0; k < mids.length; k++) {
                if (mids[k] >= lo && mids[k] <= hi) {
                  ok = false;
                  break;
                }
              }
            }
          } else {
            for (let vb = 1; vb <= maxD; vb++) {
              const lo = Math.min(d, vb);
              const hi = Math.max(d, vb);
              if (hi - lo < 4 || (lo === 1 && hi === maxD)) continue;
              let good = true;
              for (let k = 0; k < mids.length; k++) {
                if (mids[k] >= lo && mids[k] <= hi) {
                  good = false;
                  break;
                }
              }
              if (good) {
                ok = true;
                break;
              }
            }
          }
          if (ok) filtered |= bit;
        }
        mask = filtered;
      }
      if (mask === 0) return 0;
    }
  }

  // 22. Entropic Lines (every 3 consecutive cells have distinct {1-3}, {4-6}, {7-9} buckets)
  const ePeers = ctx.entropicPeers[cell];
  if (ePeers.length > 0) {
    for (let i = 0; i < ePeers.length; i++) {
      const ov = board[ePeers[i]];
      if (ov !== 0) {
        mask &= ~ENTROPIC_MASKS[entropicBucket(ov)];
        if (mask === 0) return 0;
      }
    }
  }

  // 23. Modular Lines (every 3 consecutive cells have distinct mod-3 remainders)
  const mPeers = ctx.modularPeers[cell];
  if (mPeers.length > 0) {
    for (let i = 0; i < mPeers.length; i++) {
      const ov = board[mPeers[i]];
      if (ov !== 0) {
        mask &= ~MOD3_MASKS[ov % 3];
        if (mask === 0) return 0;
      }
    }
  }

  // 24. X-Sums outer 4-edge clues
  const xSums = ctx.constraints.xSums;
  if (xSums) {
    const r = Math.floor(cell / size);
    const c = cell % size;
    const cLeft = xSums.left[r] ?? 0;
    const cRight = xSums.right[r] ?? 0;
    const cTop = xSums.top[c] ?? 0;
    const cBottom = xSums.bottom[c] ?? 0;
    if (cLeft > 0 || cRight > 0 || cTop > 0 || cBottom > 0) {
      const rowFwd = cLeft > 0 ? Array.from({ length: size }, (_, k) => board[r * size + k]) : null;
      const rowRev = cRight > 0 ? Array.from({ length: size }, (_, k) => board[r * size + (size - 1 - k)]) : null;
      const colFwd = cTop > 0 ? Array.from({ length: size }, (_, k) => board[k * size + c]) : null;
      const colRev = cBottom > 0 ? Array.from({ length: size }, (_, k) => board[(size - 1 - k) * size + c]) : null;

      let filtered = 0;
      let m = mask;
      while (m !== 0) {
        const bit = m & -m;
        m ^= bit;
        const d = 31 - Math.clz32(bit);
        let ok = true;
        if (rowFwd) {
          rowFwd[c] = d;
          if (evaluateXSumLine(rowFwd, cLeft) === 'violated') ok = false;
        }
        if (ok && rowRev) {
          rowRev[size - 1 - c] = d;
          if (evaluateXSumLine(rowRev, cRight) === 'violated') ok = false;
        }
        if (ok && colFwd) {
          colFwd[r] = d;
          if (evaluateXSumLine(colFwd, cTop) === 'violated') ok = false;
        }
        if (ok && colRev) {
          colRev[size - 1 - r] = d;
          if (evaluateXSumLine(colRev, cBottom) === 'violated') ok = false;
        }
        if (ok) filtered |= bit;
      }
      mask = filtered;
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
 * Ultra-fast incremental peer-mask MRV backtracking solver for pure peer variants
 * (classic, mini4, mini6, mega12, twin, samurai, diagonal, jigsaw, windoku, disjoint, antiknight).
 */
function solvePurePeerFast(
  ctx: CompiledContext,
  initialBoard: readonly number[],
  limit: number,
  maxNodes: number,
  rng: Rng | undefined,
  captureSolution: boolean
): SolveResult {
  const board = initialBoard.slice();
  const cellCount = ctx.cellCount;
  const maxD = ctx.maxDigit;
  const stride = maxD + 1;
  const peerBlockCnt = new Uint8Array(cellCount * stride);
  const availMask = new Uint16Array(cellCount);

  const empties: number[] = [];
  for (let i = 0; i < ctx.activeIndices.length; i++) {
    const cell = ctx.activeIndices[i];
    availMask[cell] = ctx.fullMask;
  }

  for (let i = 0; i < ctx.activeIndices.length; i++) {
    const cell = ctx.activeIndices[i];
    const v = board[cell];
    if (v === 0) {
      empties.push(cell);
    } else {
      const bit = 1 << v;
      const peers = ctx.peers[cell];
      for (let p = 0; p < peers.length; p++) {
        const pc = peers[p];
        const off = pc * stride + v;
        if (peerBlockCnt[off]++ === 0) {
          availMask[pc] &= ~bit;
        }
      }
    }
  }

  let count = 0;
  let nodes = 0;
  let aborted = false;
  let firstSolution: number[] | undefined;

  function place(cell: number, d: number): void {
    board[cell] = d;
    const bit = 1 << d;
    const peers = ctx.peers[cell];
    for (let p = 0; p < peers.length; p++) {
      const pc = peers[p];
      const off = pc * stride + d;
      if (peerBlockCnt[off]++ === 0) {
        availMask[pc] &= ~bit;
      }
    }
  }

  function unplace(cell: number, d: number): void {
    board[cell] = 0;
    const bit = 1 << d;
    const peers = ctx.peers[cell];
    for (let p = 0; p < peers.length; p++) {
      const pc = peers[p];
      const off = pc * stride + d;
      if (--peerBlockCnt[off] === 0) {
        availMask[pc] |= bit;
      }
    }
  }

  function dfs(remaining: number): void {
    if (count >= limit || aborted) return;
    if (remaining === 0) {
      count++;
      if (captureSolution && !firstSolution) firstSolution = board.slice();
      return;
    }
    if (++nodes > maxNodes) {
      aborted = true;
      return;
    }

    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 100;

    for (let i = 0; i < empties.length; i++) {
      const cell = empties[i];
      if (board[cell] !== 0) continue;
      const m = availMask[cell];
      if (m === 0) return;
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
      const digits = maskToDigits(bestMask, maxD);
      rng.shuffle(digits);
      for (let i = 0; i < digits.length; i++) {
        const d = digits[i];
        place(bestIdx, d);
        dfs(remaining - 1);
        unplace(bestIdx, d);
        if (count >= limit || aborted) return;
      }
    } else {
      let m = bestMask;
      while (m !== 0) {
        const bit = m & -m;
        m ^= bit;
        const d = 31 - Math.clz32(bit);
        place(bestIdx, d);
        dfs(remaining - 1);
        unplace(bestIdx, d);
        if (count >= limit || aborted) return;
      }
    }
  }

  dfs(empties.length);
  return { count, nodes, aborted, solution: firstSolution };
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

  if (ctx.isPurePeer) {
    return solvePurePeerFast(ctx, initialBoard, limit, maxNodes, rng, captureSolution);
  }

  const board = initialBoard.slice();
  const maxD = ctx.maxDigit;

  const empties: number[] = [];
  for (let i = 0; i < ctx.activeIndices.length; i++) {
    const cell = ctx.activeIndices[i];
    if (board[cell] === 0) empties.push(cell);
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

    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 100;

    for (let i = 0; i < empties.length; i++) {
      const cell = empties[i];
      if (board[cell] !== 0) continue;
      const m = getLegalMask(ctx, board, cell);
      if (m === 0) return;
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
      const digits = maskToDigits(bestMask, maxD);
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
  size: GridSize,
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
 * Returns the set of active cell indices that currently violate rules on a partially or fully filled board.
 */
export function findRuleConflicts(ctx: CompiledContext, board: readonly number[]): Set<number> {
  const conflicts = new Set<number>();
  const size = ctx.size;
  const maxD = ctx.maxDigit;

  // 1. Peer duplicate checks
  for (let idx = 0; idx < ctx.activeIndices.length; idx++) {
    const i = ctx.activeIndices[idx];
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
        if (vi < i + 1 || vi > maxD - (path.length - 1 - i)) {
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
      } else if (sum + emptyStem > maxD) {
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

  // 8. Skyscraper visibility violations
  if (ctx.constraints.skyscraper) {
    const statuses = evaluateAllSkyscraperClues(board, ctx.constraints.skyscraper, size);
    for (let r = 0; r < size; r++) {
      if (statuses.left[r] === 'violated' || statuses.right[r] === 'violated') {
        for (let c = 0; c < size; c++) {
          if (board[r * size + c] !== 0) conflicts.add(r * size + c);
        }
      }
    }
    for (let c = 0; c < size; c++) {
      if (statuses.top[c] === 'violated' || statuses.bottom[c] === 'violated') {
        for (let r = 0; r < size; r++) {
          if (board[r * size + c] !== 0) conflicts.add(r * size + c);
        }
      }
    }
  }

  // 9. Sandwich violations
  if (ctx.constraints.sandwich) {
    const statuses = evaluateAllSandwichClues(board, ctx.constraints.sandwich, size);
    for (let r = 0; r < size; r++) {
      if (statuses.left[r] === 'violated') {
        for (let c = 0; c < size; c++) {
          if (board[r * size + c] !== 0) conflicts.add(r * size + c);
        }
      }
    }
    for (let c = 0; c < size; c++) {
      if (statuses.top[c] === 'violated') {
        for (let r = 0; r < size; r++) {
          if (board[r * size + c] !== 0) conflicts.add(r * size + c);
        }
      }
    }
  }

  // 10. Non-Consecutive violations
  if (ctx.variant === 'nonconsecutive') {
    for (let i = 0; i < ctx.cellCount; i++) {
      const va = board[i];
      if (va === 0) continue;
      for (const nb of ctx.orthoAdj[i]) {
        const vb = board[nb];
        if (vb !== 0 && Math.abs(va - vb) === 1) {
          conflicts.add(i);
          conflicts.add(nb);
        }
      }
    }
  }

  // 11. German Whispers violations
  if (ctx.constraints.whispers) {
    for (const path of ctx.constraints.whispers) {
      for (let i = 0; i < path.length; i++) {
        const va = board[path[i]];
        if (va === 5) conflicts.add(path[i]);
        if (i + 1 < path.length) {
          const vb = board[path[i + 1]];
          if (va !== 0 && vb !== 0 && Math.abs(va - vb) < 5) {
            conflicts.add(path[i]);
            conflicts.add(path[i + 1]);
          }
        }
      }
    }
  }

  // 12. Renban violations
  if (ctx.constraints.renbans) {
    for (const line of ctx.constraints.renbans) {
      const L = line.length;
      let minV = 99;
      let maxV = 0;
      for (const c of line) {
        const v = board[c];
        if (v !== 0) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
      if (maxV > 0 && maxV - minV >= L) {
        for (const c of line) {
          if (board[c] !== 0) conflicts.add(c);
        }
      }
    }
  }

  // 13. Palindrome violations
  if (ctx.constraints.palindromes) {
    for (const path of ctx.constraints.palindromes) {
      const len = path.length;
      for (let i = 0; i < Math.floor(len / 2); i++) {
        const a = path[i];
        const b = path[len - 1 - i];
        if (board[a] !== 0 && board[b] !== 0 && board[a] !== board[b]) {
          conflicts.add(a);
          conflicts.add(b);
        }
      }
    }
  }

  // 14. XV marks violations
  if (ctx.constraints.xvMarks) {
    for (const xv of ctx.constraints.xvMarks) {
      const va = board[xv.a];
      const vb = board[xv.b];
      if (va !== 0 && vb !== 0) {
        const target = xv.kind === 'V' ? 5 : 10;
        if (va + vb !== target) {
          conflicts.add(xv.a);
          conflicts.add(xv.b);
        }
      }
    }
  }

  // 15. Quadruple violations
  if (ctx.constraints.quadruples) {
    for (const q of ctx.constraints.quadruples) {
      const qCells = [
        q.r * size + q.c,
        q.r * size + (q.c + 1),
        (q.r + 1) * size + q.c,
        (q.r + 1) * size + (q.c + 1),
      ];
      const needCnt = new Int8Array(maxD + 1);
      for (const d of q.digits) needCnt[d]++;
      let empties = 0;
      for (const qc of qCells) {
        const v = board[qc];
        if (v === 0) empties++;
        else if (needCnt[v] > 0) needCnt[v]--;
      }
      let remNeeded = 0;
      for (let d = 1; d <= maxD; d++) remNeeded += needCnt[d];
      if (remNeeded > empties) {
        for (const qc of qCells) {
          if (board[qc] !== 0) conflicts.add(qc);
        }
      }
    }
  }

  // 16. Little Killer violations
  if (ctx.constraints.littleKillers) {
    for (const lk of ctx.constraints.littleKillers) {
      if (evaluateLittleKillerClue(board, lk, maxD) === 'violated') {
        for (const c of lk.cells) {
          if (board[c] !== 0) conflicts.add(c);
        }
      }
    }
  }

  // 17. Fortress violations (fortress cell must be strictly > orthogonal plain neighbor)
  if (ctx.constraints.fortressMask) {
    const fm = ctx.constraints.fortressMask;
    for (let i = 0; i < ctx.cellCount; i++) {
      if (fm[i] !== 1) continue;
      const vf = board[i];
      if (vf === 0) continue;
      for (const nb of ctx.orthoAdj[i]) {
        if (fm[nb] === 0 && board[nb] !== 0 && vf <= board[nb]) {
          conflicts.add(i);
          conflicts.add(nb);
        }
      }
    }
  }

  // 18. Dutch Whispers violations (|a - b| >= 4)
  if (ctx.constraints.dutchWhispers) {
    for (const path of ctx.constraints.dutchWhispers) {
      for (let i = 0; i + 1 < path.length; i++) {
        const va = board[path[i]];
        const vb = board[path[i + 1]];
        if (va !== 0 && vb !== 0 && Math.abs(va - vb) < 4) {
          conflicts.add(path[i]);
          conflicts.add(path[i + 1]);
        }
      }
    }
  }

  // 19. Nabner violations (any two cells on line differ by >= 2)
  if (ctx.constraints.nabners) {
    for (const line of ctx.constraints.nabners) {
      for (let i = 0; i < line.length; i++) {
        const va = board[line[i]];
        if (va === 0) continue;
        for (let j = i + 1; j < line.length; j++) {
          const vb = board[line[j]];
          if (vb !== 0 && Math.abs(va - vb) < 2) {
            conflicts.add(line[i]);
            conflicts.add(line[j]);
          }
        }
      }
    }
  }

  // 20. Region Sum Lines violations
  if (ctx.regionSumSegs.length > 0) {
    for (const segs of ctx.regionSumSegs) {
      let loT = 1;
      let hiT = 45;
      for (const seg of segs) {
        let sum = 0;
        let empty = 0;
        let avail9 = 0x1ff;
        for (const c of seg) {
          const v = board[c];
          if (v !== 0) {
            sum += v;
            avail9 &= ~(1 << (v - 1));
          } else {
            empty++;
          }
        }
        const sMin = sum + KILLER_MIN_SUM[avail9 * 10 + empty];
        const sMax = sum + KILLER_MAX_SUM[avail9 * 10 + empty];
        if (sMin > loT) loT = sMin;
        if (sMax < hiT) hiT = sMax;
      }
      if (loT > hiT) {
        for (const seg of segs) {
          for (const c of seg) {
            if (board[c] !== 0) conflicts.add(c);
          }
        }
      }
    }
  }

  // 21. Between Lines violations
  if (ctx.constraints.betweenLines) {
    for (const line of ctx.constraints.betweenLines) {
      if (line.length < 3) continue;
      const endA = line[0];
      const endB = line[line.length - 1];
      const va = board[endA];
      const vb = board[endB];
      for (let k = 1; k < line.length - 1; k++) {
        const vm = board[line[k]];
        if (vm === 1 || vm === maxD) conflicts.add(line[k]);
      }
      if (va !== 0 && vb !== 0) {
        const lo = Math.min(va, vb);
        const hi = Math.max(va, vb);
        if (hi - lo < 2) {
          conflicts.add(endA);
          conflicts.add(endB);
        }
        for (let k = 1; k < line.length - 1; k++) {
          const vm = board[line[k]];
          if (vm !== 0 && (vm <= lo || vm >= hi)) {
            conflicts.add(endA);
            conflicts.add(endB);
            conflicts.add(line[k]);
          }
        }
      } else {
        const veIdx = va !== 0 ? endA : vb !== 0 ? endB : -1;
        if (veIdx >= 0) {
          const ve = board[veIdx];
          let minM = 99;
          let maxM = 0;
          for (let k = 1; k < line.length - 1; k++) {
            const vm = board[line[k]];
            if (vm !== 0) {
              if (vm < minM) minM = vm;
              if (vm > maxM) maxM = vm;
            }
          }
          if (maxM > 0 && ve >= minM && ve <= maxM) {
            conflicts.add(veIdx);
            for (let k = 1; k < line.length - 1; k++) {
              if (board[line[k]] !== 0) conflicts.add(line[k]);
            }
          }
        }
      }
    }
  }

  // 22. Lockout Lines violations
  if (ctx.constraints.lockoutLines) {
    for (const line of ctx.constraints.lockoutLines) {
      if (line.length < 3) continue;
      const endA = line[0];
      const endB = line[line.length - 1];
      const va = board[endA];
      const vb = board[endB];
      if (va !== 0 && vb !== 0) {
        const lo = Math.min(va, vb);
        const hi = Math.max(va, vb);
        if (hi - lo < 4 || (lo === 1 && hi === maxD)) {
          conflicts.add(endA);
          conflicts.add(endB);
        }
        for (let k = 1; k < line.length - 1; k++) {
          const vm = board[line[k]];
          if (vm !== 0 && vm >= lo && vm <= hi) {
            conflicts.add(endA);
            conflicts.add(endB);
            conflicts.add(line[k]);
          }
        }
      } else {
        const veIdx = va !== 0 ? endA : vb !== 0 ? endB : -1;
        if (veIdx >= 0) {
          const ve = board[veIdx];
          for (let k = 1; k < line.length - 1; k++) {
            if (board[line[k]] === ve) {
              conflicts.add(veIdx);
              conflicts.add(line[k]);
            }
          }
        }
      }
    }
  }

  // 23. Entropic Lines violations
  if (ctx.constraints.entropicLines) {
    for (const line of ctx.constraints.entropicLines) {
      for (let i = 0; i < line.length; i++) {
        const va = board[line[i]];
        if (va === 0) continue;
        for (let d = 1; d <= 2 && i + d < line.length; d++) {
          const vb = board[line[i + d]];
          if (vb !== 0 && entropicBucket(va) === entropicBucket(vb)) {
            conflicts.add(line[i]);
            conflicts.add(line[i + d]);
          }
        }
      }
    }
  }

  // 24. Modular Lines violations
  if (ctx.constraints.modularLines) {
    for (const line of ctx.constraints.modularLines) {
      for (let i = 0; i < line.length; i++) {
        const va = board[line[i]];
        if (va === 0) continue;
        for (let d = 1; d <= 2 && i + d < line.length; d++) {
          const vb = board[line[i + d]];
          if (vb !== 0 && va % 3 === vb % 3) {
            conflicts.add(line[i]);
            conflicts.add(line[i + d]);
          }
        }
      }
    }
  }

  // 25. X-Sums violations
  if (ctx.constraints.xSums) {
    const statuses = evaluateAllXSumClues(board, ctx.constraints.xSums, size);
    for (let r = 0; r < size; r++) {
      if (statuses.left[r] === 'violated' || statuses.right[r] === 'violated') {
        for (let c = 0; c < size; c++) {
          if (board[r * size + c] !== 0) conflicts.add(r * size + c);
        }
      }
    }
    for (let c = 0; c < size; c++) {
      if (statuses.top[c] === 'violated' || statuses.bottom[c] === 'violated') {
        for (let r = 0; r < size; r++) {
          if (board[r * size + c] !== 0) conflicts.add(r * size + c);
        }
      }
    }
  }

  return conflicts;
}

/**
 * Independent full-board validator verifying all active cells hold 1..maxDigit and every constraint holds.
 */
export function validateCompletedBoard(
  board: readonly number[],
  variant: VariantId,
  size: GridSize,
  constraints: PuzzleConstraints = {}
): { valid: boolean; reason?: string } {
  const ctx = compileContext(variant, size, constraints);
  if (board.length !== ctx.cellCount) {
    return { valid: false, reason: 'Invalid board length' };
  }
  for (let i = 0; i < ctx.cellCount; i++) {
    if (!ctx.activeMask[i]) {
      if (board[i] !== 0) return { valid: false, reason: `Void cell ${i} must be 0` };
      continue;
    }
    if (board[i] < 1 || board[i] > ctx.maxDigit) {
      return { valid: false, reason: `Cell ${i} has invalid value ${board[i]}` };
    }
  }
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
  if (!ctx.activeMask[cell]) return { standardPeers, variantPeers };

  const size = ctx.size;
  const r = Math.floor(cell / size);
  const c = cell % size;

  if (ctx.isComposite) {
    for (const p of ctx.peers[cell]) standardPeers.add(p);
    return { standardPeers, variantPeers };
  }

  for (let k = 0; k < size; k++) {
    standardPeers.add(r * size + k);
    standardPeers.add(k * size + c);
  }
  if (ctx.regionOf[cell] >= 0) {
    for (const rc of ctx.regions[ctx.regionOf[cell]]) {
      standardPeers.add(rc);
    }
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
  } else if (ctx.variant === 'disjoint') {
    const gid = getDisjointGroupIndex(cell);
    for (const dc of DISJOINT_GROUPS[gid]) variantPeers.add(dc);
  } else if (ctx.variant === 'antiknight') {
    for (const kc of getKnightCells(cell, size)) variantPeers.add(kc);
  } else if (ctx.variant === 'antiking') {
    for (const dc of getKingDiagCells(cell, size)) variantPeers.add(dc);
  } else if (ctx.variant === 'nonconsecutive') {
    for (const oc of ctx.orthoAdj[cell]) variantPeers.add(oc);
  } else if (ctx.variant === 'killer' && ctx.cageOf[cell] >= 0 && ctx.constraints.killerCages) {
    for (const cc of ctx.constraints.killerCages[ctx.cageOf[cell]].cells) variantPeers.add(cc);
  } else if (ctx.variant === 'thermo' && ctx.constraints.thermos) {
    for (const { thermoIdx } of ctx.thermoOf[cell]) {
      for (const tc of ctx.constraints.thermos[thermoIdx]) variantPeers.add(tc);
    }
  } else if (ctx.variant === 'whisper' && ctx.constraints.whispers) {
    for (const path of ctx.constraints.whispers) {
      if (path.includes(cell)) for (const wc of path) variantPeers.add(wc);
    }
  } else if (ctx.variant === 'renban' && ctx.constraints.renbans) {
    for (const rIdx of ctx.renbanOf[cell]) {
      for (const rc of ctx.constraints.renbans[rIdx]) variantPeers.add(rc);
    }
  } else if (ctx.variant === 'palindrome' && ctx.constraints.palindromes) {
    for (const path of ctx.constraints.palindromes) {
      if (path.includes(cell)) for (const pc of path) variantPeers.add(pc);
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
  } else if (ctx.variant === 'kropki' || ctx.variant === 'fog') {
    for (const edge of ctx.kropkiAdj[cell]) variantPeers.add(edge.other);
  } else if (ctx.variant === 'xv') {
    for (const edge of ctx.xvAdj[cell]) variantPeers.add(edge.other);
  } else if (ctx.variant === 'quadruple' && ctx.constraints.quadruples) {
    for (const qIdx of ctx.quadOf[cell]) {
      const q = ctx.constraints.quadruples[qIdx];
      variantPeers.add(q.r * size + q.c);
      variantPeers.add(q.r * size + (q.c + 1));
      variantPeers.add((q.r + 1) * size + q.c);
      variantPeers.add((q.r + 1) * size + (q.c + 1));
    }
  } else if (ctx.variant === 'littlekiller' && ctx.constraints.littleKillers) {
    for (const lkIdx of ctx.littleKillerOf[cell]) {
      for (const lc of ctx.constraints.littleKillers[lkIdx].cells) variantPeers.add(lc);
    }
  } else if (ctx.variant === 'greater' || ctx.variant === 'fortress') {
    for (const edge of ctx.greaterAdj[cell]) variantPeers.add(edge.other);
  } else if (ctx.variant === 'dutchwhisper' && ctx.constraints.dutchWhispers) {
    for (const path of ctx.constraints.dutchWhispers) {
      if (path.includes(cell)) for (const pc of path) variantPeers.add(pc);
    }
  } else if (ctx.variant === 'nabner' && ctx.constraints.nabners) {
    for (const nIdx of ctx.nabnerOf[cell]) {
      for (const nc of ctx.constraints.nabners[nIdx]) variantPeers.add(nc);
    }
  } else if (ctx.variant === 'regionsum' && ctx.constraints.regionSumLines) {
    for (const { lineIdx } of ctx.regionSumOf[cell]) {
      for (const rc of ctx.constraints.regionSumLines[lineIdx]) variantPeers.add(rc);
    }
  } else if (ctx.variant === 'between' && ctx.constraints.betweenLines) {
    for (const { lineIdx } of ctx.betweenOf[cell]) {
      for (const bc of ctx.constraints.betweenLines[lineIdx]) variantPeers.add(bc);
    }
  } else if (ctx.variant === 'lockout' && ctx.constraints.lockoutLines) {
    for (const { lineIdx } of ctx.lockoutOf[cell]) {
      for (const lc of ctx.constraints.lockoutLines[lineIdx]) variantPeers.add(lc);
    }
  } else if (ctx.variant === 'entropic') {
    for (const ec of ctx.entropicPeers[cell]) variantPeers.add(ec);
  } else if (ctx.variant === 'modular') {
    for (const mc of ctx.modularPeers[cell]) variantPeers.add(mc);
  }

  variantPeers.delete(cell);
  return { standardPeers, variantPeers };
}

// ==================== X-SUMS EVALUATION ====================

export function computeXSum(seq: readonly number[]): number {
  const x = seq[0];
  if (x < 1 || x > seq.length) return 0;
  let sum = 0;
  for (let i = 0; i < x; i++) sum += seq[i];
  return sum;
}

export function evaluateXSumLine(seq: readonly number[], clue: number): LineClueStatus {
  if (clue <= 0) return 'neutral';
  const n = seq.length;
  const first = seq[0];

  const checkForX = (x: number): 'satisfied' | 'possible' | 'impossible' => {
    if (x < 1 || x > n) return 'impossible';
    let sum = x;
    let empty = 0;
    let avail9 = 0x1ff & ~(1 << (x - 1));
    for (let i = 1; i < x; i++) {
      const v = seq[i];
      if (v !== 0) {
        if (v === x) return 'impossible';
        const bit = 1 << (v - 1);
        if ((avail9 & bit) === 0) return 'impossible';
        avail9 &= ~bit;
        sum += v;
      } else {
        empty++;
      }
    }
    if (empty === 0) return sum === clue ? 'satisfied' : 'impossible';
    const minAdd = KILLER_MIN_SUM[avail9 * 10 + empty];
    const maxAdd = KILLER_MAX_SUM[avail9 * 10 + empty];
    if (clue < sum + minAdd || clue > sum + maxAdd) return 'impossible';
    return 'possible';
  };

  if (first !== 0) {
    const res = checkForX(first);
    if (res === 'satisfied') return 'satisfied';
    if (res === 'impossible') return 'violated';
    return 'neutral';
  }

  // First cell empty: check if ANY digit x not already present in seq[1..n-1] can work
  let usedTail = 0;
  for (let i = 1; i < n; i++) {
    if (seq[i] !== 0) usedTail |= 1 << seq[i];
  }
  for (let x = 1; x <= n; x++) {
    if (usedTail & (1 << x)) continue;
    if (checkForX(x) !== 'impossible') return 'neutral';
  }
  return 'violated';
}

export function evaluateAllXSumClues(
  board: readonly number[],
  xSums: { top: number[]; bottom: number[]; left: number[]; right: number[] },
  size: number
): {
  top: LineClueStatus[];
  bottom: LineClueStatus[];
  left: LineClueStatus[];
  right: LineClueStatus[];
} {
  const top: LineClueStatus[] = new Array(size);
  const bottom: LineClueStatus[] = new Array(size);
  const left: LineClueStatus[] = new Array(size);
  const right: LineClueStatus[] = new Array(size);
  const buf = new Array<number>(size);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) buf[c] = board[r * size + c];
    left[r] = evaluateXSumLine(buf, xSums.left[r] ?? 0);
    for (let c = 0; c < size; c++) buf[c] = board[r * size + (size - 1 - c)];
    right[r] = evaluateXSumLine(buf, xSums.right[r] ?? 0);
  }
  for (let c = 0; c < size; c++) {
    for (let r = 0; r < size; r++) buf[r] = board[r * size + c];
    top[c] = evaluateXSumLine(buf, xSums.top[c] ?? 0);
    for (let r = 0; r < size; r++) buf[r] = board[(size - 1 - r) * size + c];
    bottom[c] = evaluateXSumLine(buf, xSums.bottom[c] ?? 0);
  }
  return { top, bottom, left, right };
}

/**
 * Computes which cells are revealed in Fog of War ('fog') mode.
 * Every given cell AND every correctly placed cell illuminates its 3x3 Chebyshev neighborhood (dist <= 1).
 */
export function computeFogRevealed(
  puzzle: Pick<PuzzleData, 'size' | 'givens' | 'solution'>,
  values: readonly number[]
): Uint8Array {
  const n = puzzle.size;
  const rev = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const isLight =
      puzzle.givens[i] !== 0 || (values[i] !== 0 && values[i] === puzzle.solution[i]);
    if (!isLight) continue;
    const r = Math.floor(i / n);
    const c = i % n;
    for (let dr = -1; dr <= 1; dr++) {
      const nr = r + dr;
      if (nr < 0 || nr >= n) continue;
      for (let dc = -1; dc <= 1; dc++) {
        const nc = c + dc;
        if (nc < 0 || nc >= n) continue;
        rev[nr * n + nc] = 1;
      }
    }
  }
  return rev;
}
