import type {
  CellMark,
  ChainLink,
  DailyRecord,
  Difficulty,
  DrawInkColor,
  EdgeWall,
  EntryMode,
  ErrorCheckMode,
  GameSession,
  JointNoteItem,
  MoveLogEntry,
  PersistedStore,
  PuzzleData,
  QuickMarkSymbol,
  RecordEntry,
  ToolPanelId,
  ToolPresetMode,
  UserPreferences,
  VariantId,
} from '../core/types.ts';
import { APP_VERSION, VARIANT_MAP, VARIANTS } from '../core/variants.ts';

export const STORAGE_KEY = 'omni_sudoku_store_v1';

export const ALL_TOOL_PANEL_IDS: readonly ToolPanelId[] = [
  'input',
  'candidates',
  'highlight',
  'cellColor',
  'marks',
  'drawing',
  'calc45',
] as const;

export function createDefaultToolPanels(): Record<ToolPanelId, boolean> {
  return {
    input: true,
    candidates: true,
    highlight: false,
    cellColor: false,
    marks: false,
    drawing: false,
    calc45: false,
  };
}

export function createRecommendedToolPanels(variant: VariantId): Record<ToolPanelId, boolean> {
  const panels = createDefaultToolPanels();
  for (const id of ALL_TOOL_PANEL_IDS) panels[id] = false;
  const rec = VARIANT_MAP[variant]?.recommendedTools ?? ['input', 'candidates'];
  for (const id of rec) panels[id] = true;
  return panels;
}

export function createDefaultPreferences(): UserPreferences {
  return {
    theme: 'paper',
    largeFont: false,
    soundEnabled: true,
    errorCheckMode: 'conflict',
    inputDirection: 'cell-first',
    autoCleanNotes: true,
    highlightPeers: true,
    highlightSameDigit: true,
    lastVariant: 'classic',
    lastDifficulty: 'intermediate',
    showRulers: false,
    showMarginNotes: true,
    allowRightDragPan: false,
    selectionMode: 'auto',
    toolPreset: 'minimal',
    toolPanels: createDefaultToolPanels(),
  };
}

export function createEmptyStore(): PersistedStore {
  return {
    app: 'omni-sudoku',
    schemaVersion: 1,
    appVersion: APP_VERSION,
    preferences: createDefaultPreferences(),
    sessions: {},
    dailySession: null,
    records: [],
    dailyCompleted: {},
  };
}

const VALID_INK_COLORS = new Set<string>(['red', 'blue', 'green', 'amber']);
const VALID_LINK_KINDS = new Set<string>([
  'solid-arrow',
  'dashed-arrow',
  'solid-link',
  'dashed-link',
]);
const VALID_MARK_SYMBOLS = new Set<string>([
  'circle',
  'cross',
  'box',
  'diamond',
  'slash',
  'star',
]);

const VALID_GRID_SIZES = new Set<number>([4, 6, 9, 12, 15, 21]);

function sanitizeMarginNotes(raw: unknown, size: number): string[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: size }, (_, i) => {
    const val = arr[i];
    return typeof val === 'string' ? val.slice(0, 20) : '';
  });
}

function sanitizeCandidateColors(raw: unknown, cellCount: number, maxDigit: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const m = /^(\d+):(\d+)$/.exec(k);
    if (!m) continue;
    const cell = Number(m[1]);
    const digit = Number(m[2]);
    if (cell >= 0 && cell < cellCount && digit >= 1 && digit <= maxDigit && typeof v === 'number' && v >= 1 && v <= 8) {
      out[k] = Math.floor(v);
    }
  }
  return out;
}

function sanitizeLinks(raw: unknown, cellCount: number): ChainLink[] {
  if (!Array.isArray(raw)) return [];
  const out: ChainLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.kind === 'string' &&
      VALID_LINK_KINDS.has(obj.kind) &&
      typeof obj.from === 'number' &&
      typeof obj.to === 'number' &&
      obj.from >= 0 &&
      obj.from < cellCount &&
      obj.to >= 0 &&
      obj.to < cellCount &&
      obj.from !== obj.to &&
      typeof obj.color === 'string' &&
      VALID_INK_COLORS.has(obj.color)
    ) {
      out.push({
        kind: obj.kind as ChainLink['kind'],
        from: obj.from,
        to: obj.to,
        color: obj.color as DrawInkColor,
      });
    }
  }
  return out;
}

