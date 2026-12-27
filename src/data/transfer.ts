import type {
  BoardSnapshot,
  BookmarkSnapshot,
  CellMark,
  ChainLink,
  DailyRecord,
  Difficulty,
  DrawInkColor,
  EdgeWall,
  ErrorCheckMode,
  GameSession,
  GridSize,
  JointNoteItem,
  MaxDigit,
  PersistedStore,
  PuzzleConstraints,
  PuzzleData,
  QuickMarkSymbol,
  RecordEntry,
  ToolPanelId,
  UserPreferences,
  VariantId,
} from '../core/types.ts';
import { APP_VERSION, VARIANT_MAP } from '../core/variants.ts';
import { generateDeterministicBase, getVariantGridSpec } from '../core/generator.ts';
import { hashStringFNV1a } from '../core/prng.ts';
import {
  ALL_TOOL_PANEL_IDS,
  createDefaultPreferences,
  createDefaultToolPanels,
  createEmptyStore,
  primaryColorFromMask,
  sanitizeStore,
} from './storage.ts';

export const SAVE_CODE_PREFIX = 'OMNI1:';
export const SAVE_CODE_V2_PREFIX = 'OMNI2:';

const INK_COLORS: readonly DrawInkColor[] = ['red', 'blue', 'green', 'amber'];
const LINK_KINDS: readonly ChainLink['kind'][] = [
  'solid-arrow',
  'dashed-arrow',
  'solid-link',
  'dashed-link',
];
const MARK_SYMBOLS: readonly QuickMarkSymbol[] = [
  'circle',
  'cross',
  'box',
  'diamond',
  'slash',
  'star',
];

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    for (let j = 0; j < sub.length; j++) {
      binary += String.fromCharCode(sub[j]);
    }
  }
  const b64 = btoa(binary);
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function utf8ToBase64Url(str: string): string {
  return bytesToBase64Url(new TextEncoder().encode(str));
}

function base64UrlToUtf8(b64url: string): string {
  return new TextDecoder().decode(base64UrlToBytes(b64url));
}

function fnv1aHex(str: string): string {
  return hashStringFNV1a(str).toString(16).padStart(8, '0');
}

function supportsDeflateRaw(): boolean {
  return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
}

async function runByteStream(
  input: Uint8Array,
  stream: CompressionStream | DecompressionStream
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const writePromise = writer.write(input as unknown as BufferSource).then(() => writer.close());
  const readPromise = new Response(stream.readable).arrayBuffer();
  const [buf] = await Promise.all([readPromise, writePromise]);
  return new Uint8Array(buf);
}

async function deflateRaw(input: Uint8Array): Promise<Uint8Array> {
  return runByteStream(input, new CompressionStream('deflate-raw'));
}

async function inflateRaw(input: Uint8Array): Promise<Uint8Array> {
  return runByteStream(input, new DecompressionStream('deflate-raw'));
}

function encodeDigits(arr: readonly number[]): string {
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    out += (arr[i] & 0xf).toString(16);
  }
  return out;
}

function decodeDigits(str: string, expectedLen: number): number[] {
  const out = new Array<number>(expectedLen).fill(0);
  const n = Math.min(expectedLen, str.length);
  for (let i = 0; i < n; i++) {
    const v = parseInt(str[i], 16);
    out[i] = Number.isFinite(v) ? v : 0;
  }
  return out;
}

function packGivensMask(givens: readonly number[], activeCells?: readonly boolean[]): string {
  const activeIndices: number[] = [];
  for (let i = 0; i < givens.length; i++) {
    if (!activeCells || activeCells[i]) activeIndices.push(i);
  }
  const bytes = new Uint8Array(Math.ceil(activeIndices.length / 8));
  for (let k = 0; k < activeIndices.length; k++) {
    if (givens[activeIndices[k]] !== 0) {
      bytes[k >> 3] |= 1 << (k & 7);
    }
  }
  return bytesToBase64Url(bytes);
}

function unpackGivensMask(
  gm: string,
  solution: readonly number[],
  activeCells?: readonly boolean[]
): number[] {
  const bytes = base64UrlToBytes(gm);
  const givens = new Array<number>(solution.length).fill(0);
  let k = 0;
  for (let i = 0; i < solution.length; i++) {
    if (activeCells && !activeCells[i]) continue;
    if ((bytes[k >> 3] & (1 << (k & 7))) !== 0) {
      givens[i] = solution[i];
    }
    k++;
  }
  return givens;
}

function canReconstructFromSeed(puzzle: PuzzleData): boolean {
  if (puzzle.seed === undefined || puzzle.seed === null || puzzle.seed === '') return false;
  if (!VARIANT_MAP[puzzle.variant]) return false;
  try {
    const base = generateDeterministicBase(puzzle.variant, puzzle.difficulty, puzzle.seed);
    if (base.size !== puzzle.size) return false;
    const expectedMax = puzzle.maxDigit ?? (puzzle.size === 4 || puzzle.size === 6 || puzzle.size === 12 ? puzzle.size : 9);
    if (base.maxDigit !== expectedMax) return false;
    if (base.solution.length !== puzzle.solution.length || puzzle.givens.length !== base.solution.length) {
      return false;
    }
    for (let i = 0; i < base.solution.length; i++) {
      if (base.solution[i] !== puzzle.solution[i]) return false;
      const isActive = !base.activeCells || base.activeCells[i];
      if (!isActive) {
        if (puzzle.givens[i] !== 0 || puzzle.solution[i] !== 0) return false;
      } else if (puzzle.givens[i] !== 0 && puzzle.givens[i] !== puzzle.solution[i]) {
        return false;
      }
    }
    return JSON.stringify(base.constraints) === JSON.stringify(puzzle.constraints);
  } catch {
    return false;
  }
}

