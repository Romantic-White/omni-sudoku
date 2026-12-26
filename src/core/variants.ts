import type {
  Difficulty,
  DifficultyMeta,
  MaxDigit,
  PuzzleData,
  SubgridSpec,
  VariantCategory,
  VariantId,
  VariantMeta,
} from './types.ts';
import { hashStringFNV1a } from './prng.ts';

export const APP_VERSION = 'v0.1.0';
export const APP_AUTHOR = 'by Romantic-White';

const SYMBOL_CHARS = ['', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C'] as const;
const COL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTU';

/** Formats symbol value 1..12 into 1..9, A, B, C */
export function formatSymbol(val: number): string {
  if (val >= 1 && val <= 12) return SYMBOL_CHARS[val];
  return val > 0 ? String(val) : '';
}

/** Parses symbol char ('1'..'9', 'A'..'C') back to 1..12 (0 if invalid) */
export function parseSymbolChar(ch: string): number {
  const up = ch.toUpperCase();
  const idx = SYMBOL_CHARS.indexOf(up as (typeof SYMBOL_CHARS)[number]);
  return idx > 0 ? idx : 0;
}

/** Column coordinate label for grids up to 21x21 (A..U) */
export function getColLabel(col: number): string {
  return COL_LETTERS[col] ?? String(col + 1);
}

/** Resolves maxDigit safely for both new and legacy PuzzleData */
export function getPuzzleMaxDigit(puzzle: Pick<PuzzleData, 'size' | 'maxDigit'>): MaxDigit {
  if (puzzle.maxDigit) return puzzle.maxDigit;
  if (puzzle.size === 4 || puzzle.size === 6 || puzzle.size === 9 || puzzle.size === 12) {
    return puzzle.size;
  }
  return 9;
}

export function getSubgridsForVariant(variant: VariantId): SubgridSpec[] | undefined {
  if (variant === 'twin') {
    return [
      { r0: 0, c0: 0 },
      { r0: 6, c0: 6 },
    ];
  }
  if (variant === 'samurai') {
    return [
      { r0: 6, c0: 6 },
      { r0: 0, c0: 0 },
      { r0: 0, c0: 12 },
      { r0: 12, c0: 0 },
      { r0: 12, c0: 12 },
    ];
  }
  return undefined;
}

export function buildActiveMask(size: number, subgrids?: SubgridSpec[]): boolean[] | undefined {
  if (!subgrids || subgrids.length === 0) return undefined;
  const mask = new Array<boolean>(size * size).fill(false);
  for (const sg of subgrids) {
    for (let dr = 0; dr < 9; dr++) {
      for (let dc = 0; dc < 9; dc++) {
        mask[(sg.r0 + dr) * size + (sg.c0 + dc)] = true;
      }
    }
  }
  return mask;
}

export const VARIANT_CATEGORIES: readonly { id: VariantCategory; title: string }[] = [
  { id: 'size', title: '微型与巨盘' },
  { id: 'composite', title: '连体拼接巨型数独' },
  { id: 'region', title: '经典与区域异形' },
  { id: 'logic', title: '数学与逻辑规则' },
] as const;

export const VARIANTS: readonly VariantMeta[] = [
  // 1. 微型与巨盘
  {
    id: 'mini4',
    category: 'size',
    name: '四宫极速',
    shortName: '四宫',
    enName: 'Mini 4×4',
    size: 4,
    maxDigit: 4,
    boxRows: 2,
    boxCols: 2,
    tag: '4×4 秒解',
    ruleSummary: '每行、每列、每个 2×2 宫内 1~4 不重复',
    ruleDetail: '超轻快 4×4 迷你棋盘，使用数字 1~4，每行、每列及每个 2×2 方宫内数字不重复，30 秒热身与启蒙首选。',
    accentIcon: '◰',
    recommendedTools: ['input', 'candidates', 'highlight'],
    recommendedNoteTip: '推荐配合「数字高亮」快速扫视 1~4 分布',
  },
  {
    id: 'mini6',
    category: 'size',
    name: '六宫轻享',
    shortName: '六宫',
    enName: 'Mini 6×6',
    size: 6,
    maxDigit: 6,
    boxRows: 2,
    boxCols: 3,
    tag: '6×6 轻快',
    ruleSummary: '每行、每列、每个 2×3 宫内 1~6 不重复',
    ruleDetail: '6×6 轻量棋盘，使用数字 1~6，每行、每列及每个 2×3 宫内数字不重复，轻松热身与舒心护眼。',
    accentIcon: '⊟',
    recommendedTools: ['input', 'candidates', 'highlight'],
    recommendedNoteTip: '推荐配合「数字高亮」快速锁定剩余数字位置',
  },
  {
    id: 'mega12',
    category: 'size',
    name: '十二宫巨盘',
    shortName: '十二宫',
    enName: 'Mega 12×12',
    size: 12,
    maxDigit: 12,
    boxRows: 3,
    boxCols: 4,
    tag: '12×12 · 1~C',
    ruleSummary: '每行、每列、每个 3×4 宫内填入 1~9 及 A、B、C 不重复',
    ruleDetail: '在 12×12 棋盘中填入 1~9 与 A、B、C 共 12 种符号，使每一行、每一列及每一个 3×4 宫内符号均不重复。',
    accentIcon: '▦',
    isGiant: true,
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor', 'scratchpad'],
    recommendedNoteTip: '大盘符号多，推荐用「数字高亮 + 整格涂色 + 随笔」分区记录',
  },

  // 2. 连体拼接巨型数独
  {
    id: 'twin',
    category: 'composite',
    name: '双连蝶翼',
    shortName: '双连',
    enName: 'Twin 15×15',
    size: 15,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '双 9×9 共中宫',
    ruleSummary: '两座 9×9 棋盘共享中央 3×3 宫，每座独立满足 1~9 不重复',
    ruleDetail: '左上与右下两座 9×9 棋盘共享正中央的 3×3 宫，两座盘面各自满足行、列、3×3 宫 1~9 不重复，交汇宫内的数字同时约束两盘。',
    accentIcon: '⧉',
    isGiant: true,
    isComposite: true,
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor', 'scratchpad'],
    recommendedNoteTip: '推荐用「随笔 + 涂色 + 凹槽边栏记数 + 分盘速切」追踪双盘联动',
  },
  {
    id: 'samurai',
    category: 'composite',
    name: '武士五连',
    shortName: '武士',
    enName: 'Samurai 21×21',
    size: 21,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '五 9×9 十字连盘',
    ruleSummary: '五座 9×9 棋盘呈 X 十字拼接，共享四角 3×3 宫，每座各自 1~9 不重复',
    ruleDetail: '五座标准 9×9 数独呈 X 十字连体拼接，中央盘与四角四座盘共享 4 个交汇 3×3 宫，每座 9×9 棋盘各自满足 1~9 不重复。',
    accentIcon: '⚔',
    isGiant: true,
    isComposite: true,
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor', 'scratchpad'],
    recommendedNoteTip: '推荐用「分盘速切 + 随笔 + 凹槽边栏记数 + 高亮」从容驾驭五连盘',
  },

  // 3. 经典与区域异形
  {
    id: 'classic',
    category: 'region',
    name: '经典数独',
    shortName: '经典',
    enName: 'Classic 9×9',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '9×9 标准',
    ruleSummary: '每行、每列、每个 3×3 宫内 1~9 不重复',
    ruleDetail: '在 9×9 棋盘填入 1~9，使每一行、每一列及每一个 3×3 粗线宫内数字均不重复。',
    accentIcon: '⊞',
    recommendedTools: ['input', 'candidates', 'highlight'],
    recommendedNoteTip: '经典盘面推荐「出数 + 候选数 + 数字高亮」清爽推演',
  },
  {
    id: 'diagonal',
    category: 'region',
    name: '对角线数独',
    shortName: '对角线',
    enName: 'Sudoku X',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '两条主斜线',
    ruleSummary: '标准规则 + 两条主对角线 1~9 不重复',
    ruleDetail: '除标准行、列、3×3 宫规则外，棋盘两条着色主对角线上的 9 格也必须包含 1~9 且不重复。',
    accentIcon: '╳',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用「整格涂色 + 画链」追踪斜线与宫之间的强弱联动',
  },
  {
    id: 'jigsaw',
    category: 'region',
    name: '锯齿数独',
    shortName: '锯齿',
    enName: 'Jigsaw',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '不规则九宫',
    ruleSummary: '每行、每列、每个不规则 9 格彩色区域 1~9 不重复',
    ruleDetail: '用 9 个形状各异的 9 格不规则粗线彩色区域替代传统 3×3 方宫，每行、每列及每个锯齿区域内 1~9 不重复。',
    accentIcon: '❖',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks', 'scratchpad'],
    recommendedNoteTip: '推荐用「整格涂色 + 格边墙 + 随笔」做不规则等价区域映射',
  },
  {
    id: 'windoku',
    category: 'region',
    name: '窗口数独',
    shortName: '窗口',
    enName: 'Windoku',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '四重暗窗',
    ruleSummary: '标准规则 + 4 个额外着色 3×3 窗口区 1~9 不重复',
    ruleDetail: '除标准规则外，棋盘内部 4 个浅色着色 3×3 窗口区域（第2~4/6~8行 × 第2~4/6~8列）各自也须 1~9 不重复。',
    accentIcon: '◫',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用「整格涂色 + 快速符号」区分窗口与余数隐含区',
  },
  {
    id: 'disjoint',
    category: 'region',
    name: '异位同宫',
    shortName: '异位同宫',
    enName: 'Disjoint Groups',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '九宫同位排重',
    ruleSummary: '标准规则 + 九个 3×3 宫中处于相同相对位置的 9 格 1~9 不重复',
    ruleDetail: '除标准行、列、3×3 宫规则外，所有 9 个宫里相同相对坐标（例如所有宫的左上角、所有宫的正中心）组成的 9 格同位组内，数字 1~9 也不能重复。',
    accentIcon: '◈',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用「整格涂色 + 快速符号」标记跨宫同位组配对',
  },
  {
    id: 'antiknight',
    category: 'region',
    name: '无马步数独',
    shortName: '无马步',
    enName: 'Anti-Knight',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '日字排重',
    ruleSummary: '国际象棋“日”字步距离的两格不能填相同数字',
    ruleDetail: '除标准规则外，任意相距一个象棋马步（横 2 竖 1 或横 1 竖 2）的两格不可填入相同数字。',
    accentIcon: '♞',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用「整格涂色 + 画链」标记马步排除与共轭链',
  },

  // 4. 数学与逻辑规则
  {
    id: 'killer',
    category: 'logic',
    name: '杀手数独',
    shortName: '杀手',
    enName: 'Killer',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '虚线笼求和',
    ruleSummary: '虚线笼内数字不重复，且之和等于左上角数字',
    ruleDetail: '除标准规则外，每个虚线笼内的数字不能重复，且相加之和必须等于笼子左上角标注的目标和。',
    accentIcon: '∑',
    recommendedTools: ['input', 'candidates', 'calc45', 'cellColor', 'scratchpad'],
    recommendedNoteTip: '强烈推荐「计算 + 凑数拆分 + 整格涂色 + 随笔」算笼和差值',
  },
  {
    id: 'skyscraper',
    category: 'logic',
    name: '摩天大楼数独',
    shortName: '摩天大楼',
    enName: 'Skyscraper',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '四边视线数',
    ruleSummary: '盘外数字表示从该方向望去能看到的高楼栋数（高数遮挡矮数）',
    ruleDetail: '把 1~9 视为高度为 1~9 层的高楼，盘外四边标注的数字表示从该方向沿该行/列望去能看到的楼栋数量（较高的楼会挡住后面较矮的楼）。',
    accentIcon: '🏙',
    recommendedTools: ['input', 'candidates', 'drawing', 'marks', 'scratchpad'],
    recommendedNoteTip: '推荐用「画链箭头 + 快速符号 + 随笔」标出高低遮挡关系',
  },
  {
    id: 'sandwich',
    category: 'logic',
    name: '三明治数独',
    shortName: '三明治',
    enName: 'Sandwich',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '1与9夹和',
    ruleSummary: '盘外上边与左边数字表示该行/列夹在 1 和 9 之间的所有数字之和',
    ruleDetail: '除标准规则外，棋盘上边与左边标注的线索数等于该列/该行中严格夹在数字 1 与数字 9 之间的所有数字之和（线索 0 表示 1 和 9 紧邻）。',
    accentIcon: '🥪',
    recommendedTools: ['input', 'candidates', 'calc45', 'cellColor', 'scratchpad'],
    recommendedNoteTip: '推荐用「计算 + 凑数拆分 + 涂色」拆解 1 与 9 之间的夹和组合',
  },
  {
    id: 'thermo',
    category: 'logic',
    name: '温度计数独',
    shortName: '温度计',
    enName: 'Thermo',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '从球递增',
    ruleSummary: '沿温度计从圆球起点到末端数字严格递增',
    ruleDetail: '除标准规则外，沿着每根温度计从圆球起点到管身末端，每一格填入的数字都必须严格大于前一格。',
    accentIcon: '🌡',
    recommendedTools: ['input', 'candidates', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用「画链箭头 + 快速符号」标出递增极值与链式推演',
  },
  {
    id: 'arrow',
    category: 'logic',
    name: '箭头数独',
    shortName: '箭头',
    enName: 'Arrow',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '箭身求和',
    ruleSummary: '箭身路径各格之和等于起点圆球格的数字',
    ruleDetail: '除标准规则外，每条箭头沿箭身经过的所有格子数字之和，必须恰好等于圆球起点格中的数字（箭身在不同行列宫允许重复）。',
    accentIcon: '➔',
    recommendedTools: ['input', 'candidates', 'calc45', 'cellColor'],
    recommendedNoteTip: '推荐用「计算 + 凑数拆分 + 涂色」核对箭身求和与组合',
  },
  {
    id: 'kropki',
    category: 'logic',
    name: '黑白点数独',
    shortName: '黑白点',
    enName: 'Kropki',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '差一与倍半',
    ruleSummary: '白点两格相差 1，黑点两格成 2 倍关系',
    ruleDetail: '除标准规则外，格边上的白点表示相邻两数相差 1，黑点表示相邻两数呈 2 倍关系（如 1-2、2-4、3-6、4-8）。',
    accentIcon: '◐',
    recommendedTools: ['input', 'candidates', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用「画链 + 快速符号」追踪 1-2-4-8 倍数链与连号链',
  },
  {
    id: 'oddeven',
    category: 'logic',
    name: '奇偶数独',
    shortName: '奇偶',
    enName: 'Odd-Even',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '圆奇方偶',
    ruleSummary: '圆形暗纹格必为奇数，方形暗纹格必为偶数',
    ruleDetail: '除标准规则外，带有圆形暗纹的格子只能填奇数（1,3,5,7,9），带有方形暗纹的格子只能填偶数（2,4,6,8）。',
    accentIcon: '◉',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用「整格涂色 + 快速符号」辅助标出推导出的隐含奇偶格',
  },
  {
    id: 'greater',
    category: 'logic',
    name: '不等号数独',
    shortName: '不等号',
    enName: 'Inequality',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '大小比较',
    ruleSummary: '相邻两格必须满足格边标注的 > 或 < 大小关系',
    ruleDetail: '除标准规则外，相邻格子边界上的不等号（> 或 <）开口指向较大数字、尖端指向较小数字。',
    accentIcon: '≷',
    recommendedTools: ['input', 'candidates', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用「画链箭头 + 快速符号」标记大小单调链与极值格',
  },
] as const;

export const VARIANT_MAP: Record<VariantId, VariantMeta> = VARIANTS.reduce(
  (acc, v) => {
    acc[v.id] = v;
    return acc;
  },
  {} as Record<VariantId, VariantMeta>
);

export const DIFFICULTIES: readonly DifficultyMeta[] = [
  { id: 'beginner', name: '入门', enName: 'Beginner', badgeColor: '#3D8B66' },
  { id: 'intermediate', name: '进阶', enName: 'Intermediate', badgeColor: '#3A729E' },
  { id: 'expert', name: '精通', enName: 'Expert', badgeColor: '#B86A28' },
  { id: 'master', name: '大师', enName: 'Master', badgeColor: '#A83B3B' },
] as const;

export const DIFFICULTY_MAP: Record<Difficulty, DifficultyMeta> = DIFFICULTIES.reduce(
  (acc, d) => {
    acc[d.id] = d;
    return acc;
  },
  {} as Record<Difficulty, DifficultyMeta>
);

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyChallengeSpec(dateStr: string = getTodayDateString()): {
  date: string;
  variant: VariantId;
  difficulty: Difficulty;
  seed: string;
} {
  // Daily challenge picks from crisp 9x9/6x6 non-giant variants for comfortable daily play
  const pool = VARIANTS.filter((v) => !v.isGiant && v.id !== 'mini4');
  const h = hashStringFNV1a(`omni-daily-v1:${dateStr}`);
  const variant = pool[h % pool.length].id;
  const diffs: Difficulty[] = ['intermediate', 'expert', 'intermediate', 'master'];
  const difficulty = diffs[(h >>> 8) % diffs.length];
  return {
    date: dateStr,
    variant,
    difficulty,
    seed: `omni-sudoku-daily:${dateStr}:${variant}:${difficulty}`,
  };
}