function sanitizeEdgeWalls(raw: unknown, cellCount: number): EdgeWall[] {
  if (!Array.isArray(raw)) return [];
  const out: EdgeWall[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.a === 'number' &&
      typeof obj.b === 'number' &&
      obj.a >= 0 &&
      obj.a < cellCount &&
      obj.b >= 0 &&
      obj.b < cellCount &&
      obj.a !== obj.b &&
      typeof obj.color === 'string' &&
      VALID_INK_COLORS.has(obj.color)
    ) {
      const a = Math.min(obj.a, obj.b);
      const b = Math.max(obj.a, obj.b);
      out.push({ a, b, color: obj.color as DrawInkColor });
    }
  }
  return out;
}

function sanitizeCellMarks(raw: unknown, cellCount: number): Record<number, CellMark> {
  const out: Record<number, CellMark> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const idx = Number(k);
    if (!Number.isInteger(idx) || idx < 0 || idx >= cellCount || !v || typeof v !== 'object') continue;
    const obj = v as Record<string, unknown>;
    if (
      typeof obj.symbol === 'string' &&
      VALID_MARK_SYMBOLS.has(obj.symbol) &&
      typeof obj.color === 'string' &&
      VALID_INK_COLORS.has(obj.color)
    ) {
      out[idx] = {
        symbol: obj.symbol as QuickMarkSymbol,
        color: obj.color as DrawInkColor,
      };
    }
  }
  return out;
}

function sanitizeEdgeScratchNotes(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^-?\d+,-?\d+$/.test(k)) continue;
    if (typeof v === 'string' && v.length > 0) {
      out[k] = v.slice(0, 20);
    }
  }
  return out;
}

function sanitizeJointNotes(raw: unknown, size: number): Record<string, JointNoteItem> {
  const out: Record<string, JointNoteItem> = {};
  if (!raw || typeof raw !== 'object') return out;
  const maxHalf = size * 2;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const m = /^(\d+),(\d+)$/.exec(k);
    if (!m) continue;
    const gy = Number(m[1]);
    const gx = Number(m[2]);
    if (gy < 0 || gy > maxHalf || gx < 0 || gx > maxHalf) continue;
    if (gy % 2 === 1 && gx % 2 === 1) continue; // Exclude cell centers
    if (!v || typeof v !== 'object') continue;
    const obj = v as Record<string, unknown>;
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 6) : '';
    const color =
      typeof obj.color === 'string' && VALID_INK_COLORS.has(obj.color)
        ? (obj.color as DrawInkColor)
        : 'blue';
    if (text.length > 0) {
      out[k] = { text, color };
    }
  }
  return out;
}

function sanitizeColorMasks(rawMasks: unknown, legacyColors: readonly number[], cellCount: number): number[] {
  if (Array.isArray(rawMasks) && rawMasks.length === cellCount) {
    return Array.from({ length: cellCount }, (_, i) => {
      const v = rawMasks[i];
      return typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) & 0x1ff : 0;
    });
  }
  // Migrate legacy single-color indices (1..9) cleanly into 9-bit color masks!
  return Array.from({ length: cellCount }, (_, i) => {
    const c = legacyColors[i] ?? 0;
    return c >= 1 && c <= 9 ? 1 << (c - 1) : 0;
  });
}

export function primaryColorFromMask(mask: number): number {
  const m = mask & 0x1ff;
  if (m === 0) return 0;
  for (let c = 1; c <= 9; c++) {
    if (m & (1 << (c - 1))) return c;
  }
  return 0;
}

/**
 * Uniform multi-cell color toggle supporting SudokuPad multi-color splitting (stacking) and single-color modes.
 */