/**
 * Returns true if a non-completed session has zero user interaction (digits, notes, colors, marks, links, margin notes, bookmark).
 * Untouched empty sessions are omitted from compact OMNI2: save codes.
 */
export function isUntouchedEmptySession(s: GameSession): boolean {
  if (s.completed) return false;
  const givens = s.puzzle.givens;
  for (let i = 0; i < givens.length; i++) {
    if (s.values[i] !== givens[i]) return false;
    if (s.centerNotes[i] !== 0) return false;
    if (s.cornerNotes[i] !== 0) return false;
    if ((s.colorMasks?.[i] ?? 0) !== 0) return false;
    if (s.colors[i] !== 0) return false;
  }
  if (Object.keys(s.candidateColors ?? {}).length > 0) return false;
  if ((s.links?.length ?? 0) > 0) return false;
  if ((s.edgeWalls?.length ?? 0) > 0) return false;
  if (Object.keys(s.jointNotes ?? {}).length > 0) return false;
  if (Object.keys(s.cellMarks ?? {}).length > 0) return false;
  if (Object.keys(s.killerEliminated ?? {}).length > 0) return false;
  if (Object.keys(s.edgeScratchNotes ?? {}).length > 0) return false;
  if (s.topNotes?.some((t) => t.length > 0)) return false;
  if (s.bottomNotes?.some((t) => t.length > 0)) return false;
  if (s.leftNotes?.some((t) => t.length > 0)) return false;
  if (s.rightNotes?.some((t) => t.length > 0)) return false;
  if (s.bookmark) return false;
  if (s.scratchpadText && s.scratchpadText.length > 0) return false;
  return true;
}

interface SlimPuzzleSeedV2 {
  id: string;
  v: VariantId;
  d: Difficulty;
  s: string | number;
  gm: string;
  dd?: string;
  ca?: number;
}

interface SlimPuzzleInlineV2 {
  id: string;
  v: VariantId;
  d: Difficulty;
  sz: GridSize;
  md?: MaxDigit;
  g: string;
  sol: string;
  c?: PuzzleConstraints;
  dd?: string;
  ca?: number;
}

type SlimPuzzleV2 = SlimPuzzleSeedV2 | SlimPuzzleInlineV2;

interface SlimBoardLayersV2 {
  val?: [number, number][];
  cn?: [number, number][];
  kn?: [number, number][];
  cm?: [number, number][];
  cc?: Record<string, number>;
  lk?: [number, number, number, number][];
  ew?: [number, number, number][];
  jn?: Record<string, [string, number]>;
  mk?: [number, number, number][];
  ke?: Record<number, string[]>;
}

interface SlimBookmarkV2 extends SlimBoardLayersV2 {
  t: number;
  sc: number;
}

const ERROR_MODES: readonly ErrorCheckMode[] = ['strict', 'off', 'conflict', 'solution'];

interface SlimSessionV2 extends SlimBoardLayersV2 {
  p: SlimPuzzleV2;
  es?: Record<string, string>;
  tn?: [number, string][];
  bn?: [number, string][];
  ln?: [number, string][];
  rn?: [number, string][];
  st?: string;
  bm?: SlimBookmarkV2;
  el?: number;
  ms?: number;
  ht?: number;
  ac?: 1;
  pe?: 0 | 1 | 2 | 3;
  br?: 1;
  cp?: 1;
  ca?: number;
  ua?: number;
}

type SlimRecordV2 = [
  string, // id
  VariantId,
  Difficulty,
  number, // elapsedSeconds
  number, // mistakes
  number, // hintsUsed
  ErrorCheckMode,
  number, // completedAt
  string | null, // dailyDate
  [GridSize, MaxDigit | null, string, string] | null, // boardSnap
  [number | null, 0 | 1, 0 | 1]? // optional audit tuple: [peakErrIdx, usedAutoCandidates, usedBookmarkRestore]
];

type SlimDailyRecordV2 = [
  VariantId,
  Difficulty,
  number, // elapsedSeconds
  number, // mistakes
  number, // hintsUsed
  number // completedAt
];

interface SlimStoreV2 {
  a: 'omni';
  v: 2;
  av: string;
  ea?: number;
  pr?: Partial<Omit<UserPreferences, 'toolPanels'>> & {
    toolPanels?: Partial<Record<ToolPanelId, boolean>>;
  };
  ss?: Partial<Record<VariantId, SlimSessionV2>>;
  ds?: SlimSessionV2;
  rc?: SlimRecordV2[];
  dc?: Record<string, SlimDailyRecordV2>;
}

