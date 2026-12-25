import type {
  DailyRecord,
  Difficulty,
  GameSession,
  PersistedStore,
  PuzzleData,
  RecordEntry,
  UserPreferences,
  VariantId,
} from '../core/types.ts';
import { APP_VERSION, VARIANTS } from '../core/variants.ts';

export const STORAGE_KEY = 'omni_sudoku_store_v1';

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

function sanitizeMarginNotes(raw: unknown, size: 6 | 9): string[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: size }, (_, i) => {
    const val = arr[i];
    return typeof val === 'string' ? val.slice(0, 20) : '';
  });
}

export function normalizeSessionNotes(session: GameSession): GameSession {
  const size = session.puzzle.size;
  const raw = session as unknown as {
    rowNotes?: unknown;
    colNotes?: unknown;
    scratchpad?: { rows?: Array<{ memo?: string }>; cols?: Array<{ memo?: string }> };
  };

  if (Array.isArray(raw.rowNotes)) {
    session.rowNotes = sanitizeMarginNotes(raw.rowNotes, size);
  } else if (Array.isArray(raw.scratchpad?.rows)) {
    session.rowNotes = Array.from({ length: size }, (_, i) =>
      typeof raw.scratchpad?.rows?.[i]?.memo === 'string'
        ? raw.scratchpad.rows[i].memo!.slice(0, 20)
        : ''
    );
  } else {
    session.rowNotes = new Array<string>(size).fill('');
  }

  if (Array.isArray(raw.colNotes)) {
    session.colNotes = sanitizeMarginNotes(raw.colNotes, size);
  } else if (Array.isArray(raw.scratchpad?.cols)) {
    session.colNotes = Array.from({ length: size }, (_, i) =>
      typeof raw.scratchpad?.cols?.[i]?.memo === 'string'
        ? raw.scratchpad.cols[i].memo!.slice(0, 20)
        : ''
    );
  } else {
    session.colNotes = new Array<string>(size).fill('');
  }

  return session;
}

export function createFreshSession(puzzle: PuzzleData): GameSession {
  const n = puzzle.size * puzzle.size;
  return {
    puzzle,
    values: puzzle.givens.slice(),
    centerNotes: new Array<number>(n).fill(0),
    cornerNotes: new Array<number>(n).fill(0),
    colors: new Array<number>(n).fill(0),
    killerEliminated: {},
    rowNotes: new Array<string>(puzzle.size).fill(''),
    colNotes: new Array<string>(puzzle.size).fill(''),
    undoStack: [],
    redoStack: [],
    bookmark: null,
    elapsedSeconds: 0,
    mistakes: 0,
    hintsUsed: 0,
    autoCandidatesUsed: false,
    completed: false,
    updatedAt: Date.now(),
  };
}

const VALID_VARIANTS = new Set<string>(VARIANTS.map((v) => v.id));

function sanitizePreferences(raw: unknown): UserPreferences {
  const def = createDefaultPreferences();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  const theme = r.theme === 'paper' || r.theme === 'bamboo' || r.theme === 'night' ? r.theme : def.theme;
  const errorCheckMode =
    r.errorCheckMode === 'off' || r.errorCheckMode === 'conflict' || r.errorCheckMode === 'solution'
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
    r.lastDifficulty === 'master'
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
  };
}

export function isValidSession(raw: unknown): raw is GameSession {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Record<string, unknown>;
  const p = s.puzzle as Record<string, unknown> | undefined;
  if (!p || typeof p !== 'object') return false;
  if (typeof p.variant !== 'string' || !VALID_VARIANTS.has(p.variant)) return false;
  if (p.size !== 6 && p.size !== 9) return false;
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
        validRecords.push(item as RecordEntry);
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
    return sanitizeStore(parsed) ?? createEmptyStore();
  } catch {
    return createEmptyStore();
  }
}

export function saveStore(store: PersistedStore): void {
  try {
    if (typeof localStorage === 'undefined') return;
    // Trim undoStack per stored session to max 120 entries so storage stays light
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
              }
            : s,
        ])
      ),
      dailySession: store.dailySession
        ? {
            ...store.dailySession,
            undoStack: store.dailySession.undoStack.slice(-120),
            redoStack: store.dailySession.redoStack.slice(-60),
          }
        : null,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore quota errors gracefully
  }
}

/**
 * Adds a completion record, keeping up to 50 fastest entries per (variant, difficulty) bucket
 * so Top 50 filtering works cleanly for every variant/difficulty combination.
 */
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