export function applyMultiColorToCells(
  session: GameSession,
  cells: readonly number[],
  colorId: number,
  multiColor: boolean
): boolean {
  if (cells.length === 0 || colorId < 1 || colorId > 9) return false;
  const bit = 1 << (colorId - 1);
  if (multiColor) {
    const allHave = cells.every((idx) => ((session.colorMasks[idx] ?? 0) & bit) !== 0);
    for (const idx of cells) {
      const next = allHave ? (session.colorMasks[idx] ?? 0) & ~bit : (session.colorMasks[idx] ?? 0) | bit;
      session.colorMasks[idx] = next;
      session.colors[idx] = primaryColorFromMask(next);
    }
  } else {
    const allExact = cells.every((idx) => (session.colorMasks[idx] ?? 0) === bit);
    const next = allExact ? 0 : bit;
    const primary = allExact ? 0 : colorId;
    for (const idx of cells) {
      session.colorMasks[idx] = next;
      session.colors[idx] = primary;
    }
  }
  return true;
}

/**
 * Authentic SudokuPad 4-layer non-destructive erase:
 * Layer 1: values -> Layer 2: active mode layer -> Layer 3: remaining pencil notes -> Layer 4: colors & quick marks.
 */
export function applyLayeredErase(
  session: GameSession,
  targets: readonly number[],
  entryMode: EntryMode
): { changed: boolean; clearedValues: number[]; layer: 'none' | 'value' | 'mode' | 'notes' | 'visual' } {
  if (targets.length === 0) return { changed: false, clearedValues: [], layer: 'none' };
  const { givens } = session.puzzle;
  const maxD =
    session.puzzle.maxDigit ??
    (session.puzzle.size === 4 || session.puzzle.size === 6 || session.puzzle.size === 12
      ? session.puzzle.size
      : 9);

  // Layer 1: Values only (never wipes colors or notes!)
  const withValue = targets.filter((idx) => givens[idx] === 0 && session.values[idx] !== 0);
  if (withValue.length > 0) {
    for (const idx of withValue) session.values[idx] = 0;
    return { changed: true, clearedValues: withValue, layer: 'value' };
  }

  // Layer 2: Active entryMode layer
  if (entryMode === 'center') {
    const withCenter = targets.filter((idx) => givens[idx] === 0 && session.centerNotes[idx] !== 0);
    if (withCenter.length > 0) {
      for (const idx of withCenter) {
        session.centerNotes[idx] = 0;
        for (let d = 1; d <= maxD; d++) {
          if ((session.cornerNotes[idx] & (1 << d)) === 0) {
            delete session.candidateColors[`${idx}:${d}`];
          }
        }
      }
      return { changed: true, clearedValues: [], layer: 'mode' };
    }
  } else if (entryMode === 'corner') {
    const withCorner = targets.filter((idx) => givens[idx] === 0 && session.cornerNotes[idx] !== 0);
    if (withCorner.length > 0) {
      for (const idx of withCorner) {
        session.cornerNotes[idx] = 0;
        for (let d = 1; d <= maxD; d++) {
          if ((session.centerNotes[idx] & (1 << d)) === 0) {
            delete session.candidateColors[`${idx}:${d}`];
          }
        }
      }
      return { changed: true, clearedValues: [], layer: 'mode' };
    }
  } else if (entryMode === 'color') {
    const withColor = targets.filter((idx) => (session.colorMasks[idx] ?? 0) !== 0 || session.colors[idx] !== 0);
    if (withColor.length > 0) {
      for (const idx of withColor) {
        session.colorMasks[idx] = 0;
        session.colors[idx] = 0;
      }
      return { changed: true, clearedValues: [], layer: 'mode' };
    }
  }

  // Layer 3: Any remaining pencil marks (center or corner), preserving colors & marks
  const withNotes = targets.filter(
    (idx) => givens[idx] === 0 && (session.centerNotes[idx] !== 0 || session.cornerNotes[idx] !== 0)
  );
  if (withNotes.length > 0) {
    for (const idx of withNotes) {
      session.centerNotes[idx] = 0;
      session.cornerNotes[idx] = 0;
      for (let d = 1; d <= maxD; d++) delete session.candidateColors[`${idx}:${d}`];
    }
    return { changed: true, clearedValues: [], layer: 'notes' };
  }

  // Layer 4: Colors & quick marks
  const withVisual = targets.filter(
    (idx) => (session.colorMasks[idx] ?? 0) !== 0 || session.colors[idx] !== 0 || Boolean(session.cellMarks[idx])
  );
  if (withVisual.length > 0) {
    for (const idx of withVisual) {
      session.colorMasks[idx] = 0;
      session.colors[idx] = 0;
      delete session.cellMarks[idx];
    }
    return { changed: true, clearedValues: [], layer: 'visual' };
  }

  return { changed: false, clearedValues: [], layer: 'none' };
}