function encodeBoardLayersV2(
  givens: readonly number[],
  values: readonly number[],
  centerNotes: readonly number[],
  cornerNotes: readonly number[],
  colors: readonly number[],
  colorMasks?: readonly number[],
  candidateColors?: Record<string, number>,
  links?: readonly ChainLink[],
  edgeWalls?: readonly EdgeWall[],
  jointNotes?: Record<string, JointNoteItem>,
  cellMarks?: Record<number, CellMark>,
  killerEliminated?: Record<number, string[]>
): SlimBoardLayersV2 {
  const out: SlimBoardLayersV2 = {};
  const val: [number, number][] = [];
  const cn: [number, number][] = [];
  const kn: [number, number][] = [];
  const cm: [number, number][] = [];

  for (let i = 0; i < givens.length; i++) {
    if (values[i] !== givens[i]) val.push([i, values[i]]);
    if (centerNotes[i] !== 0) cn.push([i, centerNotes[i]]);
    if (cornerNotes[i] !== 0) kn.push([i, cornerNotes[i]]);
    const mask =
      colorMasks && colorMasks[i] !== undefined && colorMasks[i] !== 0
        ? colorMasks[i] & 0x1ff
        : colors[i] >= 1 && colors[i] <= 9
          ? 1 << (colors[i] - 1)
          : 0;
    if (mask !== 0) cm.push([i, mask]);
  }

  if (val.length > 0) out.val = val;
  if (cn.length > 0) out.cn = cn;
  if (kn.length > 0) out.kn = kn;
  if (cm.length > 0) out.cm = cm;
  if (candidateColors && Object.keys(candidateColors).length > 0) {
    out.cc = { ...candidateColors };
  }
  if (links && links.length > 0) {
    out.lk = links.map((l) => [
      Math.max(0, LINK_KINDS.indexOf(l.kind)),
      l.from,
      l.to,
      Math.max(0, INK_COLORS.indexOf(l.color)),
    ]);
  }
  if (edgeWalls && edgeWalls.length > 0) {
    out.ew = edgeWalls.map((w) => [w.a, w.b, Math.max(0, INK_COLORS.indexOf(w.color))]);
  }
  if (jointNotes && Object.keys(jointNotes).length > 0) {
    const jn: Record<string, [string, number]> = {};
    for (const [k, item] of Object.entries(jointNotes)) {
      if (item && item.text) {
        jn[k] = [item.text, Math.max(0, INK_COLORS.indexOf(item.color))];
      }
    }
    if (Object.keys(jn).length > 0) out.jn = jn;
  }
  if (cellMarks && Object.keys(cellMarks).length > 0) {
    const mk: [number, number, number][] = [];
    for (const [k, item] of Object.entries(cellMarks)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && item) {
        mk.push([
          idx,
          Math.max(0, MARK_SYMBOLS.indexOf(item.symbol)),
          Math.max(0, INK_COLORS.indexOf(item.color)),
        ]);
      }
    }
    if (mk.length > 0) out.mk = mk;
  }
  if (killerEliminated && Object.keys(killerEliminated).length > 0) {
    const ke: Record<number, string[]> = {};
    for (const [k, arr] of Object.entries(killerEliminated)) {
      if (Array.isArray(arr) && arr.length > 0) ke[Number(k)] = arr.slice();
    }
    if (Object.keys(ke).length > 0) out.ke = ke;
  }

  return out;
}

function decodeBoardLayersV2(givens: readonly number[], raw: SlimBoardLayersV2): BoardSnapshot {
  const len = givens.length;
  const values = givens.slice();
  const centerNotes = new Array<number>(len).fill(0);
  const cornerNotes = new Array<number>(len).fill(0);
  const colorMasks = new Array<number>(len).fill(0);
  const colors = new Array<number>(len).fill(0);

  if (Array.isArray(raw.val)) {
    for (const pair of raw.val) {
      if (Array.isArray(pair) && pair.length >= 2) {
        const [idx, v] = pair;
        if (idx >= 0 && idx < len) values[idx] = v;
      }
    }
  }
  if (Array.isArray(raw.cn)) {
    for (const pair of raw.cn) {
      if (Array.isArray(pair) && pair.length >= 2) {
        const [idx, mask] = pair;
        if (idx >= 0 && idx < len) centerNotes[idx] = mask;
      }
    }
  }
  if (Array.isArray(raw.kn)) {
    for (const pair of raw.kn) {
      if (Array.isArray(pair) && pair.length >= 2) {
        const [idx, mask] = pair;
        if (idx >= 0 && idx < len) cornerNotes[idx] = mask;
      }
    }
  }
  if (Array.isArray(raw.cm)) {
    for (const pair of raw.cm) {
      if (Array.isArray(pair) && pair.length >= 2) {
        const [idx, mask] = pair;
        if (idx >= 0 && idx < len) {
          const cleanMask = mask & 0x1ff;
          colorMasks[idx] = cleanMask;
          colors[idx] = primaryColorFromMask(cleanMask);
        }
      }
    }
  }

  const links: ChainLink[] = [];
  if (Array.isArray(raw.lk)) {
    for (const t of raw.lk) {
      if (Array.isArray(t) && t.length >= 4) {
        links.push({
          kind: LINK_KINDS[t[0]] ?? 'solid-arrow',
          from: t[1],
          to: t[2],
          color: INK_COLORS[t[3]] ?? 'blue',
        });
      }
    }
  }

  const edgeWalls: EdgeWall[] = [];
  if (Array.isArray(raw.ew)) {
    for (const t of raw.ew) {
      if (Array.isArray(t) && t.length >= 3) {
        edgeWalls.push({
          a: t[0],
          b: t[1],
          color: INK_COLORS[t[2]] ?? 'red',
        });
      }
    }
  }

  const jointNotes: Record<string, JointNoteItem> = {};
  if (raw.jn && typeof raw.jn === 'object') {
    for (const [k, pair] of Object.entries(raw.jn)) {
      if (Array.isArray(pair) && typeof pair[0] === 'string') {
        jointNotes[k] = {
          text: pair[0],
          color: INK_COLORS[pair[1]] ?? 'blue',
        };
      }
    }
  }

  const cellMarks: Record<number, CellMark> = {};
  if (Array.isArray(raw.mk)) {
    for (const t of raw.mk) {
      if (Array.isArray(t) && t.length >= 3) {
        cellMarks[t[0]] = {
          symbol: MARK_SYMBOLS[t[1]] ?? 'circle',
          color: INK_COLORS[t[2]] ?? 'blue',
        };
      }
    }
  }

  return {
    values,
    centerNotes,
    cornerNotes,
    colors,
    colorMasks,
    candidateColors: raw.cc ? { ...raw.cc } : {},
    links,
    edgeWalls,
    jointNotes,
    cellMarks,
    killerEliminated: raw.ke ? { ...raw.ke } : {},
  };
}

