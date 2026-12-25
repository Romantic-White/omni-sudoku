import type { PersistedStore, VariantId } from '../core/types.ts';
import { APP_VERSION, VARIANT_MAP } from '../core/variants.ts';
import { hashStringFNV1a } from '../core/prng.ts';
import { sanitizeStore } from './storage.ts';

export const SAVE_CODE_PREFIX = 'OMNI1:';

function utf8ToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary);
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64url: string): string {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function fnv1aHex(str: string): string {
  return hashStringFNV1a(str).toString(16).padStart(8, '0');
}

/**
 * Strip heavy undo/redo history when creating a compact cross-device save payload,
 * while preserving all 12 variant active boards, notes, colors, bookmarks, records, daily check-ins, and preferences.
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

export function exportSaveCode(store: PersistedStore): string {
  const portable = buildPortablePayload(store);
  const json = JSON.stringify(portable);
  const payload = utf8ToBase64Url(json);
  const checksum = fnv1aHex(payload);
  return `${SAVE_CODE_PREFIX}${checksum}:${payload}`;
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

export function parseSaveCode(input: string): ParseSaveResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: '请输入存档码后再校验。' };
  }
  if (!trimmed.startsWith(SAVE_CODE_PREFIX)) {
    // Reject codes from other games clearly
    if (/^[A-Z0-9_-]{3,12}:/.test(trimmed)) {
      return { ok: false, error: '检测到非《万象数独》的跨游戏存档码，已拒绝导入。' };
    }
    return { ok: false, error: '存档码格式无效，必须以 OMNI1: 开头。' };
  }

  const rest = trimmed.slice(SAVE_CODE_PREFIX.length);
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

  try {
    const jsonStr = base64UrlToUtf8(payload);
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

export function parseSaveJson(jsonText: string): ParseSaveResult {
  const trimmed = jsonText.trim();
  if (!trimmed) {
    return { ok: false, error: '文件内容为空。' };
  }
  // Also allow pasting an OMNI1: single-line code directly into a .txt/.json file
  if (trimmed.startsWith(SAVE_CODE_PREFIX)) {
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