function sanitizeMoveLog(raw: unknown, cellCount: number, maxDigit: number, cap: number = 2500): MoveLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: MoveLogEntry[] = [];
  const start = Math.max(0, raw.length - cap);
  for (let i = start; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const t = typeof obj.t === 'number' && Number.isFinite(obj.t) && obj.t >= 0 ? Math.floor(obj.t) : 0;
    const c = typeof obj.c === 'number' && Number.isInteger(obj.c) ? obj.c : -1;
    const v = typeof obj.v === 'number' && Number.isInteger(obj.v) ? obj.v : -1;
    if (c >= 0 && c < cellCount && v >= 0 && v <= maxDigit) {
      out.push({ t, c, v });
    }
  }
  return out;
}

export function normalizeSessionNotes(session: GameSession): GameSession {
  const size = session.puzzle.size;
  const maxDigit = session.puzzle.maxDigit ?? (size === 4 || size === 6 || size === 12 ? size : 9);
  const cellCount = size * size;
  const raw = session as unknown as {
    colorMasks?: unknown;
    moveLog?: unknown;
    topNotes?: unknown;
    bottomNotes?: unknown;
    leftNotes?: unknown;
    rightNotes?: unknown;
    edgeScratchNotes?: unknown;
    jointNotes?: unknown;
    scratchpadText?: unknown;
    rowNotes?: unknown;
    colNotes?: unknown;
    candidateColors?: unknown;
    links?: unknown;
    edgeWalls?: unknown;
    cellMarks?: unknown;
    scratchpad?: { rows?: Array<{ memo?: string }>; cols?: Array<{ memo?: string }> };
  };

  session.topNotes = Array.isArray(raw.topNotes)
    ? sanitizeMarginNotes(raw.topNotes, size)
    : new Array<string>(size).fill('');

  session.leftNotes = Array.isArray(raw.leftNotes)
    ? sanitizeMarginNotes(raw.leftNotes, size)
    : new Array<string>(size).fill('');

  if (Array.isArray(raw.rightNotes)) {
    session.rightNotes = sanitizeMarginNotes(raw.rightNotes, size);
  } else if (Array.isArray(raw.rowNotes)) {
    session.rightNotes = sanitizeMarginNotes(raw.rowNotes, size);
  } else if (Array.isArray(raw.scratchpad?.rows)) {
    session.rightNotes = Array.from({ length: size }, (_, i) =>
      typeof raw.scratchpad?.rows?.[i]?.memo === 'string'
        ? raw.scratchpad.rows[i].memo!.slice(0, 20)
        : ''
    );
  } else {
    session.rightNotes = new Array<string>(size).fill('');
  }

  if (Array.isArray(raw.bottomNotes)) {
    session.bottomNotes = sanitizeMarginNotes(raw.bottomNotes, size);
  } else if (Array.isArray(raw.colNotes)) {
    session.bottomNotes = sanitizeMarginNotes(raw.colNotes, size);
  } else if (Array.isArray(raw.scratchpad?.cols)) {
    session.bottomNotes = Array.from({ length: size }, (_, i) =>
      typeof raw.scratchpad?.cols?.[i]?.memo === 'string'
        ? raw.scratchpad.cols[i].memo!.slice(0, 20)
        : ''
    );
  } else {
    session.bottomNotes = new Array<string>(size).fill('');
  }

  session.edgeScratchNotes = sanitizeEdgeScratchNotes(raw.edgeScratchNotes);
  session.jointNotes = sanitizeJointNotes(raw.jointNotes, size);
  if (typeof raw.scratchpadText === 'string' && raw.scratchpadText.length > 0) {
    session.scratchpadText = raw.scratchpadText.slice(0, 2000);
  }
  session.colorMasks = sanitizeColorMasks(raw.colorMasks, session.colors, cellCount);
  for (let i = 0; i < cellCount; i++) {
    if (session.colors[i] === 0 && session.colorMasks[i] !== 0) {
      session.colors[i] = primaryColorFromMask(session.colorMasks[i]);
    }
  }
  session.moveLog = sanitizeMoveLog(raw.moveLog, cellCount, maxDigit, 2500);
  session.candidateColors = sanitizeCandidateColors(raw.candidateColors, cellCount, maxDigit);
  session.links = sanitizeLinks(raw.links, cellCount);
  session.edgeWalls = sanitizeEdgeWalls(raw.edgeWalls, cellCount);
  session.cellMarks = sanitizeCellMarks(raw.cellMarks, cellCount);

  const rawAudit = session as unknown as {
    peakErrorCheckMode?: unknown;
    usedAutoCandidates?: unknown;
    usedBookmarkRestore?: unknown;
  };
  if (
    rawAudit.peakErrorCheckMode === 'strict' ||
    rawAudit.peakErrorCheckMode === 'off' ||
    rawAudit.peakErrorCheckMode === 'conflict' ||
    rawAudit.peakErrorCheckMode === 'solution'
  ) {
    session.peakErrorCheckMode = rawAudit.peakErrorCheckMode;
  } else {
    delete session.peakErrorCheckMode;
  }
  const usedAuto = Boolean(rawAudit.usedAutoCandidates || session.autoCandidatesUsed);
  session.autoCandidatesUsed = usedAuto;
  session.usedAutoCandidates = usedAuto;
  session.usedBookmarkRestore = Boolean(rawAudit.usedBookmarkRestore);

  return session;
}