function encodeSparseNotes(notes?: readonly string[]): [number, string][] | undefined {
  if (!notes) return undefined;
  const out: [number, string][] = [];
  for (let i = 0; i < notes.length; i++) {
    if (notes[i] && notes[i].length > 0) out.push([i, notes[i]]);
  }
  return out.length > 0 ? out : undefined;
}

function decodeSparseNotes(size: number, pairs?: [number, string][]): string[] {
  const out = new Array<string>(size).fill('');
  if (Array.isArray(pairs)) {
    for (const pair of pairs) {
      if (Array.isArray(pair) && pair.length >= 2) {
        const [idx, text] = pair;
        if (idx >= 0 && idx < size && typeof text === 'string') out[idx] = text;
      }
    }
  }
  return out;
}

function encodePuzzleV2(puzzle: PuzzleData): SlimPuzzleV2 {
  if (canReconstructFromSeed(puzzle)) {
    const out: SlimPuzzleSeedV2 = {
      id: puzzle.id,
      v: puzzle.variant,
      d: puzzle.difficulty,
      s: puzzle.seed!,
      gm: packGivensMask(puzzle.givens, puzzle.activeCells),
    };
    if (puzzle.dailyDate) out.dd = puzzle.dailyDate;
    if (puzzle.createdAt) out.ca = puzzle.createdAt;
    return out;
  }

  const out: SlimPuzzleInlineV2 = {
    id: puzzle.id,
    v: puzzle.variant,
    d: puzzle.difficulty,
    sz: puzzle.size,
    g: encodeDigits(puzzle.givens),
    sol: encodeDigits(puzzle.solution),
  };
  if (puzzle.maxDigit && puzzle.maxDigit !== puzzle.size) out.md = puzzle.maxDigit;
  if (puzzle.constraints && Object.keys(puzzle.constraints).length > 0) {
    out.c = puzzle.constraints;
  }
  if (puzzle.dailyDate) out.dd = puzzle.dailyDate;
  if (puzzle.createdAt) out.ca = puzzle.createdAt;
  return out;
}

function decodePuzzleV2(raw: SlimPuzzleV2): PuzzleData | null {
  if (!raw || typeof raw !== 'object' || !VARIANT_MAP[raw.v]) return null;
  if ('s' in raw && 'gm' in raw && typeof raw.gm === 'string') {
    const base = generateDeterministicBase(raw.v, raw.d, raw.s);
    const givens = unpackGivensMask(raw.gm, base.solution, base.activeCells);
    return {
      id: raw.id,
      variant: raw.v,
      difficulty: raw.d,
      size: base.size,
      maxDigit: base.maxDigit,
      boxRows: base.boxRows,
      boxCols: base.boxCols,
      activeCells: base.activeCells,
      subgrids: base.subgrids,
      givens,
      solution: base.solution,
      constraints: base.constraints,
      dailyDate: raw.dd,
      seed: raw.s,
      createdAt: raw.ca ?? Date.now(),
    };
  }

  const inline = raw as SlimPuzzleInlineV2;
  const spec = getVariantGridSpec(inline.v);
  const size = inline.sz ?? spec.size;
  const len = size * size;
  return {
    id: inline.id,
    variant: inline.v,
    difficulty: inline.d,
    size,
    maxDigit: inline.md ?? spec.maxDigit,
    boxRows: spec.boxRows,
    boxCols: spec.boxCols,
    activeCells: size === spec.size ? spec.activeCells : undefined,
    subgrids: size === spec.size ? spec.subgrids : undefined,
    givens: decodeDigits(inline.g, len),
    solution: decodeDigits(inline.sol, len),
    constraints: inline.c ?? {},
    dailyDate: inline.dd,
    createdAt: inline.ca ?? Date.now(),
  };
}

