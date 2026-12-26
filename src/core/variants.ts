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
  if (variant === 'staircase') {
    return [
      { r0: 0, c0: 0 },
      { r0: 6, c0: 6 },
      { r0: 12, c0: 12 },
    ];
  }
  if (variant === 'flower') {
    return [
      { r0: 3, c0: 3 },
      { r0: 0, c0: 3 },
      { r0: 6, c0: 3 },
      { r0: 3, c0: 0 },
      { r0: 3, c0: 6 },
    ];
  }
  if (variant === 'sohei') {
    return [
      { r0: 0, c0: 6 },
      { r0: 6, c0: 0 },
      { r0: 6, c0: 12 },
      { r0: 12, c0: 6 },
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
  { id: 'classic', title: '经典与异尺' },
  { id: 'composite', title: '连体拼接巨盘' },
  { id: 'region', title: '区域与步法变体' },
  { id: 'lines', title: '连线与视觉约束' },
  { id: 'math', title: '求和与视线变体' },
] as const;

export const VARIANTS: readonly VariantMeta[] = [
  // ==================== 1. 经典与异尺 (4) ====================
  {
    id: 'classic',
    category: 'classic',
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
    recommendedNoteTip: '经典盘面推荐配合数字高亮快速扫视分布',
  },
  {
    id: 'mini4',
    category: 'classic',
    name: '四宫极速',
    shortName: '四宫',
    enName: 'Mini 4×4',
    size: 4,
    maxDigit: 4,
    boxRows: 2,
    boxCols: 2,
    tag: '4×4 秒解',
    ruleSummary: '每行、每列、每个 2×2 宫内 1~4 不重复',
    ruleDetail: '轻快 4×4 迷你棋盘，使用数字 1~4，每行、每列及每个 2×2 方宫内数字不重复。',
    accentIcon: '◰',
    recommendedTools: ['input', 'candidates', 'highlight'],
    recommendedNoteTip: '轻快盘面适合直接出数与数字高亮',
  },
  {
    id: 'mini6',
    category: 'classic',
    name: '六宫轻享',
    shortName: '六宫',
    enName: 'Mini 6×6',
    size: 6,
    maxDigit: 6,
    boxRows: 2,
    boxCols: 3,
    tag: '6×6 轻快',
    ruleSummary: '每行、每列、每个 2×3 宫内 1~6 不重复',
    ruleDetail: '6×6 轻量棋盘，使用数字 1~6，每行、每列及每个 2×3 宫内数字不重复。',
    accentIcon: '⊟',
    recommendedTools: ['input', 'candidates', 'highlight'],
    recommendedNoteTip: '适合轻松热身与数字高亮定位',
  },
  {
    id: 'mega12',
    category: 'classic',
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
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor', 'drawing'],
    recommendedNoteTip: '大盘符号多，推荐配合高亮与整格涂色分区追踪',
  },

  // ==================== 2. 连体拼接巨盘 (5) ====================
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
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor', 'drawing'],
    recommendedNoteTip: '推荐配合数字高亮与整格涂色追踪交汇宫联动',
  },
  {
    id: 'staircase',
    category: 'composite',
    name: '三连阶梯',
    shortName: '三连',
    enName: 'Staircase 21×21',
    size: 21,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '三 9×9 斜梯连盘',
    ruleSummary: '三座 9×9 棋盘沿主对角呈阶梯拼接，共享两处交汇 3×3 宫',
    ruleDetail: '左上、中盘与右下三座标准 9×9 棋盘依次斜向相连，共享两处 3×3 交汇宫，每座 9×9 子盘各自满足 1~9 不重复。',
    accentIcon: '⬕',
    isGiant: true,
    isComposite: true,
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor', 'drawing'],
    recommendedNoteTip: '沿斜梯逐级突破两处交汇 3×3 宫',
  },
  {
    id: 'flower',
    category: 'composite',
    name: '繁花五连',
    shortName: '繁花',
    enName: 'Flower 15×15',
    size: 15,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '十字花瓣五连盘',
    ruleSummary: '上下左右四座花瓣 9×9 深度包覆中心 9×9，各自 1~9 不重复',
    ruleDetail: '中央 9×9 棋盘被上、下、左、右四座花瓣 9×9 棋盘紧密环抱并大幅重叠，五座 9×9 子盘各自满足行、列、3×3 宫 1~9 不重复。',
    accentIcon: '✿',
    isGiant: true,
    isComposite: true,
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor', 'drawing'],
    recommendedNoteTip: '中心盘与四瓣高度联动，推荐涂色与高亮协同推演',
  },
  {
    id: 'sohei',
    category: 'composite',
    name: '僧兵四连',
    shortName: '僧兵',
    enName: 'Sohei 21×21',
    size: 21,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '四 9×9 镂空天井',
    ruleSummary: '上、左、右、下四座 9×9 围成菱形环盘，中央镂空 3×3 天井',
    ruleDetail: '四座标准 9×9 棋盘首尾相接围成菱形四连环，彼此共享 4 处 3×3 交汇宫，正中央留出 3×3 镂空天井，每座子盘独立 1~9 不重复。',
    accentIcon: '❖',
    isGiant: true,
    isComposite: true,
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor', 'drawing'],
    recommendedNoteTip: '四盘首尾成环，推荐顺着交汇宫环绕推演',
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
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor', 'drawing'],
    recommendedNoteTip: '先攻外围四角再合围中央盘',
  },

  // ==================== 3. 区域与步法变体 (7) ====================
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
    recommendedNoteTip: '推荐配合整格涂色与画链追踪斜线联动',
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
    accentIcon: '🧩',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用整格涂色与格边墙做等价区域映射',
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
    ruleDetail: '除标准规则外，棋盘内部 4 个浅色着色 3×3 窗口区域（第 2~4 / 6~8 行 × 第 2~4 / 6~8 列）各自也须 1~9 不重复。',
    accentIcon: '◫',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用涂色区分四个暗窗与隐藏余数区',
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
    recommendedNoteTip: '推荐用整格涂色标记跨宫同位配对',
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
    recommendedNoteTip: '推荐用涂色与画链追踪日字步排除',
  },
  {
    id: 'antiking',
    category: 'region',
    name: '无王步数独',
    shortName: '无王步',
    enName: 'Anti-King',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '八邻排重',
    ruleSummary: '任意上下左右及斜对角一步相邻的两格不能填相同数字',
    ruleDetail: '除标准规则外，任意以国际象棋王步相连的八方向相邻格（包含 4 个斜角紧邻格）均不可填入相同数字。',
    accentIcon: '♔',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks'],
    recommendedNoteTip: '注意跨宫斜对角紧邻格的排重约束',
  },
  {
    id: 'nonconsecutive',
    category: 'region',
    name: '无相邻数独',
    shortName: '无相邻',
    enName: 'Non-Consecutive',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '正交禁连号',
    ruleSummary: '上下左右直接相邻的两格数字差值不能为 1',
    ruleDetail: '除标准规则外，棋盘上任意上下左右共享一条边的两格不能填入连续整数（即两数之差不可等于 1）。',
    accentIcon: '⫰',
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor'],
    recommendedNoteTip: '每次填数后可顺手排除上下左右相邻格的 ±1 数字',
  },

  // ==================== 4. 连线与视觉约束 (8) ====================
  {
    id: 'whisper',
    category: 'lines',
    name: '德语耳语线',
    shortName: '耳语线',
    enName: 'German Whispers',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '绿线差≥5',
    ruleSummary: '翠绿色折线上任意相邻两格数字之差至少为 5',
    ruleDetail: '除标准规则外，沿着每条翠绿色折线，任意相邻两格的数字相差必须大于或等于 5（高低数严格交替，数字 5 无法落在耳语线上）。',
    accentIcon: '〰',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing', 'marks'],
    recommendedNoteTip: '推荐用两种颜色区分绿线上的高数(6~9)与低数(1~4)',
  },
  {
    id: 'renban',
    category: 'lines',
    name: '连续彩带线',
    shortName: '彩带线',
    enName: 'Renban',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '紫线无序连续',
    ruleSummary: '紫红色折线上的数字互不重复，且组成一组连续整数（顺序不限）',
    ruleDetail: '除标准规则外，每条紫红色彩带线经过的所有格子内数字不能重复，且排序后必须恰好构成一组不间断的连续整数（例如 5-3-6-4）。',
    accentIcon: '∿',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing'],
    recommendedNoteTip: '根据彩带长度与已知数字锁定连续取值区间',
  },
  {
    id: 'palindrome',
    category: 'lines',
    name: '回文镜线',
    shortName: '回文线',
    enName: 'Palindrome',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '灰线对称相等',
    ruleSummary: '银蓝色折线从两端往中间读完全对称相同',
    ruleDetail: '除标准规则外，每条银蓝色回文镜线从起点读到终点、与从终点读回起点的数字序列必须完全一致（首尾两两对称相等）。',
    accentIcon: '⇄',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing'],
    recommendedNoteTip: '对称格共享同一数字，可把两端的行列宫排除合并思考',
  },
  {
    id: 'thermo',
    category: 'lines',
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
    recommendedNoteTip: '顺着温度计长度快速收紧每格上下界',
  },
  {
    id: 'arrow',
    category: 'lines',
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
    recommendedNoteTip: '推荐配合计算与凑数拆分核对箭身求和',
  },
  {
    id: 'kropki',
    category: 'lines',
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
    recommendedNoteTip: '重点追踪黑点 1-2-4-8 倍数链与白点连号链',
  },
  {
    id: 'fog',
    category: 'lines',
    name: '战争迷雾数独',
    shortName: '迷雾',
    enName: 'Fog of War',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '填对驱散迷雾',
    ruleSummary: '迷雾遮蔽未知区域与隐藏黑白点，每填对一格即照亮周围 3×3 区域',
    ruleDetail: '遵循标准 9×9 数独与隐藏黑白点规则（白点两数差 1、黑点成 2 倍关系）。棋盘初始被迷雾笼罩，每填入一个正确数字会自动驱散周围 3×3 范围内的迷雾，显露新的区域与隐藏线索。',
    accentIcon: '☁',
    recommendedTools: ['input', 'candidates', 'cellColor', 'drawing'],
    recommendedNoteTip: '从已点亮区域与显露的黑白点推进，逐步驱散整盘迷雾',
  },
  {
    id: 'oddeven',
    category: 'lines',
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
    recommendedNoteTip: '数清每行每宫 5 奇 4 偶即可推出隐含奇偶格',
  },
  {
    id: 'greater',
    category: 'lines',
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
    recommendedNoteTip: '顺着不等号链定位极小格与极大格',
  },

  // ==================== 5. 求和与视线变体 (6) ====================
  {
    id: 'killer',
    category: 'math',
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
    recommendedTools: ['input', 'candidates', 'calc45', 'cellColor', 'drawing'],
    recommendedNoteTip: '强烈推荐计算与凑数拆分核算笼和差值',
  },
  {
    id: 'littlekiller',
    category: 'math',
    name: '小杀手斜线',
    shortName: '小杀手',
    enName: 'Little Killer',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '盘外斜线和',
    ruleSummary: '盘外带斜向箭头的数字等于箭头所指整条对角线数字之和（可重复）',
    ruleDetail: '除标准规则外，棋盘外侧带斜向箭头标注的数字等于沿该斜线方向经过的所有格子数字之和，同一斜线上允许数字重复。',
    accentIcon: '↘',
    recommendedTools: ['input', 'candidates', 'calc45', 'cellColor', 'drawing'],
    recommendedNoteTip: '短斜线（2~3 格）极值突破最快，注意斜线上允许重数',
  },
  {
    id: 'xv',
    category: 'math',
    name: 'XV 和数独',
    shortName: 'XV 和',
    enName: 'XV Sudoku',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: 'V=5 · X=10',
    ruleSummary: '格边标 V 的两格之和为 5，标 X 的两格之和为 10',
    ruleDetail: '除标准规则外，相邻两格边线上标有罗马数字 V 时两数相加等于 5（1+4 或 2+3），标有 X 时两数相加等于 10（1+9、2+8、3+7 或 4+6）。',
    accentIcon: 'Ⅹ',
    recommendedTools: ['input', 'candidates', 'calc45', 'drawing'],
    recommendedNoteTip: 'V 仅限 {1,2,3,4}，X 不含 5，善用互补对快速配对',
  },
  {
    id: 'quadruple',
    category: 'math',
    name: '四格交点圆',
    shortName: '交点圆',
    enName: 'Quadruple',
    size: 9,
    maxDigit: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '交点必含数',
    ruleSummary: '四格交点圆圈内的每个数字都必须出现在周围四个格子里',
    ruleDetail: '除标准规则外，位于四格十字交点上的圆圈内列出的数字，必须全部出现在紧邻该交点的四个格子中（圈内某数字出现几次，周围四格中就至少出现几次）。',
    accentIcon: '⊕',
    recommendedTools: ['input', 'candidates', 'highlight', 'cellColor'],
    recommendedNoteTip: '标满 4 个数字的交点圆直接锁定周围四格的全部候选',
  },
  {
    id: 'skyscraper',
    category: 'math',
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
    recommendedTools: ['input', 'candidates', 'drawing', 'marks'],
    recommendedNoteTip: '优先从线索 1（首格为 9）和大视线数方向破局',
  },
  {
    id: 'sandwich',
    category: 'math',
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
    recommendedTools: ['input', 'candidates', 'calc45', 'cellColor', 'drawing'],
    recommendedNoteTip: '推荐用计算与凑数拆分拆解 1 与 9 之间的夹和',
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