export function createFreshSession(
  puzzle: PuzzleData,
  initialErrorCheckMode: ErrorCheckMode = 'conflict'
): GameSession {
  const n = puzzle.size * puzzle.size;
  return {
    puzzle,
    values: puzzle.givens.slice(),
    centerNotes: new Array<number>(n).fill(0),
    cornerNotes: new Array<number>(n).fill(0),
    colors: new Array<number>(n).fill(0),
    colorMasks: new Array<number>(n).fill(0),
    moveLog: [],
    candidateColors: {},
    links: [],
    edgeWalls: [],
    jointNotes: {},
    cellMarks: {},
    killerEliminated: {},
    topNotes: new Array<string>(puzzle.size).fill(''),
    bottomNotes: new Array<string>(puzzle.size).fill(''),
    leftNotes: new Array<string>(puzzle.size).fill(''),
    rightNotes: new Array<string>(puzzle.size).fill(''),
    edgeScratchNotes: {},
    undoStack: [],
    redoStack: [],
    bookmark: null,
    elapsedSeconds: 0,
    mistakes: 0,
    hintsUsed: 0,
    autoCandidatesUsed: false,
    peakErrorCheckMode: initialErrorCheckMode,
    usedAutoCandidates: false,
    usedBookmarkRestore: false,
    completed: false,
    updatedAt: Date.now(),
  };
}

const VALID_VARIANTS = new Set<string>(VARIANTS.map((v) => v.id));

function sanitizeToolPanels(raw: unknown): Record<ToolPanelId, boolean> {
  const def = createDefaultToolPanels();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  // Backward compatibility: old 'coloring' key maps to cellColor
  if (typeof r.coloring === 'boolean') {
    def.cellColor = r.coloring;
  }
  for (const id of ALL_TOOL_PANEL_IDS) {
    if (typeof r[id] === 'boolean') {
      def[id] = r[id] as boolean;
    }
  }
  return def;
}