function encodeSessionV2(s: GameSession): SlimSessionV2 {
  const layers = encodeBoardLayersV2(
    s.puzzle.givens,
    s.values,
    s.centerNotes,
    s.cornerNotes,
    s.colors,
    s.colorMasks,
    s.candidateColors,
    s.links,
    s.edgeWalls,
    s.jointNotes,
    s.cellMarks,
    s.killerEliminated
  );

  const out: SlimSessionV2 = {
    p: encodePuzzleV2(s.puzzle),
    ...layers,
  };

  if (s.edgeScratchNotes && Object.keys(s.edgeScratchNotes).length > 0) {
    out.es = { ...s.edgeScratchNotes };
  }
  const tn = encodeSparseNotes(s.topNotes);
  const bn = encodeSparseNotes(s.bottomNotes);
  const ln = encodeSparseNotes(s.leftNotes);
  const rn = encodeSparseNotes(s.rightNotes);
  if (tn) out.tn = tn;
  if (bn) out.bn = bn;
  if (ln) out.ln = ln;
  if (rn) out.rn = rn;
  if (s.scratchpadText) out.st = s.scratchpadText;

  if (s.bookmark) {
    const snap = s.bookmark.snapshot;
    out.bm = {
      t: s.bookmark.savedAt,
      sc: s.bookmark.stepCount,
      ...encodeBoardLayersV2(
        s.puzzle.givens,
        snap.values,
        snap.centerNotes,
        snap.cornerNotes,
        snap.colors,
        snap.colorMasks,
        snap.candidateColors,
        snap.links,
        snap.edgeWalls,
        snap.jointNotes,
        snap.cellMarks,
        snap.killerEliminated
      ),
    };
  }

  if (s.elapsedSeconds) out.el = s.elapsedSeconds;
  if (s.mistakes) out.ms = s.mistakes;
  if (s.hintsUsed) out.ht = s.hintsUsed;
  if (s.autoCandidatesUsed || s.usedAutoCandidates) out.ac = 1;
  if (s.peakErrorCheckMode) {
    const peIdx = ERROR_MODES.indexOf(s.peakErrorCheckMode);
    if (peIdx >= 0) out.pe = peIdx as 0 | 1 | 2 | 3;
  }
  if (s.usedBookmarkRestore) out.br = 1;
  if (s.completed) out.cp = 1;
  if (s.completedAt !== undefined) out.ca = s.completedAt;
  if (s.updatedAt) out.ua = s.updatedAt;

  return out;
}

function decodeSessionV2(raw: SlimSessionV2): GameSession | null {
  const puzzle = decodePuzzleV2(raw.p);
  if (!puzzle) return null;
  const layers = decodeBoardLayersV2(puzzle.givens, raw);

  let bookmark: BookmarkSnapshot | null = null;
  if (raw.bm && typeof raw.bm === 'object') {
    bookmark = {
      savedAt: raw.bm.t ?? Date.now(),
      stepCount: raw.bm.sc ?? 0,
      snapshot: decodeBoardLayersV2(puzzle.givens, raw.bm),
    };
  }

  return {
    puzzle,
    values: layers.values,
    centerNotes: layers.centerNotes,
    cornerNotes: layers.cornerNotes,
    colors: layers.colors,
    colorMasks: layers.colorMasks ?? new Array<number>(puzzle.size * puzzle.size).fill(0),
    moveLog: [],
    candidateColors: layers.candidateColors ?? {},
    links: layers.links ?? [],
    edgeWalls: layers.edgeWalls ?? [],
    jointNotes: layers.jointNotes ?? {},
    cellMarks: layers.cellMarks ?? {},
    killerEliminated: layers.killerEliminated ?? {},
    topNotes: decodeSparseNotes(puzzle.size, raw.tn),
    bottomNotes: decodeSparseNotes(puzzle.size, raw.bn),
    leftNotes: decodeSparseNotes(puzzle.size, raw.ln),
    rightNotes: decodeSparseNotes(puzzle.size, raw.rn),
    edgeScratchNotes: raw.es ? { ...raw.es } : {},
    ...(raw.st ? { scratchpadText: raw.st } : {}),
    undoStack: [],
    redoStack: [],
    bookmark,
    elapsedSeconds: raw.el ?? 0,
    mistakes: raw.ms ?? 0,
    hintsUsed: raw.ht ?? 0,
    autoCandidatesUsed: raw.ac === 1,
    ...(raw.pe !== undefined && ERROR_MODES[raw.pe] ? { peakErrorCheckMode: ERROR_MODES[raw.pe] } : {}),
    usedAutoCandidates: raw.ac === 1,
    usedBookmarkRestore: raw.br === 1,
    completed: raw.cp === 1,
    ...(raw.ca !== undefined ? { completedAt: raw.ca } : {}),
    updatedAt: raw.ua ?? Date.now(),
  };
}

