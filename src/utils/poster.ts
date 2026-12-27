import type { ErrorCheckMode, GameSession, RecordEntry, ThemeId } from '../core/types.ts';
import {
  APP_AUTHOR,
  APP_VERSION,
  DIFFICULTY_MAP,
  formatSymbol,
  getSubgridsForVariant,
  VARIANT_MAP,
} from '../core/variants.ts';
import { getWindokuWindowIndex } from '../core/solver.ts';
import { auditRunIntegrity } from './runAudit.ts';

interface PosterPalette {
  bg: string;
  bgAccent: string;
  card: string;
  border: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  boardBg: string;
  gridThin: string;
  gridThick: string;
  givenInk: string;
  userInk: string;
}

const PALETTES: Record<ThemeId, PosterPalette> = {
  paper: {
    bg: '#F4EDE0',
    bgAccent: '#EAE0CE',
    card: '#FBF8F1',
    border: '#D5C7AE',
    ink: '#2A231C',
    muted: '#746757',
    accent: '#B84A39',
    accentSoft: 'rgba(184, 74, 57, 0.12)',
    boardBg: '#FFFDF8',
    gridThin: '#D8CCB8',
    gridThick: '#4A3F34',
    givenInk: '#2A231C',
    userInk: '#B84A39',
  },
  bamboo: {
    bg: '#E8F0E9',
    bgAccent: '#DCE8DE',
    card: '#F5FAF6',
    border: '#B9CEBE',
    ink: '#1C2E24',
    muted: '#557061',
    accent: '#2B7A58',
    accentSoft: 'rgba(43, 122, 88, 0.13)',
    boardBg: '#FAFDFB',
    gridThin: '#C3D6C7',
    gridThick: '#284235',
    givenInk: '#1C2E24',
    userInk: '#2B7A58',
  },
  night: {
    bg: '#161A1E',
    bgAccent: '#1E242B',
    card: '#20262D',
    border: '#353F4B',
    ink: '#EBE5D8',
    muted: '#96A0AB',
    accent: '#D89A5B',
    accentSoft: 'rgba(216, 154, 91, 0.16)',
    boardBg: '#1A2026',
    gridThin: '#313B47',
    gridThick: '#8D9AA8',
    givenInk: '#EBE5D8',
    userInk: '#E3AA6D',
  },
};

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderVictoryPosterDataUrl(
  session: GameSession,
  theme: ThemeId,
  errorCheckMode: ErrorCheckMode
): string {
  const W = 1080;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const p = PALETTES[theme];
  const { puzzle } = session;
  const vMeta = VARIANT_MAP[puzzle.variant];
  const dMeta = DIFFICULTY_MAP[puzzle.difficulty];

  // Background
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative frame & corner grain bands
  ctx.fillStyle = p.bgAccent;
  ctx.fillRect(0, 0, W, 14);
  ctx.fillRect(0, H - 14, W, 14);

  // Main card container
  drawRoundedRect(ctx, 40, 40, W - 80, H - 80, 24);
  ctx.fillStyle = p.card;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = p.border;
  ctx.stroke();

  // Left column: Title, metrics, badges
  const leftX = 88;
  ctx.fillStyle = p.accent;
  ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('OMNI SUDOKU · 通关战报', leftX, 110);

  ctx.fillStyle = p.ink;
  ctx.font = '700 44px "Songti SC", "Noto Serif SC", "Microsoft YaHei", serif';
  ctx.fillText('万象数独', leftX, 166);

  // Variant & Difficulty pill row
  const pillY = 196;
  drawRoundedRect(ctx, leftX, pillY, 176, 40, 20);
  ctx.fillStyle = p.accent;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 19px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(vMeta.name, leftX + 88, pillY + 27);

  drawRoundedRect(ctx, leftX + 190, pillY, 108, 40, 20);
  ctx.fillStyle = p.accentSoft;
  ctx.fill();
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = p.accent;
  ctx.fillText(`${dMeta.name}级`, leftX + 190 + 54, pillY + 27);
  ctx.textAlign = 'left';

  // Time showcase box
  const metricY = 270;
  drawRoundedRect(ctx, leftX, metricY, 396, 132, 18);
  ctx.fillStyle = p.bg;
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = p.muted;
  ctx.font = '500 16px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('本次通关用时', leftX + 26, metricY + 38);

  ctx.fillStyle = p.ink;
  ctx.font = '700 54px "JetBrains Mono", "Consolas", monospace';
  ctx.fillText(formatDuration(session.elapsedSeconds), leftX + 26, metricY + 104);

  // Secondary stats
  ctx.fillStyle = p.muted;
  ctx.font = '500 17px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(
    `提示次数：${session.hintsUsed}   ·   标错记录：${session.mistakes}`,
    leftX,
    metricY + 168
  );

  // Honest Run-Integrity Audit Badges (Never fake "纯硬核" / "零提示纯推理"!)
  const audit = auditRunIntegrity({
    hintsUsed: session.hintsUsed,
    peakErrorCheckMode: session.peakErrorCheckMode ?? errorCheckMode,
    usedAutoCandidates: Boolean(session.usedAutoCandidates || session.autoCandidatesUsed),
    usedBookmarkRestore: Boolean(session.usedBookmarkRestore),
  });
  const badges: string[] = [`✦ ${audit.honorTag}`];
  for (const b of audit.assistBadges) badges.push(b.label);
  if (session.mistakes === 0 && audit.errorCheckTier !== 'off') badges.push('零错通关');
  if (puzzle.dailyDate) badges.push(`每日精选 ${puzzle.dailyDate}`);

  let bx = leftX;
  let by = 466;
  ctx.font = '600 15px "PingFang SC", "Microsoft YaHei", sans-serif';
  for (const label of badges.slice(0, 5)) {
    const tw = ctx.measureText(label).width + 24;
    if (bx + tw > leftX + 420) {
      bx = leftX;
      by += 40;
    }
    drawRoundedRect(ctx, bx, by, tw, 32, 16);
    ctx.fillStyle = p.accentSoft;
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.fillText(label, bx + 12, by + 21);
    bx += tw + 8;
  }

  // Footer signature
  const dateObj = new Date(session.completedAt ?? Date.now());
  const dateText = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(
    dateObj.getDate()
  ).padStart(2, '0')} ${String(dateObj.getHours()).padStart(2, '0')}:${String(
    dateObj.getMinutes()
  ).padStart(2, '0')}`;
  ctx.fillStyle = p.muted;
  ctx.font = '500 15px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`完成于 ${dateText}`, leftX, 608);
  ctx.fillStyle = p.ink;
  ctx.font = '600 16px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`万象数独 ${APP_VERSION}  ·  ${APP_AUTHOR}`, leftX, 638);

  // Right column: Miniature solved board
  const boardSize = 468;
  const boardX = W - 86 - boardSize;
  const boardY = Math.round((H - boardSize) / 2);
  const n = puzzle.size;
  const cellPx = boardSize / n;

  drawRoundedRect(ctx, boardX - 10, boardY - 10, boardSize + 20, boardSize + 20, 16);
  ctx.fillStyle = p.boardBg;
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Variant cell backgrounds
  const jigsawColors = [
    'rgba(184,74,57,0.10)',
    'rgba(61,139,102,0.10)',
    'rgba(58,114,158,0.10)',
    'rgba(184,132,40,0.10)',
    'rgba(130,90,165,0.10)',
    'rgba(52,140,140,0.10)',
    'rgba(190,95,120,0.10)',
    'rgba(115,135,65,0.10)',
    'rgba(135,105,80,0.10)',
  ];

  for (let i = 0; i < n * n; i++) {
    const r = Math.floor(i / n);
    const c = i % n;
    const x = boardX + c * cellPx;
    const y = boardY + r * cellPx;

    if (puzzle.variant === 'diagonal' && (r === c || r + c === n - 1)) {
      ctx.fillStyle = p.accentSoft;
      ctx.fillRect(x, y, cellPx, cellPx);
    } else if (puzzle.variant === 'windoku' && getWindokuWindowIndex(i) >= 0) {
      ctx.fillStyle = p.accentSoft;
      ctx.fillRect(x, y, cellPx, cellPx);
    } else if (puzzle.variant === 'jigsaw' && puzzle.constraints.jigsawRegions) {
      ctx.fillStyle = jigsawColors[puzzle.constraints.jigsawRegions[i] % 9];
      ctx.fillRect(x, y, cellPx, cellPx);
    }

    if (puzzle.variant === 'oddeven' && puzzle.constraints.oddEven?.[i]) {
      ctx.fillStyle = p.accentSoft;
      if (puzzle.constraints.oddEven[i] === 1) {
        ctx.beginPath();
        ctx.arc(x + cellPx / 2, y + cellPx / 2, cellPx * 0.34, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(x + cellPx * 0.16, y + cellPx * 0.16, cellPx * 0.68, cellPx * 0.68);
      }
    }
  }

  // Thermometers (under numbers)
  if (puzzle.constraints.thermos) {
    ctx.strokeStyle = p.accentSoft;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of puzzle.constraints.thermos) {
      const b0 = path[0];
      ctx.beginPath();
      ctx.arc(
        boardX + ((b0 % n) + 0.5) * cellPx,
        boardY + (Math.floor(b0 / n) + 0.5) * cellPx,
        cellPx * 0.34,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = p.accentSoft;
      ctx.fill();
      ctx.beginPath();
      path.forEach((cell, idx) => {
        const cx = boardX + ((cell % n) + 0.5) * cellPx;
        const cy = boardY + (Math.floor(cell / n) + 0.5) * cellPx;
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.lineWidth = cellPx * 0.22;
      ctx.stroke();
    }
  }

  // Thin grid lines & thick borders (handles 4x4, 6x6, 9x9, 12x12, Twin 15x15, Samurai 21x21)
  const active = puzzle.activeCells;
  const subgrids = puzzle.subgrids;

  if (subgrids && subgrids.length > 0) {
    for (const sg of subgrids) {
      const sx = boardX + sg.c0 * cellPx;
      const sy = boardY + sg.r0 * cellPx;
      const sw = 9 * cellPx;
      ctx.strokeStyle = p.gridThin;
      ctx.lineWidth = 0.8;
      for (let k = 1; k < 9; k++) {
        ctx.beginPath();
        ctx.moveTo(sx + k * cellPx, sy);
        ctx.lineTo(sx + k * cellPx, sy + sw);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx, sy + k * cellPx);
        ctx.lineTo(sx + sw, sy + k * cellPx);
        ctx.stroke();
      }
      ctx.strokeStyle = p.gridThick;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy, sw, sw);
      for (let k = 3; k < 9; k += 3) {
        ctx.beginPath();
        ctx.moveTo(sx + k * cellPx, sy);
        ctx.lineTo(sx + k * cellPx, sy + sw);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx, sy + k * cellPx);
        ctx.lineTo(sx + sw, sy + k * cellPx);
        ctx.stroke();
      }
    }
  } else {
    ctx.strokeStyle = p.gridThin;
    ctx.lineWidth = 1;
    for (let k = 1; k < n; k++) {
      ctx.beginPath();
      ctx.moveTo(boardX + k * cellPx, boardY);
      ctx.lineTo(boardX + k * cellPx, boardY + boardSize);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(boardX, boardY + k * cellPx);
      ctx.lineTo(boardX + boardSize, boardY + k * cellPx);
      ctx.stroke();
    }

    ctx.strokeStyle = p.gridThick;
    ctx.lineWidth = 2.6;
    ctx.strokeRect(boardX, boardY, boardSize, boardSize);
    if (puzzle.variant === 'jigsaw' && puzzle.constraints.jigsawRegions) {
      const reg = puzzle.constraints.jigsawRegions;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const cur = reg[r * n + c];
          if (c + 1 < n && reg[r * n + c + 1] !== cur) {
            ctx.beginPath();
            ctx.moveTo(boardX + (c + 1) * cellPx, boardY + r * cellPx);
            ctx.lineTo(boardX + (c + 1) * cellPx, boardY + (r + 1) * cellPx);
            ctx.stroke();
          }
          if (r + 1 < n && reg[(r + 1) * n + c] !== cur) {
            ctx.beginPath();
            ctx.moveTo(boardX + c * cellPx, boardY + (r + 1) * cellPx);
            ctx.lineTo(boardX + (c + 1) * cellPx, boardY + (r + 1) * cellPx);
            ctx.stroke();
          }
        }
      }
    } else {
      for (let c = puzzle.boxCols; c < n; c += puzzle.boxCols) {
        ctx.beginPath();
        ctx.moveTo(boardX + c * cellPx, boardY);
        ctx.lineTo(boardX + c * cellPx, boardY + boardSize);
        ctx.stroke();
      }
      for (let r = puzzle.boxRows; r < n; r += puzzle.boxRows) {
        ctx.beginPath();
        ctx.moveTo(boardX, boardY + r * cellPx);
        ctx.lineTo(boardX + boardSize, boardY + r * cellPx);
        ctx.stroke();
      }
    }
  }

  // Digits / Symbols
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = Math.max(10, Math.round(cellPx * 0.56));
  for (let i = 0; i < n * n; i++) {
    if (active && !active[i]) continue;
    const val = session.values[i] || puzzle.solution[i];
    if (!val) continue;
    const r = Math.floor(i / n);
    const c = i % n;
    const isGiven = puzzle.givens[i] !== 0;
    ctx.fillStyle = isGiven ? p.givenInk : p.userInk;
    ctx.font = `${isGiven ? 700 : 600} ${fontSize}px "JetBrains Mono", "Segoe UI", sans-serif`;
    ctx.fillText(formatSymbol(val), boardX + (c + 0.5) * cellPx, boardY + (r + 0.5) * cellPx + 1);
  }

  return canvas.toDataURL('image/png');
}

/**
 * Renders a 1080×720 themed victory poster directly from a Top 50 Leaderboard RecordEntry.
 */
export function renderRecordPosterDataUrl(record: RecordEntry, theme: ThemeId): string {
  const W = 1080;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const p = PALETTES[theme];
  const vMeta = VARIANT_MAP[record.variant];
  const dMeta = DIFFICULTY_MAP[record.difficulty];

  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = p.bgAccent;
  ctx.fillRect(0, 0, W, 14);
  ctx.fillRect(0, H - 14, W, 14);

  drawRoundedRect(ctx, 40, 40, W - 80, H - 80, 24);
  ctx.fillStyle = p.card;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = p.border;
  ctx.stroke();

  const leftX = 88;
  ctx.fillStyle = p.accent;
  ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('OMNI SUDOKU · 极速战绩卡片', leftX, 110);

  ctx.fillStyle = p.ink;
  ctx.font = '700 44px "Songti SC", "Noto Serif SC", "Microsoft YaHei", serif';
  ctx.fillText('万象数独', leftX, 166);

  const pillY = 196;
  drawRoundedRect(ctx, leftX, pillY, 176, 40, 20);
  ctx.fillStyle = p.accent;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 19px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(vMeta.name, leftX + 88, pillY + 27);

  drawRoundedRect(ctx, leftX + 190, pillY, 108, 40, 20);
  ctx.fillStyle = p.accentSoft;
  ctx.fill();
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = p.accent;
  ctx.fillText(`${dMeta.name}级`, leftX + 190 + 54, pillY + 27);
  ctx.textAlign = 'left';

  const metricY = 270;
  drawRoundedRect(ctx, leftX, metricY, 396, 132, 18);
  ctx.fillStyle = p.bg;
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = p.muted;
  ctx.font = '500 16px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('通关用时', leftX + 26, metricY + 38);

  ctx.fillStyle = p.ink;
  ctx.font = '700 54px "JetBrains Mono", "Consolas", monospace';
  ctx.fillText(formatDuration(record.elapsedSeconds), leftX + 26, metricY + 104);

  ctx.fillStyle = p.muted;
  ctx.font = '500 17px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(
    `提示次数：${record.hintsUsed}   ·   标错记录：${record.mistakes}`,
    leftX,
    metricY + 168
  );

  const audit = auditRunIntegrity({
    hintsUsed: record.hintsUsed,
    peakErrorCheckMode: record.peakErrorCheckMode,
    usedAutoCandidates: record.usedAutoCandidates,
    usedBookmarkRestore: record.usedBookmarkRestore,
  });
  const badges: string[] = [`✦ ${audit.honorTag}`];
  for (const b of audit.assistBadges) badges.push(b.label);
  if (record.mistakes === 0 && audit.errorCheckTier !== 'off' && audit.errorCheckTier !== 'legacy') {
    badges.push('零错通关');
  }
  if (record.dailyDate) badges.push(`每日精选 ${record.dailyDate}`);

  let bx = leftX;
  let by = 466;
  ctx.font = '600 15px "PingFang SC", "Microsoft YaHei", sans-serif';
  for (const label of badges.slice(0, 5)) {
    const tw = ctx.measureText(label).width + 24;
    if (bx + tw > leftX + 420) {
      bx = leftX;
      by += 40;
    }
    drawRoundedRect(ctx, bx, by, tw, 32, 16);
    ctx.fillStyle = p.accentSoft;
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.fillText(label, bx + 12, by + 21);
    bx += tw + 8;
  }

  const dateObj = new Date(record.completedAt);
  const dateText = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(
    dateObj.getDate()
  ).padStart(2, '0')} ${String(dateObj.getHours()).padStart(2, '0')}:${String(
    dateObj.getMinutes()
  ).padStart(2, '0')}`;
  ctx.fillStyle = p.muted;
  ctx.font = '500 15px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`完成于 ${dateText}`, leftX, 608);
  ctx.fillStyle = p.ink;
  ctx.font = '600 16px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`万象数独 ${APP_VERSION}  ·  ${APP_AUTHOR}`, leftX, 638);

  // Right column: Miniature solved board (if boardSnap present) or refined seal emblem
  const boardSize = 468;
  const boardX = W - 86 - boardSize;
  const boardY = Math.round((H - boardSize) / 2);

  drawRoundedRect(ctx, boardX - 10, boardY - 10, boardSize + 20, boardSize + 20, 16);
  ctx.fillStyle = p.boardBg;
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (
    record.boardSnap &&
    record.boardSnap.solution.length === record.boardSnap.size * record.boardSnap.size
  ) {
    const n = record.boardSnap.size;
    const cellPx = boardSize / n;
    const subgrids = getSubgridsForVariant(record.variant);
    const boxRows = vMeta.boxRows;
    const boxCols = vMeta.boxCols;

    if (subgrids && subgrids.length > 0) {
      for (const sg of subgrids) {
        const sx = boardX + sg.c0 * cellPx;
        const sy = boardY + sg.r0 * cellPx;
        const sw = 9 * cellPx;
        ctx.strokeStyle = p.gridThin;
        ctx.lineWidth = 0.8;
        for (let k = 1; k < 9; k++) {
          ctx.beginPath();
          ctx.moveTo(sx + k * cellPx, sy);
          ctx.lineTo(sx + k * cellPx, sy + sw);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(sx, sy + k * cellPx);
          ctx.lineTo(sx + sw, sy + k * cellPx);
          ctx.stroke();
        }
        ctx.strokeStyle = p.gridThick;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, sy, sw, sw);
        for (let k = 3; k < 9; k += 3) {
          ctx.beginPath();
          ctx.moveTo(sx + k * cellPx, sy);
          ctx.lineTo(sx + k * cellPx, sy + sw);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(sx, sy + k * cellPx);
          ctx.lineTo(sx + sw, sy + k * cellPx);
          ctx.stroke();
        }
      }
    } else {
      ctx.strokeStyle = p.gridThin;
      ctx.lineWidth = 1;
      for (let k = 1; k < n; k++) {
        ctx.beginPath();
        ctx.moveTo(boardX + k * cellPx, boardY);
        ctx.lineTo(boardX + k * cellPx, boardY + boardSize);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(boardX, boardY + k * cellPx);
        ctx.lineTo(boardX + boardSize, boardY + k * cellPx);
        ctx.stroke();
      }
      ctx.strokeStyle = p.gridThick;
      ctx.lineWidth = 2.6;
      ctx.strokeRect(boardX, boardY, boardSize, boardSize);
      for (let c = boxCols; c < n; c += boxCols) {
        ctx.beginPath();
        ctx.moveTo(boardX + c * cellPx, boardY);
        ctx.lineTo(boardX + c * cellPx, boardY + boardSize);
        ctx.stroke();
      }
      for (let r = boxRows; r < n; r += boxRows) {
        ctx.beginPath();
        ctx.moveTo(boardX, boardY + r * cellPx);
        ctx.lineTo(boardX + boardSize, boardY + r * cellPx);
        ctx.stroke();
      }
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.max(10, Math.round(cellPx * 0.56));
    for (let i = 0; i < n * n; i++) {
      const ch = record.boardSnap.solution[i];
      if (!ch || ch === '0' || ch === '.') continue;
      const isGiven = record.boardSnap.givens[i] !== '0' && record.boardSnap.givens[i] !== '.';
      const r = Math.floor(i / n);
      const c = i % n;
      ctx.fillStyle = isGiven ? p.givenInk : p.userInk;
      ctx.font = `${isGiven ? 700 : 600} ${fontSize}px "JetBrains Mono", "Segoe UI", sans-serif`;
      ctx.fillText(ch, boardX + (c + 0.5) * cellPx, boardY + (r + 0.5) * cellPx + 1);
    }
  } else {
    // Clean minimalist seal crest for legacy records without board snapshot
    const cx = boardX + boardSize / 2;
    const cy = boardY + boardSize / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 136, 0, Math.PI * 2);
    ctx.fillStyle = p.accentSoft;
    ctx.fill();
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = p.accent;
    ctx.font = '700 84px "Songti SC", "Noto Serif SC", serif';
    ctx.fillText(vMeta.accentIcon, cx, cy - 22);
    ctx.fillStyle = p.ink;
    ctx.font = '700 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(vMeta.name, cx, cy + 56);
    ctx.fillStyle = p.muted;
    ctx.font = '500 18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(vMeta.enName, cx, cy + 92);
  }

  return canvas.toDataURL('image/png');
}