function sanitizePreferences(raw: unknown): UserPreferences {
  const def = createDefaultPreferences();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  const theme = r.theme === 'paper' || r.theme === 'bamboo' || r.theme === 'night' ? r.theme : def.theme;
  const errorCheckMode =
    r.errorCheckMode === 'strict' ||
    r.errorCheckMode === 'off' ||
    r.errorCheckMode === 'conflict' ||
    r.errorCheckMode === 'solution'
      ? r.errorCheckMode
      : def.errorCheckMode;
  const inputDirection =
    r.inputDirection === 'cell-first' || r.inputDirection === 'digit-first'
      ? r.inputDirection
      : def.inputDirection;
  const lastVariant =
    typeof r.lastVariant === 'string' && VALID_VARIANTS.has(r.lastVariant)
      ? (r.lastVariant as VariantId)
      : def.lastVariant;
  const lastDifficulty =
    r.lastDifficulty === 'beginner' ||
    r.lastDifficulty === 'intermediate' ||
    r.lastDifficulty === 'expert' ||
    r.lastDifficulty === 'master' ||
    r.lastDifficulty === 'grandmaster'
      ? (r.lastDifficulty as Difficulty)
      : def.lastDifficulty;

  return {
    theme,
    largeFont: typeof r.largeFont === 'boolean' ? r.largeFont : def.largeFont,
    soundEnabled: typeof r.soundEnabled === 'boolean' ? r.soundEnabled : def.soundEnabled,
    errorCheckMode,
    inputDirection,
    autoCleanNotes: typeof r.autoCleanNotes === 'boolean' ? r.autoCleanNotes : def.autoCleanNotes,
    highlightPeers: typeof r.highlightPeers === 'boolean' ? r.highlightPeers : def.highlightPeers,
    highlightSameDigit:
      typeof r.highlightSameDigit === 'boolean' ? r.highlightSameDigit : def.highlightSameDigit,
    lastVariant,
    lastDifficulty,
    showRulers: typeof r.showRulers === 'boolean' ? r.showRulers : def.showRulers,
    showMarginNotes: typeof r.showMarginNotes === 'boolean' ? r.showMarginNotes : def.showMarginNotes,
    allowRightDragPan: typeof r.allowRightDragPan === 'boolean' ? r.allowRightDragPan : false,
    selectionMode:
      r.selectionMode === 'sticky' || r.selectionMode === 'sudokupad' || r.selectionMode === 'auto'
        ? r.selectionMode
        : 'auto',
    dismissedLandscapeTip: typeof r.dismissedLandscapeTip === 'boolean' ? r.dismissedLandscapeTip : false,
    toolPreset:
      r.toolPreset === 'minimal' ||
      r.toolPreset === 'recommended' ||
      r.toolPreset === 'expanded' ||
      r.toolPreset === 'custom'
        ? (r.toolPreset as ToolPresetMode)
        : def.toolPreset,
    toolPanels: sanitizeToolPanels(r.toolPanels),
  };
}

export function isValidSession(raw: unknown): raw is GameSession {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Record<string, unknown>;
  const p = s.puzzle as Record<string, unknown> | undefined;
  if (!p || typeof p !== 'object') return false;
  if (typeof p.variant !== 'string' || !VALID_VARIANTS.has(p.variant)) return false;
  if (typeof p.size !== 'number' || !VALID_GRID_SIZES.has(p.size)) return false;
  const len = p.size * p.size;
  if (!Array.isArray(p.givens) || p.givens.length !== len) return false;
  if (!Array.isArray(p.solution) || p.solution.length !== len) return false;
  if (!Array.isArray(s.values) || s.values.length !== len) return false;
  if (!Array.isArray(s.centerNotes) || s.centerNotes.length !== len) return false;
  if (!Array.isArray(s.cornerNotes) || s.cornerNotes.length !== len) return false;
  if (!Array.isArray(s.colors) || s.colors.length !== len) return false;
  return true;
}