function encodePreferencesV2(prefs: UserPreferences): SlimStoreV2['pr'] {
  const def = createDefaultPreferences();
  const defPanels = createDefaultToolPanels();
  const out: NonNullable<SlimStoreV2['pr']> = {};
  let hasDiff = false;

  const scalarKeys: Array<keyof Omit<UserPreferences, 'toolPanels'>> = [
    'theme',
    'largeFont',
    'soundEnabled',
    'errorCheckMode',
    'inputDirection',
    'autoCleanNotes',
    'highlightPeers',
    'highlightSameDigit',
    'lastVariant',
    'lastDifficulty',
    'showRulers',
    'showMarginNotes',
    'allowRightDragPan',
    'selectionMode',
    'dismissedLandscapeTip',
    'toolPreset',
  ];

  for (const key of scalarKeys) {
    const val = prefs[key];
    const defVal = def[key];
    if (val !== undefined && val !== defVal) {
      (out as Record<string, unknown>)[key] = val;
      hasDiff = true;
    }
  }

  const panelDiff: Partial<Record<ToolPanelId, boolean>> = {};
  let hasPanelDiff = false;
  for (const id of ALL_TOOL_PANEL_IDS) {
    if (prefs.toolPanels?.[id] !== undefined && prefs.toolPanels[id] !== defPanels[id]) {
      panelDiff[id] = prefs.toolPanels[id];
      hasPanelDiff = true;
    }
  }
  if (hasPanelDiff) {
    out.toolPanels = panelDiff;
    hasDiff = true;
  }

  return hasDiff ? out : undefined;
}

function buildSlimPayloadV2(store: PersistedStore): SlimStoreV2 {
  const out: SlimStoreV2 = {
    a: 'omni',
    v: 2,
    av: APP_VERSION,
    ea: Date.now(),
  };

  const pr = encodePreferencesV2(store.preferences);
  if (pr) out.pr = pr;

  const ss: Partial<Record<VariantId, SlimSessionV2>> = {};
  let sessionCount = 0;
  for (const [k, s] of Object.entries(store.sessions)) {
    if (!s || isUntouchedEmptySession(s)) continue;
    ss[k as VariantId] = encodeSessionV2(s);
    sessionCount++;
  }
  if (sessionCount > 0) out.ss = ss;

  if (store.dailySession && !isUntouchedEmptySession(store.dailySession)) {
    out.ds = encodeSessionV2(store.dailySession);
  }

  if (store.records.length > 0) {
    out.rc = store.records.map((r) => {
      const tuple: SlimRecordV2 = [
        r.id,
        r.variant,
        r.difficulty,
        r.elapsedSeconds,
        r.mistakes,
        r.hintsUsed,
        r.errorCheckMode,
        r.completedAt,
        r.dailyDate ?? null,
        r.boardSnap
          ? [r.boardSnap.size, r.boardSnap.maxDigit ?? null, r.boardSnap.givens, r.boardSnap.solution]
          : null,
      ];
      if (r.peakErrorCheckMode !== undefined || r.usedAutoCandidates || r.usedBookmarkRestore) {
        const peIdx = r.peakErrorCheckMode ? ERROR_MODES.indexOf(r.peakErrorCheckMode) : -1;
        tuple.push([
          peIdx >= 0 ? peIdx : null,
          r.usedAutoCandidates ? 1 : 0,
          r.usedBookmarkRestore ? 1 : 0,
        ]);
      }
      return tuple;
    });
  }

  const dcKeys = Object.keys(store.dailyCompleted);
  if (dcKeys.length > 0) {
    const dc: Record<string, SlimDailyRecordV2> = {};
    for (const dateKey of dcKeys) {
      const rec = store.dailyCompleted[dateKey];
      if (!rec) continue;
      dc[dateKey] = [
        rec.variant,
        rec.difficulty,
        rec.elapsedSeconds,
        rec.mistakes,
        rec.hintsUsed,
        rec.completedAt,
      ];
    }
    if (Object.keys(dc).length > 0) out.dc = dc;
  }

  return out;
}

function expandSlimPayloadV2(raw: unknown): PersistedStore | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as SlimStoreV2;
  if (obj.a !== 'omni' || obj.v !== 2) return null;

  const store = createEmptyStore();
  store.appVersion = typeof obj.av === 'string' ? obj.av : APP_VERSION;
  if (typeof obj.ea === 'number') store.exportedAt = obj.ea;

  if (obj.pr && typeof obj.pr === 'object') {
    const defPanels = createDefaultToolPanels();
    store.preferences = {
      ...store.preferences,
      ...obj.pr,
      toolPanels: {
        ...defPanels,
        ...(obj.pr.toolPanels ?? {}),
      },
    };
  }

  if (obj.ss && typeof obj.ss === 'object') {
    for (const [k, slimSess] of Object.entries(obj.ss)) {
      if (!slimSess) continue;
      const expanded = decodeSessionV2(slimSess);
      if (expanded) store.sessions[k as VariantId] = expanded;
    }
  }

  if (obj.ds) {
    store.dailySession = decodeSessionV2(obj.ds);
  }

  if (Array.isArray(obj.rc)) {
    const recs: RecordEntry[] = [];
    for (const t of obj.rc) {
      if (!Array.isArray(t) || t.length < 8) continue;
      const entry: RecordEntry = {
        id: t[0],
        variant: t[1],
        difficulty: t[2],
        elapsedSeconds: t[3],
        mistakes: t[4],
        hintsUsed: t[5],
        errorCheckMode: t[6],
        completedAt: t[7],
      };
      if (typeof t[8] === 'string' && t[8].length > 0) entry.dailyDate = t[8];
      if (Array.isArray(t[9]) && t[9].length >= 4) {
        entry.boardSnap = {
          size: t[9][0],
          ...(t[9][1] ? { maxDigit: t[9][1] } : {}),
          givens: t[9][2],
          solution: t[9][3],
        };
      }
      if (Array.isArray(t[10]) && t[10].length >= 3) {
        const peIdx = t[10][0];
        if (typeof peIdx === 'number' && ERROR_MODES[peIdx]) {
          entry.peakErrorCheckMode = ERROR_MODES[peIdx];
        }
        entry.usedAutoCandidates = t[10][1] === 1;
        entry.usedBookmarkRestore = t[10][2] === 1;
      }
      recs.push(entry);
    }
    store.records = recs;
  }

  if (obj.dc && typeof obj.dc === 'object') {
    for (const [dateKey, t] of Object.entries(obj.dc)) {
      if (!Array.isArray(t) || t.length < 6) continue;
      const dr: DailyRecord = {
        date: dateKey,
        variant: t[0],
        difficulty: t[1],
        elapsedSeconds: t[2],
        mistakes: t[3],
        hintsUsed: t[4],
        completedAt: t[5],
      };
      store.dailyCompleted[dateKey] = dr;
    }
  }

  return sanitizeStore(store);
}

