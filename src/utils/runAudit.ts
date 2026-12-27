import type { ErrorCheckMode } from '../core/types.ts';

export const ERROR_CHECK_RANK: Record<ErrorCheckMode, number> = {
  strict: 0,
  off: 1,
  conflict: 2,
  solution: 3,
};

export function maxErrorCheckMode(a: ErrorCheckMode, b: ErrorCheckMode): ErrorCheckMode {
  return ERROR_CHECK_RANK[b] > ERROR_CHECK_RANK[a] ? b : a;
}

export interface AssistBadge {
  label: string;
  tone: 'pure' | 'warn' | 'assist';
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
 * NEVER grants "极致硬核" / "纯硬核" / "零提示纯推理" unless peakErrorCheckMode is
 * 'strict' or 'off' AND zero hints, zero auto-candidates, and zero bookmark restores were used.
 */
export function auditRunIntegrity(rec: RunAuditInput): RunAuditResult {
  const hints = Math.max(0, Math.floor(rec.hintsUsed || 0));
  const usedAuto = Boolean(rec.usedAutoCandidates);
  const usedBm = Boolean(rec.usedBookmarkRestore);
  const peak = rec.peakErrorCheckMode;

  let errorCheckTier: RunAuditResult['errorCheckTier'];
  let errorCheckLabel: string;
  let tierTone: AssistBadge['tone'];

  if (peak === 'strict') {
    errorCheckTier = 'strict';
    errorCheckLabel = '完全关闭（交卷）';
    tierTone = 'pure';
  } else if (peak === 'off') {
    errorCheckTier = 'off';
    errorCheckLabel = '无查错（含绿波）';
    tierTone = 'pure';
  } else if (peak === 'conflict') {
    errorCheckTier = 'conflict';
    errorCheckLabel = '规则冲突';
    tierTone = 'warn';
  } else if (peak === 'solution') {
    errorCheckTier = 'solution';
    errorCheckLabel = '终盘标错';
    tierTone = 'assist';
  } else {
    errorCheckTier = 'legacy';
    errorCheckLabel = '查错: 旧版未记';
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
  if (isPureHardcore) {
    honorTag = peak === 'strict' ? '极致硬核 · 零提示盲解' : '纯硬核 · 零辅助推理';
  } else if (peak === undefined) {
    honorTag = hints === 0 ? '旧版纪录 · 零提示' : `旧版纪录 · 提示 ×${hints}`;
  } else if (usedAssistNames.length === 0) {
    honorTag = peak === 'conflict' ? '规则冲突 · 零提示' : '终盘标错 · 零提示';
  } else {
    const prefix =
      peak === 'solution' ? '终盘标错' : peak === 'conflict' ? '规则冲突' : '辅助通关';
    honorTag = `${prefix} · ${usedAssistNames.join(' + ')}`;
  }

  return {
    errorCheckTier,
    errorCheckLabel,
    assistBadges,
    isPureHardcore,
    honorTag,
  };
}