export function sanitizeStore(raw: unknown): PersistedStore | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'omni-sudoku' || obj.schemaVersion !== 1) return null;

  const store = createEmptyStore();
  store.preferences = sanitizePreferences(obj.preferences);
  if (typeof obj.exportedAt === 'number') store.exportedAt = obj.exportedAt;

  if (obj.sessions && typeof obj.sessions === 'object') {
    const rawSessions = obj.sessions as Record<string, unknown>;
    for (const [k, v] of Object.entries(rawSessions)) {
      if (VALID_VARIANTS.has(k) && isValidSession(v)) {
        store.sessions[k as VariantId] = normalizeSessionNotes(v);
      }
    }
  }

  if (isValidSession(obj.dailySession)) {
    store.dailySession = normalizeSessionNotes(obj.dailySession);
  }

  if (Array.isArray(obj.records)) {
    const validRecords: RecordEntry[] = [];
    for (const item of obj.records) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as RecordEntry).id === 'string' &&
        VALID_VARIANTS.has((item as RecordEntry).variant) &&
        typeof (item as RecordEntry).elapsedSeconds === 'number'
      ) {
        const rec = item as RecordEntry;
        const cleanRec: RecordEntry = { ...rec };
        if (
          cleanRec.peakErrorCheckMode !== 'strict' &&
          cleanRec.peakErrorCheckMode !== 'off' &&
          cleanRec.peakErrorCheckMode !== 'conflict' &&
          cleanRec.peakErrorCheckMode !== 'solution'
        ) {
          delete cleanRec.peakErrorCheckMode;
        }
        if (cleanRec.usedAutoCandidates !== undefined) {
          cleanRec.usedAutoCandidates = Boolean(cleanRec.usedAutoCandidates);
        }
        if (cleanRec.usedBookmarkRestore !== undefined) {
          cleanRec.usedBookmarkRestore = Boolean(cleanRec.usedBookmarkRestore);
        }
        if (rec.boardSnap && Array.isArray(rec.moveLog)) {
          const sz = rec.boardSnap.size;
          const md = rec.boardSnap.maxDigit ?? (sz === 4 || sz === 6 || sz === 12 ? sz : 9);
          cleanRec.moveLog = sanitizeMoveLog(rec.moveLog, sz * sz, md, 1500);
        } else {
          delete cleanRec.moveLog;
        }
        validRecords.push(cleanRec);
      }
    }
    store.records = validRecords;
  }

  if (obj.dailyCompleted && typeof obj.dailyCompleted === 'object') {
    const dc = obj.dailyCompleted as Record<string, unknown>;
    for (const [dateKey, rec] of Object.entries(dc)) {
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(dateKey) &&
        rec &&
        typeof rec === 'object' &&
        VALID_VARIANTS.has((rec as DailyRecord).variant)
      ) {
        store.dailyCompleted[dateKey] = rec as DailyRecord;
      }
    }
  }

  return store;
}

export function loadStore(): PersistedStore {
  try {
    if (typeof localStorage === 'undefined') return createEmptyStore();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyStore();
    const parsed = JSON.parse(raw);
    const loaded = sanitizeStore(parsed) ?? createEmptyStore();
    if (loaded.preferences.toolPreset === 'recommended') {
      loaded.preferences.toolPreset = 'expanded';
      for (const id of ALL_TOOL_PANEL_IDS) loaded.preferences.toolPanels[id] = true;
    }
    return loaded;
  } catch {
    return createEmptyStore();
  }
}

export function saveStore(store: PersistedStore): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const compact: PersistedStore = {
      ...store,
      appVersion: APP_VERSION,
      sessions: Object.fromEntries(
        Object.entries(store.sessions).map(([k, s]) => [
          k,
          s
            ? {
                ...s,
                undoStack: s.undoStack.slice(-120),
                redoStack: s.redoStack.slice(-60),
                moveLog: (s.moveLog ?? []).slice(-2500),
              }
            : s,
        ])
      ),
      dailySession: store.dailySession
        ? {
            ...store.dailySession,
            undoStack: store.dailySession.undoStack.slice(-120),
            redoStack: store.dailySession.redoStack.slice(-60),
            moveLog: (store.dailySession.moveLog ?? []).slice(-2500),
          }
        : null,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function addCompletionRecord(store: PersistedStore, entry: RecordEntry): void {
  store.records.push(entry);
  const buckets = new Map<string, RecordEntry[]>();
  for (const r of store.records) {
    const key = `${r.variant}:${r.difficulty}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(r);
  }
  const merged: RecordEntry[] = [];
  for (const list of buckets.values()) {
    list.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds || a.completedAt - b.completedAt);
    merged.push(...list.slice(0, 50));
  }
  merged.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds || b.completedAt - a.completedAt);
  store.records = merged;
}

export function getTopRecords(
  store: PersistedStore,
  variantFilter: VariantId | 'all',
  difficultyFilter: Difficulty | 'all',
  limit: number = 50
): RecordEntry[] {
  return store.records
    .filter((r) => {
      if (variantFilter !== 'all' && r.variant !== variantFilter) return false;
      if (difficultyFilter !== 'all' && r.difficulty !== difficultyFilter) return false;
      return true;
    })
    .sort((a, b) => a.elapsedSeconds - b.elapsedSeconds || b.completedAt - a.completedAt)
    .slice(0, limit);
}