/**
 * Strip heavy undo/redo history when creating a full-fidelity portable JSON payload,
 * keeping moveLog, all variant boards, notes, colors, bookmarks, records, daily check-ins, and preferences.
 */
function buildPortablePayload(store: PersistedStore): PersistedStore {
  const slimSessions: PersistedStore['sessions'] = {};
  for (const [k, s] of Object.entries(store.sessions)) {
    if (!s) continue;
    slimSessions[k as VariantId] = {
      ...s,
      undoStack: [],
      redoStack: [],
    };
  }
  return {
    app: 'omni-sudoku',
    schemaVersion: 1,
    appVersion: APP_VERSION,
    exportedAt: Date.now(),
    preferences: { ...store.preferences },
    sessions: slimSessions,
    dailySession: store.dailySession
      ? { ...store.dailySession, undoStack: [], redoStack: [] }
      : null,
    records: store.records.slice(),
    dailyCompleted: { ...store.dailyCompleted },
  };
}

/**
 * Legacy OMNI1: uncompressed save code exporter (retained for fallback when CompressionStream is unavailable and backwards-compat tests).
 */
export function exportSaveCodeV1(store: PersistedStore): string {
  const portable = buildPortablePayload(store);
  const json = JSON.stringify(portable);
  const payload = utf8ToBase64Url(json);
  const checksum = fnv1aHex(payload);
  return `${SAVE_CODE_PREFIX}${checksum}:${payload}`;
}

/**
 * Compact OMNI2: save code exporter (Structure Slimming + Seed Reconstruction + Browser-Native deflate-raw + FNV-1a).
 * Gracefully falls back to OMNI1: if CompressionStream('deflate-raw') is unavailable.
 */
export async function exportSaveCode(store: PersistedStore): Promise<string> {
  if (!supportsDeflateRaw()) {
    return exportSaveCodeV1(store);
  }
  try {
    const slim = buildSlimPayloadV2(store);
    const jsonBytes = new TextEncoder().encode(JSON.stringify(slim));
    const compressed = await deflateRaw(jsonBytes);
    const payload = bytesToBase64Url(compressed);
    const checksum = fnv1aHex(payload);
    return `${SAVE_CODE_V2_PREFIX}${checksum}:${payload}`;
  } catch {
    return exportSaveCodeV1(store);
  }
}

export function exportSaveJson(store: PersistedStore): string {
  const portable = buildPortablePayload(store);
  const envelope = {
    format: 'OMNI1',
    app: 'omni-sudoku',
    checksum: fnv1aHex(JSON.stringify(portable)),
    data: portable,
  };
  return JSON.stringify(envelope, null, 2);
}

export interface SavePreviewSummary {
  exportedAt: number | null;
  appVersion: string;
  activeVariants: string[];
  hasDailyInProgress: boolean;
  recordCount: number;
  dailyCompletedCount: number;
  theme: string;
}

export type ParseSaveResult =
  | { ok: true; store: PersistedStore; summary: SavePreviewSummary }
  | { ok: false; error: string };

const THEME_LABEL: Record<string, string> = {
  paper: '温润宣纸',
  bamboo: '静谧青竹',
  night: '深色护眼夜览',
};

export function summarizeStore(store: PersistedStore): SavePreviewSummary {
  const activeVariants: string[] = [];
  for (const [k, s] of Object.entries(store.sessions)) {
    if (s && !s.completed) {
      const meta = VARIANT_MAP[k as VariantId];
      if (meta) activeVariants.push(meta.shortName);
    }
  }
  return {
    exportedAt: store.exportedAt ?? null,
    appVersion: store.appVersion || APP_VERSION,
    activeVariants,
    hasDailyInProgress: Boolean(store.dailySession && !store.dailySession.completed),
    recordCount: store.records.length,
    dailyCompletedCount: Object.keys(store.dailyCompleted).length,
    theme: THEME_LABEL[store.preferences.theme] ?? store.preferences.theme,
  };
}

