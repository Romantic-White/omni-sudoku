import type { Difficulty, DifficultyMeta, VariantId, VariantMeta } from './types.ts';
import { hashStringFNV1a } from './prng.ts';

export const APP_VERSION = 'v0.1.0';
export const APP_AUTHOR = 'by Romantic-White';

export const VARIANTS: readonly VariantMeta[] = [
  {
    id: 'classic',
    name: '经典数独',
    shortName: '经典',
    enName: 'Classic 9×9',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '9×9 标准',
    ruleSummary: '每行、每列、每个 3×3 宫内 1~9 不重复',
    ruleDetail: '在 9×9 棋盘填入 1~9，使每一行、每一列及每一个 3×3 粗线宫内数字均不重复。',
    accentIcon: '⊞',
  },
  {
    id: 'mini6',
    name: '六宫轻享',
    shortName: '六宫',
    enName: 'Mini 6×6',
    size: 6,
    boxRows: 2,
    boxCols: 3,
    tag: '6×6 轻快',
    ruleSummary: '每行、每列、每个 2×3 宫内 1~6 不重复',
    ruleDetail: '6×6 轻量棋盘，使用数字 1~6，每行、每列及每个 2×3 宫内数字不重复，轻松热身与舒心护眼。',
    accentIcon: '⊟',
  },
  {
    id: 'diagonal',
    name: '对角线数独',
    shortName: '对角线',
    enName: 'Sudoku X',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '两条主斜线',
    ruleSummary: '标准规则 + 两条主对角线 1~9 不重复',
    ruleDetail: '除标准行、列、3×3 宫规则外，棋盘两条着色主对角线上的 9 格也必须包含 1~9 且不重复。',
    accentIcon: '╳',
  },
  {
    id: 'killer',
    name: '杀手数独',
    shortName: '杀手',
    enName: 'Killer',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '虚线笼求和',
    ruleSummary: '虚线笼内数字不重复，且之和等于左上角数字',
    ruleDetail: '除标准规则外，每个虚线笼内的数字不能重复，且相加之和必须等于笼子左上角标注的目标和。选中笼子可查看拆分速查。',
    accentIcon: '∑',
  },
  {
    id: 'jigsaw',
    name: '锯齿数独',
    shortName: '锯齿',
    enName: 'Jigsaw',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '不规则九宫',
    ruleSummary: '每行、每列、每个不规则 9 格彩色区域 1~9 不重复',
    ruleDetail: '用 9 个形状各异的 9 格不规则粗线彩色区域替代传统 3×3 方宫，每行、每列及每个锯齿区域内 1~9 不重复。',
    accentIcon: '❖',
  },
  {
    id: 'windoku',
    name: '窗口数独',
    shortName: '窗口',
    enName: 'Windoku',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '四重暗窗',
    ruleSummary: '标准规则 + 4 个额外着色 3×3 窗口区 1~9 不重复',
    ruleDetail: '除标准规则外，棋盘内部 4 个浅色着色 3×3 窗口区域（第2~4/6~8行 × 第2~4/6~8列）各自也须 1~9 不重复。',
    accentIcon: '◫',
  },
  {
    id: 'oddeven',
    name: '奇偶数独',
    shortName: '奇偶',
    enName: 'Odd-Even',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '圆奇方偶',
    ruleSummary: '圆形暗纹格必为奇数，方形暗纹格必为偶数',
    ruleDetail: '除标准规则外，带有圆形暗纹的格子只能填奇数（1,3,5,7,9），带有方形暗纹的格子只能填偶数（2,4,6,8）。',
    accentIcon: '◉',
  },
  {
    id: 'kropki',
    name: '黑白点数独',
    shortName: '黑白点',
    enName: 'Kropki',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '差一与倍半',
    ruleSummary: '白点两格相差 1，黑点两格成 2 倍关系',
    ruleDetail: '除标准规则外，格边上的白点表示相邻两数相差 1，黑点表示相邻两数呈 2 倍关系（如 1-2、2-4、3-6、4-8）。',
    accentIcon: '◐',
  },
  {
    id: 'thermo',
    name: '温度计数独',
    shortName: '温度计',
    enName: 'Thermo',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '从球递增',
    ruleSummary: '沿温度计从圆球起点到末端数字严格递增',
    ruleDetail: '除标准规则外，沿着每根温度计从圆球起点到管身末端，每一格填入的数字都必须严格大于前一格。',
    accentIcon: '🌡',
  },
  {
    id: 'arrow',
    name: '箭头数独',
    shortName: '箭头',
    enName: 'Arrow',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '箭身求和',
    ruleSummary: '箭身路径各格之和等于起点圆球格的数字',
    ruleDetail: '除标准规则外，每条箭头沿箭身经过的所有格子数字之和，必须恰好等于圆球起点格中的数字（箭身在不同行列宫允许重复）。',
    accentIcon: '➔',
  },
  {
    id: 'greater',
    name: '不等号数独',
    shortName: '不等号',
    enName: 'Inequality',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '大小比较',
    ruleSummary: '相邻两格必须满足格边标注的 > 或 < 大小关系',
    ruleDetail: '除标准规则外，相邻格子边界上的不等号（> 或 <）开口指向较大数字、尖端指向较小数字。',
    accentIcon: '≷',
  },
  {
    id: 'antiknight',
    name: '无马步数独',
    shortName: '无马步',
    enName: 'Anti-Knight',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '日字排重',
    ruleSummary: '国际象棋“日”字步距离的两格不能填相同数字',
    ruleDetail: '除标准规则外，任意相距一个象棋马步（横2竖1或横1竖2）的两格不可填入相同数字。选中格子会自动高亮其关联马步格。',
    accentIcon: '♞',
  },
  {
    id: 'skyscraper',
    name: '摩天大楼数独',
    shortName: '摩天大楼',
    enName: 'Skyscraper',
    size: 9,
    boxRows: 3,
    boxCols: 3,
    tag: '四边视线数',
    ruleSummary: '盘外数字表示从该方向望去能看到的高楼栋数（高数遮挡矮数）',
    ruleDetail: '把 1~9 视为高度为 1~9 层的高楼，盘外四边标注的数字表示从该方向沿该行/列望去能看到的楼栋数量（较高的楼会挡住后面较矮的楼）。',
    accentIcon: '🏙',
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
  const h = hashStringFNV1a(`omni-daily-v1:${dateStr}`);
  const variant = VARIANTS[h % VARIANTS.length].id;
  // Rotate between intermediate & expert for balanced daily challenge
  const diffs: Difficulty[] = ['intermediate', 'expert', 'intermediate', 'master'];
  const difficulty = diffs[(h >>> 8) % diffs.length];
  return {
    date: dateStr,
    variant,
    difficulty,
    seed: `omni-sudoku-daily:${dateStr}:${variant}:${difficulty}`,
  };
}
