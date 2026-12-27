import type { ErrorCheckMode } from '../core/types.ts';

export const ERROR_CHECK_RANK: Record<ErrorCheckMode, number> = {
  strict: 0,
  off: 1,
  conflict: 2,
  solution: 3,
};

export interface ErrorCheckTierMeta {
  id: ErrorCheckMode;
  label: string;
  desc: string;
  tone: AssistBadge['tone'];
}

export const ERROR_CHECK_TIERS: readonly ErrorCheckTierMeta[] = [
  { id: 'strict', label: '硬核', desc: '无查错 · 无满行提醒 · 隐余数 · 手动交卷', tone: 'strict' },
  { id: 'off', label: '中核', desc: '无查错 · 有满行/余数提醒 · 自动判胜', tone: 'pure' },
  { id: 'conflict', label: '轻核', desc: '标规则冲突 · 有满行/余数提醒', tone: 'warn' },
  { id: 'solution', label: '无核', desc: '直标答案错 · 有满行/余数提醒', tone: 'assist' },
] as const;

export const ERROR_CHECK_TIER_MAP: Record<ErrorCheckMode, ErrorCheckTierMeta> = {
  strict: ERROR_CHECK_TIERS[0],
  off: ERROR_CHECK_TIERS[1],
  conflict: ERROR_CHECK_TIERS[2],
  solution: ERROR_CHECK_TIERS[3],
};

export function maxErrorCheckMode(a: ErrorCheckMode, b: ErrorCheckMode): ErrorCheckMode {
  return ERROR_CHECK_RANK[b] > ERROR_CHECK_RANK[a] ? b : a;
}

export interface AssistBadge {
  label: string;
  tone: 'strict' | 'pure' | 'warn' | 'assist';
}

export interface RunAuditInput {
  hintsUsed: number;
  peakErrorCheckMode?: ErrorCheckMode;
  usedAutoCandidates?: boolean;
  usedBookmarkRestore?: boolean;
}

export interface RunAuditResult {
  errorCheckTier: 'strict' | 'off' | 'conflict' | 'solution' | 'legacy';
  errorCheckLabel: string;
  assistBadges: AssistBadge[];
  isPureHardcore: boolean;
  honorTag: string;
}

/**
 * Single source of truth for auditing run integrity across Victory Modal,
 * Top 50 Leaderboard, and exported 1080x720 PNG Posters.
 * Tiers: 硬核 (strict, 0) < 中核 (off, 1) < 轻核 (conflict, 2) < 无核 (solution, 3).
 * NEVER grants "零辅助" / "纯推理" unless zero hints, zero auto-candidates, and zero bookmark restores were used.
 */
export function auditRunIntegrity(rec: RunAuditInput): RunAuditResult {
  const hints = Math.max(0, Math.floor(rec.hintsUsed || 0));
  const usedAuto = Boolean(rec.usedAutoCandidates);
  const usedBm = Boolean(rec.usedBookmarkRestore);
  const peak = rec.peakErrorCheckMode;

  let errorCheckTier: RunAuditResult['errorCheckTier'];
  let errorCheckLabel: string;
  let tierTone: AssistBadge['tone'];

  if (peak && ERROR_CHECK_TIER_MAP[peak]) {
    errorCheckTier = peak;
    errorCheckLabel = ERROR_CHECK_TIER_MAP[peak].label;
    tierTone = ERROR_CHECK_TIER_MAP[peak].tone;
  } else {
    errorCheckTier = 'legacy';
    errorCheckLabel = '旧版';
    tierTone = 'warn';
  }

  const assistBadges: AssistBadge[] = [{ label: errorCheckLabel, tone: tierTone }];
  const usedAssistNames: string[] = [];

  if (usedAuto) {
    assistBadges.push({ label: '自动候选', tone: 'assist' });
    usedAssistNames.push('自动候选');
  }
  if (hints > 0) {
    assistBadges.push({ label: `提示 ×${hints}`, tone: 'assist' });
    usedAssistNames.push(`提示 ×${hints}`);
  }
  if (usedBm) {
    assistBadges.push({ label: '快照回档', tone: 'assist' });
    usedAssistNames.push('快照回档');
  }

  const isPureHardcore = (peak === 'strict' || peak === 'off') && hints === 0 && !usedAuto && !usedBm;

  let honorTag: string;
  if (peak === undefined) {
    honorTag = hints === 0 ? '旧版纪录 · 零提示' : `旧版纪录 · 提示 ×${hints}`;
  } else if (usedAssistNames.length === 0) {
    if (peak === 'strict') honorTag = '硬核 · 零辅助盲解';
    else if (peak === 'off') honorTag = '中核 · 零辅助推理';
    else if (peak === 'conflict') honorTag = '轻核 · 零提示通关';
    else honorTag = '无核 · 零提示通关';
  } else {
    honorTag = `${errorCheckLabel} · ${usedAssistNames.join(' + ')}`;
  }

  return {
    errorCheckTier,
    errorCheckLabel,
    assistBadges,
    isPureHardcore,
    honorTag,
  };
}