function splitVerifiedSaveCode(
  trimmed: string,
  prefix: string
): { ok: true; payload: string } | { ok: false; error: string } {
  const rest = trimmed.slice(prefix.length);
  const colonIdx = rest.indexOf(':');
  if (colonIdx !== 8) {
    return { ok: false, error: '存档码校验段损坏，请确认完整复制。' };
  }

  const expectedHex = rest.slice(0, 8).toLowerCase();
  const payload = rest.slice(9);
  if (!payload || !/^[0-9a-f]{8}$/.test(expectedHex)) {
    return { ok: false, error: '存档码结构不完整或已被截断。' };
  }

  const actualHex = fnv1aHex(payload);
  if (actualHex !== expectedHex) {
    return { ok: false, error: '存档码 FNV-1a 校验不通过，内容可能被篡改或漏字。' };
  }

  return { ok: true, payload };
}

export async function parseSaveCode(input: string): Promise<ParseSaveResult> {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: '请输入存档码后再校验。' };
  }

  const isV2 = trimmed.startsWith(SAVE_CODE_V2_PREFIX);
  const isV1 = trimmed.startsWith(SAVE_CODE_PREFIX);

  if (!isV2 && !isV1) {
    // Reject codes from other games clearly (PRISM1:, PRISM2:, AURA1:, AURA2:, CHESS1:, etc.)
    if (/^[A-Z0-9_-]{3,12}:/.test(trimmed)) {
      return { ok: false, error: '检测到非《万象数独》的跨游戏存档码，已拒绝导入。' };
    }
    return { ok: false, error: '存档码格式无效，必须以 OMNI2: 或 OMNI1: 开头。' };
  }

  const verified = splitVerifiedSaveCode(trimmed, isV2 ? SAVE_CODE_V2_PREFIX : SAVE_CODE_PREFIX);
  if (!verified.ok) return verified;

  if (isV2) {
    if (!supportsDeflateRaw()) {
      return { ok: false, error: '当前浏览器不支持 deflate-raw 解压，请改用 .json 备份文件导入。' };
    }
    try {
      const compressed = base64UrlToBytes(verified.payload);
      const inflated = await inflateRaw(compressed);
      const jsonStr = new TextDecoder().decode(inflated);
      const parsed = JSON.parse(jsonStr);
      const store = expandSlimPayloadV2(parsed);
      if (!store) {
        return { ok: false, error: '存档数据结构校验失败，无法导入。' };
      }
      return { ok: true, store, summary: summarizeStore(store) };
    } catch {
      return { ok: false, error: 'OMNI2: 存档码解压或解码失败，内容已损坏。' };
    }
  }

  try {
    const jsonStr = base64UrlToUtf8(verified.payload);
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || parsed.app !== 'omni-sudoku') {
      return { ok: false, error: '存档归属标识不匹配（非万象数独存档），已拒绝导入。' };
    }
    const store = sanitizeStore(parsed);
    if (!store) {
      return { ok: false, error: '存档数据结构校验失败，无法导入。' };
    }
    return { ok: true, store, summary: summarizeStore(store) };
  } catch {
    return { ok: false, error: '存档码解码失败，内容已损坏。' };
  }
}

export async function parseSaveJson(jsonText: string): Promise<ParseSaveResult> {
  const trimmed = jsonText.trim();
  if (!trimmed) {
    return { ok: false, error: '文件内容为空。' };
  }
  // Also allow pasting an OMNI2: / OMNI1: single-line code directly into a .txt/.json file
  if (trimmed.startsWith(SAVE_CODE_V2_PREFIX) || trimmed.startsWith(SAVE_CODE_PREFIX)) {
    return parseSaveCode(trimmed);
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'JSON 存档格式不正确。' };
    }
    // Check signed envelope format
    if ('format' in parsed || 'checksum' in parsed || 'data' in parsed) {
      if (parsed.format !== 'OMNI1' || parsed.app !== 'omni-sudoku') {
        return { ok: false, error: '检测到非《万象数独》的存档文件，已拒绝导入。' };
      }
      if (typeof parsed.checksum !== 'string' || !parsed.data || typeof parsed.data !== 'object') {
        return { ok: false, error: '存档文件缺少有效校验字段。' };
      }
      const actual = fnv1aHex(JSON.stringify(parsed.data));
      if (actual !== parsed.checksum.toLowerCase()) {
        return { ok: false, error: '存档文件 FNV-1a 校验未通过，文件可能被手动修改或损坏。' };
      }
      const store = sanitizeStore(parsed.data);
      if (!store) {
        return { ok: false, error: '存档数据校验失败，无法导入。' };
      }
      return { ok: true, store, summary: summarizeStore(store) };
    }

    // Reject arbitrary non-omni-sudoku JSON files
    if (parsed.app !== 'omni-sudoku') {
      return { ok: false, error: '非《万象数独》存档文件，已拒绝导入。' };
    }
    const store = sanitizeStore(parsed);
    if (!store) {
      return { ok: false, error: '存档文件字段不完整，无法导入。' };
    }
    return { ok: true, store, summary: summarizeStore(store) };
  } catch {
    return { ok: false, error: 'JSON 解析失败，文件可能已损坏。' };
  }
}
