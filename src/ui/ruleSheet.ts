import type { VariantId } from '../core/types.ts';
import { VARIANT_MAP } from '../core/variants.ts';

interface RuleCardItem {
  icon: string;
  label: string;
  html: string;
}

interface VariantRuleSpec {
  specs: string[];
  cards: RuleCardItem[];
  caption: string;
  tips: [string, string];
  renderDiagram: () => string;
}

function pill(text: string, tone: 'accent' | 'jade' | 'amber' | 'blue' = 'accent'): string {
  return `<span class="rk-pill tone-${tone}">${text}</span>`;
}

// Reusable SVG helpers (strictly theme-aware via CSS classes)
const SVG_OPEN = `<svg class="rule-diagram-svg" viewBox="0 0 280 96" role="img" aria-label="规则图解">`;
const SVG_CLOSE = `</svg>`;

function svgCell(
  x: number,
  y: number,
  w: number,
  h: number,
  val: string,
  cls: string = '',
  valCls: string = ''
): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" class="rd-cell ${cls}"/>${
    val
      ? `<text x="${x + w / 2}" y="${y + h / 2 + 4.5}" text-anchor="middle" class="rd-digit ${valCls}">${val}</text>`
      : ''
  }`;
}

const RULE_SPECS: Record<VariantId, VariantRuleSpec> = {
  mini4: {
    specs: ['4×4 棋盘', '填入 1~4', '2×2 四宫'],
    cards: [
      {
        icon: '▤',
        label: '行列不重',
        html: `每一横行与每一竖列必须填入 ${pill('1~4')}，且 ${pill('不可重复', 'amber')}。`,
      },
      {
        icon: '◰',
        label: '四宫不重',
        html: `四个 ${pill('2×2 粗线宫', 'blue')} 内同样必须包含 ${pill('1~4')} 各一次。`,
      },
    ],
    caption: '每行、每列、每个 2×2 宫恰好出现 1、2、3、4 各一次',
    tips: [
      '优先观察只缺 1 个数字的行、列或 2×2 宫，可直接填出唯一余数。',
      '利用已知数字交叉排除同一 2×2 宫内的其余空格，步步锁死位置。',
    ],
    renderDiagram: () => {
      const vals = [
        ['1', '2', '3', '4'],
        ['3', '4', '1', '2'],
        ['2', '1', '4', '3'],
        ['4', '3', '2', '1'],
      ];
      let out = SVG_OPEN;
      const ox = 22;
      const oy = 10;
      const s = 19;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const hl = r < 2 && c < 2 ? 'rd-fill-accent' : '';
          out += svgCell(ox + c * s, oy + r * s, s, s, vals[r][c], hl);
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 4}" height="${s * 4}" rx="4" class="rd-frame-thick"/>`;
      out += `<line x1="${ox + s * 2}" y1="${oy}" x2="${ox + s * 2}" y2="${oy + s * 4}" class="rd-frame-thick"/>`;
      out += `<line x1="${ox}" y1="${oy + s * 2}" x2="${ox + s * 4}" y2="${oy + s * 2}" class="rd-frame-thick"/>`;
      out += `<text x="118" y="34" class="rd-note-bold">✓ 行：1 2 3 4 不重</text>`;
      out += `<text x="118" y="54" class="rd-note-bold">✓ 列：1 3 2 4 不重</text>`;
      out += `<text x="118" y="74" class="rd-note-accent">✓ 2×2 宫：1 2 3 4</text>`;
      return out + SVG_CLOSE;
    },
  },

  mini6: {
    specs: ['6×6 棋盘', '填入 1~6', '2×3 六宫'],
    cards: [
      {
        icon: '▤',
        label: '行列不重',
        html: `每一横行与每一竖列均包含 ${pill('1~6')}，每个数字 ${pill('仅出现一次', 'amber')}。`,
      },
      {
        icon: '⊟',
        label: '矩形六宫',
        html: `六个 ${pill('2 行 × 3 列', 'blue')} 粗线宫内各自填入 1~6 且不可重复。`,
      },
    ],
    caption: '注意每个宫是「宽 3 格 × 高 2 格」的矩形 2×3 宫',
    tips: [
      '同一水平带只有左右两个 2×3 宫，横向排除数字特别高效。',
      '若某数字在相邻两宫中已占据两行，可直接定位第三宫的落点。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 12;
      const s = 18;
      const sample = [
        ['1', '5', '3', '2', '4', '6'],
        ['4', '2', '6', '1', '3', '5'],
        ['2', '4', '1', '6', '5', '3'],
        ['6', '3', '5', '4', '2', '1'],
      ];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 6; c++) {
          const hl = r < 2 && c < 3 ? 'rd-fill-jade' : '';
          out += svgCell(ox + c * s, oy + r * s, s, s, sample[r][c], hl);
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 6}" height="${s * 4}" rx="4" class="rd-frame-thick"/>`;
      out += `<line x1="${ox + s * 3}" y1="${oy}" x2="${ox + s * 3}" y2="${oy + s * 4}" class="rd-frame-thick"/>`;
      out += `<line x1="${ox}" y1="${oy + s * 2}" x2="${ox + s * 6}" y2="${oy + s * 2}" class="rd-frame-thick"/>`;
      out += `<text x="138" y="34" class="rd-note-bold">2×3 矩形宫</text>`;
      out += `<text x="138" y="53" class="rd-note-jade">1 5 3 / 4 2 6</text>`;
      out += `<text x="138" y="72" class="rd-note-muted">全盘共 6 行 6 列 6 宫</text>`;
      return out + SVG_CLOSE;
    },
  },

  mega12: {
    specs: ['12×12 棋盘', '填入 1~9、A、B、C', '3×4 十二宫'],
    cards: [
      {
        icon: '▦',
        label: '十二种符号',
        html: `使用 ${pill('1~9')} 与 ${pill('A、B、C', 'blue')} 共 12 个符号（A=10，B=11，C=12）。`,
      },
      {
        icon: '⊞',
        label: '行列与 3×4 宫',
        html: `每行、每列及每个 ${pill('3 行 × 4 列', 'amber')} 粗线宫内 12 个符号各出现一次。`,
      },
    ],
    caption: 'A、B、C 只是与 1~9 平等的三种独立符号，不可在同行、同列、同宫重复',
    tips: [
      '先集中逐一扫视出现频次最高的符号（包括 A、B、C），快速打开缺口。',
      '利用 3×4 宫的区块排除（指向对/三链），缩小大盘候选范围。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const box = [
        ['1', '4', '9', 'A'],
        ['7', 'B', '2', '5'],
        ['C', '3', '8', '6'],
      ];
      const ox = 22;
      const oy = 14;
      const s = 22;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          const isLetter = ['A', 'B', 'C'].includes(box[r][c]);
          out += svgCell(ox + c * s, oy + r * s, s, s, box[r][c], isLetter ? 'rd-fill-blue' : '', isLetter ? 'rd-digit-blue' : '');
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 4}" height="${s * 3}" rx="4" class="rd-frame-thick"/>`;
      out += `<text x="126" y="34" class="rd-note-bold">单个 3×4 宫示例</text>`;
      out += `<text x="126" y="54" class="rd-note-blue">包含 1~9 与 A、B、C</text>`;
      out += `<text x="126" y="74" class="rd-note-muted">12 种符号完全不重复</text>`;
      return out + SVG_CLOSE;
    },
  },

  twin: {
    specs: ['15×15 连体盘', '填入 1~9', '两座 9×9 共中宫'],
    cards: [
      {
        icon: '⧉',
        label: '两座独立九宫盘',
        html: `左上与右下各为一座标准 ${pill('9×9 数独')}，各自满足行、列、3×3 宫 1~9 不重。`,
      },
      {
        icon: '❖',
        label: '中央交汇宫联动',
        html: `正中央的 ${pill('共享 3×3 宫', 'amber')} 同时属于两座棋盘，数字必须同时满足两边约束。`,
      },
    ],
    caption: '跨出共享宫后，左上盘与右下盘的行、列互不干扰',
    tips: [
      '当一座棋盘卡壳时，优先向中央共享 3×3 宫推进，用另一座棋盘的线索反哺破局。',
      '共享宫内的行列排除可以同时向左上与右下两条通道传递。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      // Top-left 9x9
      out += `<rect x="34" y="10" width="54" height="54" rx="4" class="rd-cell rd-fill-blue"/>`;
      out += `<rect x="34" y="10" width="54" height="54" rx="4" class="rd-frame-thick"/>`;
      // Bottom-right 9x9
      out += `<rect x="70" y="32" width="54" height="54" rx="4" class="rd-cell rd-fill-jade"/>`;
      out += `<rect x="70" y="32" width="54" height="54" rx="4" class="rd-frame-thick"/>`;
      // Shared center 3x3
      out += `<rect x="70" y="32" width="18" height="32" rx="2" class="rd-cell rd-fill-amber"/>`;
      out += `<rect x="70" y="32" width="18" height="32" rx="2" class="rd-frame-accent"/>`;
      out += `<text x="52" y="32" text-anchor="middle" class="rd-mini-lbl">左上盘</text>`;
      out += `<text x="106" y="70" text-anchor="middle" class="rd-mini-lbl">右下盘</text>`;
      out += `<text x="144" y="36" class="rd-note-bold">双 9×9 蝶翼连体</text>`;
      out += `<text x="144" y="56" class="rd-note-amber">★ 中央 3×3 宫共享</text>`;
      out += `<text x="144" y="76" class="rd-note-muted">两盘各自 1~9 不重复</text>`;
      return out + SVG_CLOSE;
    },
  },

  staircase: {
    specs: ['21×21 三连盘', '填入 1~9', '三座 9×9 斜梯连体'],
    cards: [
      {
        icon: '⬕',
        label: '三座标准九宫盘',
        html: `左上、中盘与右下共 ${pill('三座 9×9 数独')}，每座盘面内部各自 1~9 不重复。`,
      },
      {
        icon: '❖',
        label: '两处交汇宫串联',
        html: `中盘与左上盘、右下盘各自 ${pill('共享 1 个 3×3 交汇宫', 'amber')}，串联整条斜向通道。`,
      },
    ],
    caption: '跨过交汇宫后，三座子盘的行与列互不干扰',
    tips: [
      '优先从左上或右下已知数较多的端点盘推进，把关键数字送进交汇宫。',
      '交汇宫里的数字同时受相邻两座子盘约束，往往最先产生唯一余数。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const drawSq = (x: number, y: number, cls: string) =>
        `<rect x="${x}" y="${y}" width="38" height="38" rx="3" class="rd-cell ${cls}"/><rect x="${x}" y="${y}" width="38" height="38" rx="3" class="rd-frame-thick"/>`;
      out += drawSq(16, 8, 'rd-fill-blue');
      out += drawSq(42, 30, 'rd-fill-jade');
      out += drawSq(68, 52, 'rd-fill-blue');
      out += `<rect x="42" y="30" width="12" height="16" class="rd-cell rd-fill-amber"/><rect x="42" y="30" width="12" height="16" class="rd-frame-accent"/>`;
      out += `<rect x="68" y="52" width="12" height="16" class="rd-cell rd-fill-amber"/><rect x="68" y="52" width="12" height="16" class="rd-frame-accent"/>`;
      out += `<text x="124" y="34" class="rd-note-bold">三座 9×9 斜梯串联</text>`;
      out += `<text x="124" y="54" class="rd-note-amber">★ 两处交汇 3×3 宫</text>`;
      out += `<text x="124" y="74" class="rd-note-muted">每座子盘独立 1~9 不重</text>`;
      return out + SVG_CLOSE;
    },
  },

  flower: {
    specs: ['15×15 五连盘', '填入 1~9', '十字花瓣五连'],
    cards: [
      {
        icon: '✿',
        label: '五座紧密重叠九宫盘',
        html: `中心 9×9 与上、下、左、右四座花瓣 ${pill('共五座 9×9 数独')}，各自满足 1~9 不重复。`,
      },
      {
        icon: '❖',
        label: '共享大面积交叠区',
        html: `每座花瓣盘与中心盘 ${pill('共享 6 个 3×3 宫', 'amber')}，外露 3×9 花瓣边受中心强力牵制。`,
      },
    ],
    caption: '中心 9×9 棋盘的任意改动都会同时影响上下左右四座花瓣盘',
    tips: [
      '先从中心 9×9 棋盘破局，中心每确定一个数，外围两座花瓣盘的行列同时被排除。',
      '四瓣外露的 3 格宽条带与中心盘互补，经常可直接做整行/整列唯余。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      out += `<rect x="44" y="8" width="42" height="80" rx="4" class="rd-cell rd-fill-blue"/>`;
      out += `<rect x="25" y="27" width="80" height="42" rx="4" class="rd-cell rd-fill-jade"/>`;
      out += `<rect x="44" y="27" width="42" height="42" rx="3" class="rd-cell rd-fill-amber"/>`;
      out += `<rect x="44" y="8" width="42" height="80" rx="4" class="rd-frame-thick"/>`;
      out += `<rect x="25" y="27" width="80" height="42" rx="4" class="rd-frame-thick"/>`;
      out += `<rect x="44" y="27" width="42" height="42" rx="3" class="rd-frame-accent"/>`;
      out += `<text x="122" y="34" class="rd-note-bold">五座 9×9 十字花瓣</text>`;
      out += `<text x="122" y="54" class="rd-note-amber">★ 中心与四瓣深度重叠</text>`;
      out += `<text x="122" y="74" class="rd-note-muted">每座 9×9 独立 1~9 不重</text>`;
      return out + SVG_CLOSE;
    },
  },

  sohei: {
    specs: ['21×21 四连环', '填入 1~9', '镂空 3×3 天井'],
    cards: [
      {
        icon: '❖',
        label: '四座环形九宫盘',
        html: `上、左、右、下四座 ${pill('9×9 数独')} 首尾相接围成菱形环，各自 1~9 不重复。`,
      },
      {
        icon: '□',
        label: '四角共享 · 正中镂空',
        html: `相邻两盘 ${pill('共享 4 个交汇 3×3 宫', 'amber')}，正中央留出空白的 3×3 镂空天井。`,
      },
    ],
    caption: '四盘首尾成环互相牵制，中央 3×3 天井无需填数',
    tips: [
      '顺时针逐盘推进，把外围盘解出的数字送入 4 个交汇 3×3 宫。',
      '遇到某盘卡壳时转向相邻子盘，从另一侧交汇宫反向破局。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const sq = (x: number, y: number, cls: string) =>
        `<rect x="${x}" y="${y}" width="34" height="34" rx="3" class="rd-cell ${cls}"/><rect x="${x}" y="${y}" width="34" height="34" rx="3" class="rd-frame-thick"/>`;
      out += sq(48, 8, 'rd-fill-blue');
      out += sq(26, 30, 'rd-fill-jade');
      out += sq(70, 30, 'rd-fill-jade');
      out += sq(48, 52, 'rd-fill-blue');
      // 4 shared overlaps
      for (const [x, y] of [[48, 30], [70, 30], [48, 52], [70, 52]]) {
        out += `<rect x="${x}" y="${y}" width="12" height="12" class="rd-cell rd-fill-amber"/><rect x="${x}" y="${y}" width="12" height="12" class="rd-frame-accent"/>`;
      }
      // Hollow center courtyard
      out += `<rect x="60" y="42" width="10" height="10" class="rd-cell"/>`;
      out += `<text x="122" y="34" class="rd-note-bold">四座 9×9 菱形连环</text>`;
      out += `<text x="122" y="54" class="rd-note-amber">★ 4 处交汇宫 · 中央镂空</text>`;
      out += `<text x="122" y="74" class="rd-note-muted">四盘首尾相连各自不重</text>`;
      return out + SVG_CLOSE;
    },
  },

  samurai: {
    specs: ['21×21 五连盘', '填入 1~9', '五座 9×9 十字连体'],
    cards: [
      {
        icon: '⚔',
        label: '五座标准九宫盘',
        html: `四角与正中共 ${pill('五座 9×9 数独')}，每座盘面内部各自满足行、列、宫 1~9 不重复。`,
      },
      {
        icon: '❖',
        label: '四角交汇宫共享',
        html: `中央盘的四个角与外围四盘 ${pill('共享 4 个 3×3 宫', 'amber')}，形成五盘联动。`,
      },
    ],
    caption: '每条长达 21 格的直线由两段独立的 9 格行/列组成，只在各座 9×9 内部计重',
    tips: [
      '先从外围四角最容易入手的几座子盘推进，把数字“送”进四个交汇 3×3 宫。',
      '中央盘通常已知数较少，依赖四角交汇宫提供的已知数合力解开。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const drawSq = (x: number, y: number, cls: string) =>
        `<rect x="${x}" y="${y}" width="36" height="36" rx="3" class="rd-cell ${cls}"/><rect x="${x}" y="${y}" width="36" height="36" rx="3" class="rd-frame-thick"/>`;
      out += drawSq(24, 8, 'rd-fill-blue');
      out += drawSq(72, 8, 'rd-fill-blue');
      out += drawSq(24, 52, 'rd-fill-blue');
      out += drawSq(72, 52, 'rd-fill-blue');
      out += drawSq(48, 30, 'rd-fill-jade');
      // 4 shared 3x3 overlaps
      const ov = [
        [48, 30],
        [72, 30],
        [48, 52],
        [72, 52],
      ];
      for (const [x, y] of ov) {
        out += `<rect x="${x}" y="${y}" width="12" height="14" class="rd-cell rd-fill-amber"/><rect x="${x}" y="${y}" width="12" height="14" class="rd-frame-accent"/>`;
      }
      out += `<text x="128" y="34" class="rd-note-bold">五座 9×9 X型拼接</text>`;
      out += `<text x="128" y="54" class="rd-note-amber">★ 4 处交汇宫共享约束</text>`;
      out += `<text x="128" y="74" class="rd-note-muted">每座子盘独立 1~9 不重</text>`;
      return out + SVG_CLOSE;
    },
  },

  classic: {
    specs: ['9×9 棋盘', '填入 1~9', '标准九宫'],
    cards: [
      {
        icon: '▤',
        label: '每行每列 1~9',
        html: `9 条横行与 9 条竖列中，数字 ${pill('1~9')} 均须 ${pill('各出现一次', 'amber')}。`,
      },
      {
        icon: '⊞',
        label: '九个 3×3 方宫',
        html: `粗线划分的 9 个 ${pill('3×3 方宫', 'blue')} 内同样 1~9 不重复。`,
      },
    ],
    caption: '任意一格同时受所在行、所在列、所在 3×3 宫三重唯一性约束',
    tips: [
      '从出现次数最多的数字开始做宫内排除，再用唯一余数扫尾。',
      '遇到瓶颈时寻找宫内区块（指向对）与显性/隐性数对来消减候选数。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 18;
      const oy = 12;
      const s = 22;
      const box = [
        ['5', '3', '4'],
        ['6', '7', '2'],
        ['1', '9', '8'],
      ];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const hl = r === 1 && c === 1 ? 'rd-fill-accent' : '';
          out += svgCell(ox + c * s, oy + r * s, s, s, box[r][c], hl);
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 3}" height="${s * 3}" rx="4" class="rd-frame-thick"/>`;
      out += `<line x1="${ox + s * 3 + 4}" y1="${oy + s * 1.5}" x2="${ox + s * 3 + 22}" y2="${oy + s * 1.5}" class="rd-arrow-line"/>`;
      out += `<text x="114" y="34" class="rd-note-bold">三重排重约束</text>`;
      out += `<text x="114" y="54" class="rd-note-accent">行 · 列 · 3×3 宫</text>`;
      out += `<text x="114" y="74" class="rd-note-muted">各自凑齐 1~9 且无重复</text>`;
      return out + SVG_CLOSE;
    },
  },

  diagonal: {
    specs: ['9×9 棋盘', '填入 1~9', '两条主对角线'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '╳',
        label: '双主对角线排重',
        html: `左上到右下、右上到左下 ${pill('两条着色主斜线', 'amber')} 上的 9 格也必须 1~9 不重复。`,
      },
    ],
    caption: '正中心格同时位于两条主对角线上，牵制力极强',
    tips: [
      '中宫、左上宫、右下宫构成主斜线通道，斜线上缺的数往往在角落宫里被迅速锁死。',
      '正中心格若已知某数字，会同时把两条斜线其余 16 格里的该数字全部排除。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 20;
      const oy = 11;
      const s = 15;
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const onD = r === c || r + c === 4;
          const isMid = r === 2 && c === 2;
          const val = isMid ? '5' : r === 0 && c === 0 ? '2' : r === 4 && c === 4 ? '8' : r === 0 && c === 4 ? '7' : r === 4 && c === 0 ? '3' : '';
          out += svgCell(ox + c * s, oy + r * s, s, s, val, isMid ? 'rd-fill-accent' : onD ? 'rd-fill-amber' : '');
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 5}" height="${s * 5}" rx="4" class="rd-frame-thick"/>`;
      out += `<line x1="${ox + 4}" y1="${oy + 4}" x2="${ox + s * 5 - 4}" y2="${oy + s * 5 - 4}" class="rd-dashed-accent"/>`;
      out += `<line x1="${ox + s * 5 - 4}" y1="${oy + 4}" x2="${ox + 4}" y2="${oy + s * 5 - 4}" class="rd-dashed-accent"/>`;
      out += `<text x="112" y="36" class="rd-note-bold">两条着色主对角线</text>`;
      out += `<text x="112" y="56" class="rd-note-amber">每条斜线 9 格 1~9 不重</text>`;
      out += `<text x="112" y="76" class="rd-note-muted">正中格同时约束两条斜线</text>`;
      return out + SVG_CLOSE;
    },
  },

  jigsaw: {
    specs: ['9×9 棋盘', '填入 1~9', '不规则锯齿宫'],
    cards: [
      {
        icon: '▤',
        label: '行列不变',
        html: `每一行与每一列依然保持 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '❖',
        label: '锯齿色块替代方宫',
        html: `取消传统 3×3 方宫，改由 9 个 ${pill('粗线围成的不规则 9 格区', 'jade')} 各自满足 1~9 不重复。`,
      },
    ],
    caption: '每个不规则彩色区域恰好包含 9 个相邻格',
    tips: [
      '善用「等价区域法则」：对比前 N 行与它们覆盖的 N 个锯齿区，突出部分与缺口部分所含数字集合必然完全相同！',
      '细长伸出的锯齿触角往往能对整行或整列形成极强的区块排除。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 20;
      const oy = 12;
      const s = 18;
      // 4x4 schematic showing irregular colored jigsaw pieces
      const reg = [
        [0, 0, 1, 1],
        [0, 1, 1, 2],
        [0, 3, 2, 2],
        [3, 3, 3, 2],
      ];
      const fills = ['rd-fill-accent', 'rd-fill-jade', 'rd-fill-blue', 'rd-fill-amber'];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          out += svgCell(ox + c * s, oy + r * s, s, s, '', fills[reg[r][c]]);
        }
      }
      // Draw bold region borders
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          if (c < 3 && reg[r][c] !== reg[r][c + 1]) {
            out += `<line x1="${ox + (c + 1) * s}" y1="${oy + r * s}" x2="${ox + (c + 1) * s}" y2="${oy + (r + 1) * s}" class="rd-frame-thick"/>`;
          }
          if (r < 3 && reg[r][c] !== reg[r + 1][c]) {
            out += `<line x1="${ox + c * s}" y1="${oy + (r + 1) * s}" x2="${ox + (c + 1) * s}" y2="${oy + (r + 1) * s}" class="rd-frame-thick"/>`;
          }
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 4}" height="${s * 4}" rx="4" class="rd-frame-thick"/>`;
      out += `<text x="110" y="34" class="rd-note-bold">无 3×3 方宫</text>`;
      out += `<text x="110" y="54" class="rd-note-jade">每个粗线色块内 1~9 不重</text>`;
      out += `<text x="110" y="74" class="rd-note-muted">横行与竖列照常 1~9 不重</text>`;
      return out + SVG_CLOSE;
    },
  },

  windoku: {
    specs: ['9×9 棋盘', '填入 1~9', '4 座额外暗窗'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '◫',
        label: '四重暗色窗口',
        html: `盘内 4 个 ${pill('着色 3×3 窗口区', 'blue')}（第 2~4 / 6~8 行列交叉处）也各自 1~9 不重复。`,
      },
    ],
    caption: '四个暗窗之外还隐含着 5 个等价隐藏区（十字通道与四个角块）',
    tips: [
      '把 4 个着色窗口当成额外的 4 个宫来扫描，常能直接看出隐藏唯一数。',
      '进阶技巧：第 1、5、9 行去掉交点后的三个横条，以及第 1、5、9 列的三个竖条，天然构成隐藏的 1~9 区域！',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 18;
      const oy = 11;
      const s = 8.2;
      out += `<rect x="${ox}" y="${oy}" width="${s * 9}" height="${s * 9}" rx="3" class="rd-cell"/>`;
      // 4 windows at (1,1), (1,5), (5,1), (5,5)
      const wins = [
        [1, 1],
        [5, 1],
        [1, 5],
        [5, 5],
      ];
      for (const [cx, cy] of wins) {
        out += `<rect x="${ox + cx * s}" y="${oy + cy * s}" width="${s * 3}" height="${s * 3}" rx="1.5" class="rd-cell rd-fill-blue"/>`;
        out += `<rect x="${ox + cx * s}" y="${oy + cy * s}" width="${s * 3}" height="${s * 3}" rx="1.5" class="rd-frame-blue"/>`;
      }
      // 3x3 grid lines
      for (let k = 1; k <= 2; k++) {
        out += `<line x1="${ox + k * 3 * s}" y1="${oy}" x2="${ox + k * 3 * s}" y2="${oy + 9 * s}" class="rd-frame-mid"/>`;
        out += `<line x1="${ox}" y1="${oy + k * 3 * s}" x2="${ox + 9 * s}" y2="${oy + k * 3 * s}" class="rd-frame-mid"/>`;
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 9}" height="${s * 9}" rx="3" class="rd-frame-thick"/>`;
      out += `<text x="110" y="34" class="rd-note-bold">额外 4 个 3×3 窗口</text>`;
      out += `<text x="110" y="54" class="rd-note-blue">每个浅色窗口 1~9 不重</text>`;
      out += `<text x="110" y="74" class="rd-note-muted">同时满足标准行、列、宫</text>`;
      return out + SVG_CLOSE;
    },
  },

  disjoint: {
    specs: ['9×9 棋盘', '填入 1~9', '九宫同位排重'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '◈',
        label: '九宫同位不重复',
        html: `所有 9 个 3×3 宫中处于 ${pill('相同相对位置', 'jade')}（如九个宫的左上角）的 9 格，数字 1~9 不可重复。`,
      },
    ],
    caption: '同一数字在九个 3×3 宫里必须占据 9 个各不相同的宫内相对位置',
    tips: [
      '盯住某一个数字，如果它已出现在 8 个宫里的 8 种位置，那第 9 宫中它必然落在剩下那个空位坐标！',
      '宫内某格的数字确定后，其余 8 个宫里相同位置的格子都要立刻排除该数。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const drawMiniBox = (ox: number, oy: number, hlR: number, hlC: number, val: string) => {
        const s = 15;
        let b = '';
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            const isHl = r === hlR && c === hlC;
            b += svgCell(ox + c * s, oy + r * s, s, s, isHl ? val : '', isHl ? 'rd-fill-jade' : '');
          }
        }
        b += `<rect x="${ox}" y="${oy}" width="${s * 3}" height="${s * 3}" rx="3" class="rd-frame-thick"/>`;
        return b;
      };
      out += drawMiniBox(16, 22, 0, 0, '7');
      out += drawMiniBox(72, 22, 0, 0, '≠7');
      out += `<path d="M 32 20 Q 56 6 79 20" fill="none" class="rd-arrow-line"/>`;
      out += `<text x="132" y="36" class="rd-note-bold">各宫相同位置排重</text>`;
      out += `<text x="132" y="56" class="rd-note-jade">九宫左上角 1~9 不重</text>`;
      out += `<text x="132" y="76" class="rd-note-muted">其余 8 种相对位置同理</text>`;
      return out + SVG_CLOSE;
    },
  },

  antiknight: {
    specs: ['9×9 棋盘', '填入 1~9', '象棋马步排重'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '♞',
        label: '日字马步排重',
        html: `相距一步国际象棋 ${pill('马步（横2竖1 / 横1竖2）', 'amber')} 的两格，不可填入相同数字。`,
      },
    ],
    caption: '任意数字除了封锁同行同列同宫，还会封锁周围最多 8 个日字落点',
    tips: [
      '当某数字在相邻两宫内仅剩几个候选格时，马步经常能把跨宫的候选格一举打掉。',
      '注意相邻宫的边缘格：一格马步可以直接跨越宫线打到隔壁宫的中部。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 18;
      const oy = 10;
      const s = 15;
      const knights = new Set(['0,1', '0,3', '1,0', '1,4', '3,0', '3,4', '4,1', '4,3']);
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const isMid = r === 2 && c === 2;
          const isK = knights.has(`${r},${c}`);
          out += svgCell(
            ox + c * s,
            oy + r * s,
            s,
            s,
            isMid ? '5' : isK ? '×' : '',
            isMid ? 'rd-fill-accent' : isK ? 'rd-fill-amber' : '',
            isK ? 'rd-digit-warn' : ''
          );
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 5}" height="${s * 5}" rx="4" class="rd-frame-thick"/>`;
      out += `<text x="108" y="35" class="rd-note-bold">中心填 5，日字格禁填 5</text>`;
      out += `<text x="108" y="55" class="rd-note-amber">× 处 8 格均不可为 5</text>`;
      out += `<text x="108" y="75" class="rd-note-muted">横 2 竖 1 或 横 1 竖 2</text>`;
      return out + SVG_CLOSE;
    },
  },

  antiking: {
    specs: ['9×9 棋盘', '填入 1~9', '八方向紧邻排重'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '♔',
        label: '王步八邻不重复',
        html: `任意一格周围 ${pill('八个紧邻格（含 4 个斜对角）', 'amber')} 均不可填入相同数字。`,
      },
    ],
    caption: '跨宫边界的斜对角紧邻格特别容易产生意外排除',
    tips: [
      '重点留意 3×3 宫交界处的四个角格：填入数字后会顺势封锁对角相邻宫的角格。',
      '当某数字在相邻宫的边线上仅剩两格且彼此斜邻另一宫的角格时，常可一举锁死。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 22;
      const oy = 14;
      const s = 22;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const isMid = r === 1 && c === 1;
          out += svgCell(ox + c * s, oy + r * s, s, s, isMid ? '6' : '×', isMid ? 'rd-fill-accent' : 'rd-fill-amber', isMid ? '' : 'rd-digit-warn');
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 3}" height="${s * 3}" rx="4" class="rd-frame-thick"/>`;
      out += `<text x="104" y="34" class="rd-note-bold">中心填 6，八邻禁填 6</text>`;
      out += `<text x="104" y="54" class="rd-note-amber">上下左右 + 四斜角排重</text>`;
      out += `<text x="104" y="74" class="rd-note-muted">跨越宫线同样生效</text>`;
      return out + SVG_CLOSE;
    },
  },

  nonconsecutive: {
    specs: ['9×9 棋盘', '填入 1~9', '相邻禁连号'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '⫰',
        label: '正交两格差不为 1',
        html: `上下左右共享格边的任意两格 ${pill('不可填连续数字', 'amber')}（例如 5 旁边不能填 4 或 6）。`,
      },
    ],
    caption: '斜对角相邻的格子允许连号，仅上下左右正交邻格受限',
    tips: [
      '数字 1 只排斥 2、数字 9 只排斥 8，而中间数字（2~8）会同时排斥上下左右邻格的两个数。',
      '宫内中心格与同宫 4 个边中格正交相邻，如果某两格只剩相邻两数（如 4、5），可迅速消去其共邻格。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 22;
      const oy = 14;
      const s = 22;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const isMid = r === 1 && c === 1;
          const isOrtho = Math.abs(r - 1) + Math.abs(c - 1) === 1;
          out += svgCell(
            ox + c * s,
            oy + r * s,
            s,
            s,
            isMid ? '5' : isOrtho ? '≠4,6' : '',
            isMid ? 'rd-fill-accent' : isOrtho ? 'rd-fill-amber' : '',
            isOrtho ? 'rd-mini-lbl' : ''
          );
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 3}" height="${s * 3}" rx="4" class="rd-frame-thick"/>`;
      out += `<text x="104" y="34" class="rd-note-bold">中心填 5，四邻禁填 4 与 6</text>`;
      out += `<text x="104" y="54" class="rd-note-amber">上下左右两数之差 ≠ 1</text>`;
      out += `<text x="104" y="74" class="rd-note-muted">斜对角邻格允许连续</text>`;
      return out + SVG_CLOSE;
    },
  },

  whisper: {
    specs: ['9×9 棋盘', '填入 1~9', '绿线差 ≥ 5'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '〰',
        label: '相邻格差值 ≥ 5',
        html: `沿翠绿折线任意相邻两格 ${pill('差值至少为 5', 'jade')}；线上高数(6~9)与低数(1~4)交替，${pill('绝不含 5', 'amber')}。`,
      },
    ],
    caption: '4 旁边只能接 9，6 旁边只能接 1，是非常强力的突破口',
    tips: [
      '耳语线上永远不会出现 5，且高低数严格交替（小-大-小-大），可把整条线一分为二判断奇偶段。',
      '4 只能连 9、6 只能连 1；因此 4 和 6 几乎不可能出现在长耳语线中间需要连两个不同邻格的位置！',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 28;
      const s = 32;
      for (let i = 0; i < 4; i++) out += svgCell(ox + i * s, oy, s, s, '', '');
      out += `<line x1="${ox + 16}" y1="${oy + 16}" x2="${ox + 3 * s + 16}" y2="${oy + 16}" class="rd-whisper-line"/>`;
      ['2', '8', '3', '9'].forEach((v, i) => {
        out += `<text x="${ox + i * s + 16}" y="${oy + 21}" text-anchor="middle" class="rd-digit">${v}</text>`;
      });
      out += `<text x="154" y="36" class="rd-note-bold">绿线相邻两格差 ≥ 5</text>`;
      out += `<text x="154" y="56" class="rd-note-jade">✓ 2↔8(差6) · 8↔3(差5)</text>`;
      out += `<text x="154" y="76" class="rd-note-amber">高低数交替 · 禁填 5</text>`;
      return out + SVG_CLOSE;
    },
  },

  renban: {
    specs: ['9×9 棋盘', '填入 1~9', '紫线无序连续'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '∿',
        label: '无序连续整数集',
        html: `每条紫红彩带线上的数字 ${pill('不可重复', 'amber')}，且合在一起恰好是一组 ${pill('不间断连续整数', 'accent')}（顺序不限）。`,
      },
    ],
    caption: '例如 4 格彩带填 5-3-6-4 合法（排序后为 3,4,5,6），填 2-4-5-6 非法',
    tips: [
      '长度为 L 的彩带若已填数字 X，则线上其余格都必须落在 [X−L+1, X+L−1] 区间内。',
      '彩带越长越必含中间数字（如 5 格彩带必含 5，6 格必含 4 和 5），可直接用来定位 5！',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 28;
      const s = 32;
      for (let i = 0; i < 4; i++) out += svgCell(ox + i * s, oy, s, s, '', '');
      out += `<line x1="${ox + 16}" y1="${oy + 16}" x2="${ox + 3 * s + 16}" y2="${oy + 16}" class="rd-renban-line"/>`;
      ['5', '3', '6', '4'].forEach((v, i) => {
        out += `<text x="${ox + i * s + 16}" y="${oy + 21}" text-anchor="middle" class="rd-digit">${v}</text>`;
      });
      out += `<text x="154" y="36" class="rd-note-bold">紫线组成连续整数</text>`;
      out += `<text x="154" y="56" class="rd-note-accent">✓ {5,3,6,4} = 3~6 连续</text>`;
      out += `<text x="154" y="76" class="rd-note-muted">顺序任意，线内不可重复</text>`;
      return out + SVG_CLOSE;
    },
  },

  palindrome: {
    specs: ['9×9 棋盘', '填入 1~9', '灰线首尾对称'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '⇄',
        label: '正读倒读完全相同',
        html: `沿着银蓝回文镜线，从两头向中心对应位置的数字 ${pill('完全对称相等', 'blue')}。`,
      },
    ],
    caption: '首格 = 尾格，第 2 格 = 倒数第 2 格，以此类推',
    tips: [
      '对称位置必须填同一个数：把两格各自能看到的排除数合并起来，候选范围瞬间减半！',
      '一旦回文线某端确定数字，立刻在另一端镜像格填上同一个数。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 28;
      const s = 26;
      for (let i = 0; i < 5; i++) out += svgCell(ox + i * s, oy, s, s, '', i === 0 || i === 4 ? 'rd-fill-blue' : i === 1 || i === 3 ? 'rd-fill-jade' : '');
      out += `<line x1="${ox + 13}" y1="${oy + 13}" x2="${ox + 4 * s + 13}" y2="${oy + 13}" class="rd-pal-line"/>`;
      ['4', '7', '2', '7', '4'].forEach((v, i) => {
        out += `<text x="${ox + i * s + 13}" y="${oy + 18}" text-anchor="middle" class="rd-digit">${v}</text>`;
      });
      out += `<text x="154" y="36" class="rd-note-bold">正读倒读完全对称</text>`;
      out += `<text x="154" y="56" class="rd-note-blue">✓ 4 - 7 - 2 - 7 - 4</text>`;
      out += `<text x="154" y="76" class="rd-note-muted">两端对称格数字必相等</text>`;
      return out + SVG_CLOSE;
    },
  },

  xv: {
    specs: ['9×9 棋盘', '填入 1~9', 'V=5 · X=10'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: 'Ⅹ',
        label: 'V 和为 5 · X 和为 10',
        html: `格边标 ${pill('V', 'jade')} 的两格之和等于 5（1+4 / 2+3）；标 ${pill('X', 'accent')} 的两格之和等于 10（1+9 / 2+8 / 3+7 / 4+6）。`,
      },
    ],
    caption: '标 V 的两格只能是 1~4；标 X 的两格绝不可能出现 5',
    tips: [
      '宫内若出现多个 V 标记，会迅速把 1、2、3、4 四个小数全部占满并锁定！',
      '同一格如果同时挨着 V 和 X，它必然属于 {1,2,3,4}，顺带把 X 的另一端锁定在 {6,7,8,9}。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      // V pair
      out += svgCell(18, 14, 30, 30, '2', 'rd-fill-jade');
      out += svgCell(48, 14, 30, 30, '3', 'rd-fill-jade');
      out += `<circle cx="48" cy="29" r="8" class="rd-cell"/>`;
      out += `<text x="48" y="33" text-anchor="middle" class="rd-note-jade">V</text>`;
      out += `<text x="90" y="34" class="rd-note-bold">V：两格相加 = 5（2 + 3）</text>`;
      // X pair
      out += svgCell(18, 52, 30, 30, '4', 'rd-fill-accent');
      out += svgCell(48, 52, 30, 30, '6', 'rd-fill-accent');
      out += `<circle cx="48" cy="67" r="8" class="rd-cell"/>`;
      out += `<text x="48" y="71" text-anchor="middle" class="rd-note-accent">X</text>`;
      out += `<text x="90" y="72" class="rd-note-accent">X：两格相加 = 10（4 + 6）</text>`;
      return out + SVG_CLOSE;
    },
  },

  quadruple: {
    specs: ['9×9 棋盘', '填入 1~9', '交点圆必含数'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '⊕',
        label: '周围四格必含圈内数',
        html: `四格交点白圆内列出的每一个数字，都必须出现在 ${pill('紧邻该交点的四个格子里', 'blue')}（出现几次即至少填几次）。`,
      },
    ],
    caption: '跨宫交点圆内允许出现重复数字（分居不同行列宫的对角格）',
    tips: [
      '标有 4 个数字的交点圆直接决定了周围四格的全部数字集合，把宫内其余格的这些数字统统排除！',
      '若交点圆里某数字已无处可放、只剩四格之一合法，则可直接落子。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 22;
      const oy = 14;
      const s = 34;
      out += svgCell(ox, oy, s, s, '1', 'rd-fill-blue');
      out += svgCell(ox + s, oy, s, s, '8', 'rd-fill-blue');
      out += svgCell(ox, oy + s, s, s, '4', 'rd-fill-blue');
      out += svgCell(ox + s, oy + s, s, s, '6', 'rd-fill-blue');
      out += `<circle cx="${ox + s}" cy="${oy + s}" r="14" class="rd-quad-circle"/>`;
      out += `<text x="${ox + s}" y="${oy + s - 1}" text-anchor="middle" class="rd-quad-mini">1 4</text>`;
      out += `<text x="${ox + s}" y="${oy + s + 9}" text-anchor="middle" class="rd-quad-mini">8</text>`;
      out += `<text x="108" y="34" class="rd-note-bold">交点圆内含 1、4、8</text>`;
      out += `<text x="108" y="54" class="rd-note-blue">✓ 周围四格全包含 1、4、8</text>`;
      out += `<text x="108" y="74" class="rd-note-muted">第 4 格为其他任意合法数</text>`;
      return out + SVG_CLOSE;
    },
  },

  littlekiller: {
    specs: ['9×9 棋盘', '填入 1~9', '盘外斜线和'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '↘',
        label: '斜线之和（允许重数）',
        html: `盘外带斜向箭头的数字等于 ${pill('沿箭头方向整条对角线之和', 'amber')}，${pill('斜线上允许相同数字重复', 'jade')}。`,
      },
    ],
    caption: '与杀手数独不同，小杀手斜线只管总和，只要不违反行列宫即可重复填同数',
    tips: [
      '先找 2~3 格的短斜线极值（如 2 格=18 必为 9+9，2 格=2 必为 1+1，3 格=26 必为 9+9+8）！',
      '记住同一斜线上只要跨不同行列宫就能重复填相同数字，别误按“不重复”排掉了正解。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      out += `<text x="18" y="22" text-anchor="middle" class="rd-clue-big">14</text>`;
      out += `<text x="31" y="25" class="rd-note-accent">↘</text>`;
      const ox = 36;
      const oy = 18;
      const s = 22;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const onD = r === c;
          const v = r === 0 && c === 0 ? '4' : r === 1 && c === 1 ? '6' : r === 2 && c === 2 ? '4' : '';
          out += svgCell(ox + c * s, oy + r * s, s, s, v, onD ? 'rd-fill-amber' : '');
        }
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 3}" height="${s * 3}" rx="3" class="rd-frame-thick"/>`;
      out += `<text x="116" y="34" class="rd-note-bold">沿 ↘ 整条斜线求和 = 14</text>`;
      out += `<text x="116" y="54" class="rd-note-amber">✓ 4 + 6 + 4 = 14</text>`;
      out += `<text x="116" y="74" class="rd-note-jade">斜线上允许数字重复</text>`;
      return out + SVG_CLOSE;
    },
  },

  killer: {
    specs: ['9×9 棋盘', '填入 1~9', '虚线笼求和'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '∑',
        label: '笼内求和且不重',
        html: `虚线笼内数字 ${pill('相加等于', 'accent')} 左上角总和数，且同一笼内 ${pill('数字不可重复', 'amber')}。`,
      },
    ],
    caption: '1~9 之和恒为 45，善用整行/整列/整宫的 45 总和反推突出格',
    tips: [
      '先找唯一拆分的极值笼：2 格=3(1+2)、2 格=17(8+9)、3 格=6(1+2+3)、3 格=24(7+8+9)。',
      '统计某一宫或某两行内完整笼子的总和，与 45（或 90）作差，即可秒算突出一格的精确数字！',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 20;
      const oy = 22;
      const w = 36;
      const h = 44;
      out += svgCell(ox, oy, w, h, '4', 'rd-fill-amber');
      out += svgCell(ox + w, oy, w, h, '7', 'rd-fill-amber');
      out += `<rect x="${ox + 3}" y="${oy + 3}" width="${w * 2 - 6}" height="${h - 6}" rx="4" class="rd-cage-dash"/>`;
      out += `<rect x="${ox + 4}" y="${oy + 4}" width="16" height="12" rx="2" class="rd-cell"/>`;
      out += `<text x="${ox + 12}" y="${oy + 13}" text-anchor="middle" class="rd-cage-num">11</text>`;
      out += `<text x="110" y="34" class="rd-note-bold">虚线笼目标和 = 11</text>`;
      out += `<text x="110" y="54" class="rd-note-jade">✓ 4 + 7 = 11 且不重复</text>`;
      out += `<text x="110" y="74" class="rd-note-muted">每行 / 列 / 宫满和恒为 45</text>`;
      return out + SVG_CLOSE;
    },
  },

  skyscraper: {
    specs: ['9×9 棋盘', '填入 1~9', '四边高楼视线'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '🏙',
        label: '高楼遮挡矮楼',
        html: `把数字 1~9 看作楼高，盘外线索表示从该方向望去 ${pill('能看到的楼栋数', 'blue')}（${pill('高楼会挡住后面的矮楼', 'amber')}）。`,
      },
    ],
    caption: '线索 1 表示紧挨该边的第一格必为 9；线索 9 表示整行按 1~9 递增',
    tips: [
      '从外侧线索为 1（首格必为 9）或很大（如 5、6，限制 9 必须远离该边）的方向入手。',
      '线索为 2 且首格为 8 时，9 必在中间某处，而在 8 与 9 之间的格一定都比 8 矮。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      // Left clue "2" + arrow + 4 building bars [2][4][1][3]
      out += `<text x="20" y="52" text-anchor="middle" class="rd-clue-big">2</text>`;
      out += `<line x1="30" y1="48" x2="46" y2="48" class="rd-arrow-line"/>`;
      out += `<polyline points="42,44 47,48 42,52" fill="none" class="rd-arrow-line"/>`;
      const heights = [
        { v: '2', h: 24, vis: true },
        { v: '4', h: 46, vis: true },
        { v: '1', h: 14, vis: false },
        { v: '3', h: 35, vis: false },
      ];
      heights.forEach((b, idx) => {
        const x = 54 + idx * 24;
        const y = 74 - b.h;
        out += `<rect x="${x}" y="${y}" width="20" height="${b.h}" rx="3" class="rd-cell ${b.vis ? 'rd-fill-blue' : 'rd-fill-muted'}"/>`;
        out += `<text x="${x + 10}" y="86" text-anchor="middle" class="rd-mini-lbl">${b.v}</text>`;
      });
      out += `<text x="160" y="34" class="rd-note-bold">从左望去可见 2 栋</text>`;
      out += `<text x="160" y="54" class="rd-note-blue">可见：2 → 4（蓝）</text>`;
      out += `<text x="160" y="74" class="rd-note-muted">1、3 被 4 遮挡不可见</text>`;
      return out + SVG_CLOSE;
    },
  },

  sandwich: {
    specs: ['9×9 棋盘', '填入 1~9', '1 与 9 夹和'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '🥪',
        label: '1 与 9 之间求和',
        html: `盘外上边与左边的数字等于该列/行中 ${pill('严格夹在 1 和 9 之间', 'amber')} 的所有数字之和（${pill('0 表示 1 和 9 相邻', 'jade')}）。`,
      },
    ],
    caption: '1 和 9 本身不计入夹和，只累加夹在它俩中间的格子',
    tips: [
      '整行 2~8 之和恒为 35！线索越大（如 30~35），1 和 9 越靠近两端；线索为 0 时 1 和 9 必须紧贴。',
      '线索为 2~8 时（如 4、6），先列出能凑出该和的极少数组合，反推 1 和 9 之间的格数。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      out += `<text x="20" y="47" text-anchor="middle" class="rd-clue-big">6</text>`;
      out += `<line x1="30" y1="43" x2="40" y2="43" class="rd-arrow-line"/>`;
      const cells = [
        { v: '5', cls: '' },
        { v: '1', cls: 'rd-fill-accent' },
        { v: '4', cls: 'rd-fill-amber' },
        { v: '2', cls: 'rd-fill-amber' },
        { v: '9', cls: 'rd-fill-accent' },
        { v: '7', cls: '' },
      ];
      cells.forEach((c, idx) => {
        out += svgCell(44 + idx * 24, 28, 24, 28, c.v, c.cls);
      });
      out += `<path d="M 92 60 L 92 66 L 140 66 L 140 60" fill="none" class="rd-frame-accent"/>`;
      out += `<text x="116" y="80" text-anchor="middle" class="rd-note-amber">4 + 2 = 6</text>`;
      out += `<text x="196" y="38" class="rd-note-bold">1 与 9 之间</text>`;
      out += `<text x="196" y="58" class="rd-note-amber">夹和 = 6</text>`;
      out += `<text x="196" y="78" class="rd-note-muted">1 和 9 不计入</text>`;
      return out + SVG_CLOSE;
    },
  },

  thermo: {
    specs: ['9×9 棋盘', '填入 1~9', '温度计严格递增'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '🌡',
        label: '从圆球严格变大',
        html: `沿每根温度计从 ${pill('圆球起点', 'accent')} 到管身末端，数字必须 ${pill('严格递增', 'jade')}（后一格大于前一格）。`,
      },
    ],
    caption: '温度计越长，每一格允许的上下界范围就越窄',
    tips: [
      '长度为 L 的温度计，起点圆球最大不超过 10−L，末端最小不低于 L（例如 6 格温度计起点只能是 1~4）。',
      '一旦温度计中间某格填出数字，立刻同步收紧它前面格的上限与后面格的下限。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 20;
      const oy = 28;
      const s = 32;
      for (let i = 0; i < 4; i++) out += svgCell(ox + i * s, oy, s, s, '', '');
      out += `<line x1="${ox + 16}" y1="${oy + 16}" x2="${ox + 3 * s + 16}" y2="${oy + 16}" class="rd-thermo-tube"/>`;
      out += `<circle cx="${ox + 16}" cy="${oy + 16}" r="11" class="rd-thermo-bulb"/>`;
      ['2', '4', '6', '9'].forEach((v, i) => {
        out += `<text x="${ox + i * s + 16}" y="${oy + 21}" text-anchor="middle" class="rd-digit">${v}</text>`;
      });
      out += `<text x="160" y="36" class="rd-note-bold">从圆泡出发严格递增</text>`;
      out += `<text x="160" y="56" class="rd-note-jade">✓ 2 &lt; 4 &lt; 6 &lt; 9</text>`;
      out += `<text x="160" y="76" class="rd-note-muted">不可相等，不可变小</text>`;
      return out + SVG_CLOSE;
    },
  },

  arrow: {
    specs: ['9×9 棋盘', '填入 1~9', '箭身之和等于圆球'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '➔',
        label: '箭身求和等于圆球',
        html: `沿着箭身路径经过的所有格子 ${pill('数字之和', 'amber')} 必须等于 ${pill('圆球起点格', 'accent')} 的数字。`,
      },
    ],
    caption: '若箭身跨越多行多宫，不冲突的箭身格之间允许出现相同数字',
    tips: [
      '圆球格最大为 9，因此 3 格或 4 格长箭身的数字往往非常小（多为 1、2、3、4）。',
      '反向推演：如果 3 格箭身全在同一宫，最小和为 1+2+3=6，圆球至少为 6！',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 18;
      const oy = 28;
      const s = 30;
      for (let i = 0; i < 4; i++) out += svgCell(ox + i * s, oy, s, s, '', i === 0 ? 'rd-fill-accent' : 'rd-fill-amber');
      out += `<circle cx="${ox + 15}" cy="${oy + 15}" r="11" fill="none" class="rd-arrow-bulb"/>`;
      out += `<line x1="${ox + 26}" y1="${oy + 15}" x2="${ox + 3 * s + 22}" y2="${oy + 15}" class="rd-arrow-line"/>`;
      out += `<polyline points="${ox + 3 * s + 16},${oy + 9} ${ox + 3 * s + 23},${oy + 15} ${ox + 3 * s + 16},${oy + 21}" fill="none" class="rd-arrow-line"/>`;
      ['9', '2', '3', '4'].forEach((v, i) => {
        out += `<text x="${ox + i * s + 15}" y="${oy + 20}" text-anchor="middle" class="rd-digit">${v}</text>`;
      });
      out += `<text x="150" y="36" class="rd-note-bold">箭身之和 = 圆球格</text>`;
      out += `<text x="150" y="56" class="rd-note-amber">✓ 2 + 3 + 4 = 9</text>`;
      out += `<text x="150" y="76" class="rd-note-muted">跨宫不冲突时箭身可重数</text>`;
      return out + SVG_CLOSE;
    },
  },

  kropki: {
    specs: ['9×9 棋盘', '填入 1~9', '白点差一 · 黑点倍半'],
    cards: [
      {
        icon: '○',
        label: '白点相差 1',
        html: `两格之间有 ${pill('白点 ○', 'blue')} 表示两数连续相邻，${pill('差值为 1')}（如 4 与 5）。`,
      },
      {
        icon: '●',
        label: '黑点成 2 倍',
        html: `两格之间有 ${pill('黑点 ●', 'amber')} 表示一数是另一数的 ${pill('2 倍', 'amber')}（仅 1-2、2-4、3-6、4-8 四组）。`,
      },
    ],
    caption: '同时遵循标准行、列、3×3 宫 1~9 不重复规则',
    tips: [
      '黑点只能包含 {1,2,3,4,6,8}，5、7、9 永远不可能挨着黑点！',
      '连续两个黑点（●-●）的 3 格链必为 1-2-4 或 2-4-8，中间格只能是 2 或 4。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      // White dot pair
      out += svgCell(18, 14, 30, 30, '4', 'rd-fill-blue');
      out += svgCell(48, 14, 30, 30, '5', 'rd-fill-blue');
      out += `<circle cx="48" cy="29" r="5.5" class="rd-kropki-w"/>`;
      out += `<text x="90" y="34" class="rd-note-bold">白点 ○：两数相差 1（4 与 5）</text>`;
      // Black dot pair
      out += svgCell(18, 52, 30, 30, '3', 'rd-fill-amber');
      out += svgCell(48, 52, 30, 30, '6', 'rd-fill-amber');
      out += `<circle cx="48" cy="67" r="5.5" class="rd-kropki-b"/>`;
      out += `<text x="90" y="72" class="rd-note-amber">黑点 ●：2 倍关系（3 与 6）</text>`;
      return out + SVG_CLOSE;
    },
  },

  oddeven: {
    specs: ['9×9 棋盘', '填入 1~9', '圆奇方偶'],
    cards: [
      {
        icon: '◉',
        label: '圆格必为奇数',
        html: `带 ${pill('圆形暗纹', 'accent')} 的格子只能填入奇数 ${pill('1, 3, 5, 7, 9')}。`,
      },
      {
        icon: '◼',
        label: '方格必为偶数',
        html: `带 ${pill('方形暗纹', 'blue')} 的格子只能填入偶数 ${pill('2, 4, 6, 8', 'blue')}。`,
      },
    ],
    caption: '每行、每列、每宫固定有 5 个奇数与 4 个偶数',
    tips: [
      '若某一行或某一宫已标出全部 4 个偶数方格，其余无标记空格必然全部是奇数！',
      '同理，一旦找出某宫内的 5 个奇数格，剩下 4 格便只能填 2、4、6、8。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      out += svgCell(22, 24, 42, 42, '', '');
      out += `<circle cx="43" cy="45" r="15" class="rd-oe-shape"/>`;
      out += `<text x="43" y="50" text-anchor="middle" class="rd-digit">7</text>`;
      out += svgCell(74, 24, 42, 42, '', '');
      out += `<rect x="81" y="31" width="28" height="28" rx="4" class="rd-oe-shape"/>`;
      out += `<text x="95" y="50" text-anchor="middle" class="rd-digit">4</text>`;
      out += `<text x="130" y="38" class="rd-note-bold">圆形暗纹 = 奇数</text>`;
      out += `<text x="130" y="53" class="rd-note-muted">1 · 3 · 5 · 7 · 9（共 5 个）</text>`;
      out += `<text x="130" y="72" class="rd-note-blue">方形暗纹 = 偶数（2·4·6·8）</text>`;
      return out + SVG_CLOSE;
    },
  },

  greater: {
    specs: ['9×9 棋盘', '填入 1~9', '相邻大小比较'],
    cards: [
      {
        icon: '⊞',
        label: '标准数独规则',
        html: `每行、每列、每个 3×3 宫内 ${pill('1~9 不重复')}。`,
      },
      {
        icon: '≷',
        label: '开口朝大 · 尖端朝小',
        html: `格边标注的 ${pill('> / <', 'accent')} 符号表示相邻两格的大小关系，${pill('开口指向较大数', 'jade')}。`,
      },
    ],
    caption: '顺着不等号一路推导，往往能直接定位出宫内的 1 和 9',
    tips: [
      '寻找「全向内指」的极小格（周边符号尖端全朝向它，很可能是 1）与「全向外指」的极大格（很可能是 9）。',
      '连续单调链（如 A > B > C > D）会自动把头尾格的取值区间压得很窄。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 18;
      const oy = 28;
      const s = 34;
      out += svgCell(ox, oy, s, s, '7', 'rd-fill-jade');
      out += svgCell(ox + s, oy, s, s, '3', '');
      out += svgCell(ox + s * 2, oy, s, s, '8', 'rd-fill-jade');
      // > between 7 and 3
      out += `<circle cx="${ox + s}" cy="${oy + s / 2}" r="7" class="rd-cell"/>`;
      out += `<polyline points="${ox + s - 2.5},${oy + s / 2 - 3.5} ${ox + s + 3},${oy + s / 2} ${ox + s - 2.5},${oy + s / 2 + 3.5}" fill="none" class="rd-greater-mark"/>`;
      // < between 3 and 8
      out += `<circle cx="${ox + s * 2}" cy="${oy + s / 2}" r="7" class="rd-cell"/>`;
      out += `<polyline points="${ox + s * 2 + 2.5},${oy + s / 2 - 3.5} ${ox + s * 2 - 3},${oy + s / 2} ${ox + s * 2 + 2.5},${oy + s / 2 + 3.5}" fill="none" class="rd-greater-mark"/>`;
      out += `<text x="134" y="38" class="rd-note-bold">7 &gt; 3 &lt; 8</text>`;
      out += `<text x="134" y="58" class="rd-note-jade">开口朝向较大数字</text>`;
      out += `<text x="134" y="76" class="rd-note-muted">尖端指向较小数字</text>`;
      return out + SVG_CLOSE;
    },
  },

  fog: {
    specs: ['9×9 棋盘', '填入 1~9', '迷雾探索 · 隐藏黑白点'],
    cards: [
      {
        icon: '☁',
        label: '填对驱散迷雾',
        html: `盘面初始被 ${pill('迷雾', 'blue')} 覆盖；每填入一个 ${pill('正确数字', 'jade')}，立即照亮周围 ${pill('3×3 范围', 'accent')}，填错则迷雾不散。`,
      },
      {
        icon: '◐',
        label: '隐藏黑白点线索',
        html: `迷雾下藏有黑白点：${pill('白点两数差 1', 'amber')}，${pill('黑点两数成 2 倍', 'accent')}，显露后即可参与推理。`,
      },
    ],
    caption: '每填对一格即点亮周围 3×3 区域并显露隐藏黑白点，步步拨云见日',
    tips: [
      '从已点亮岛屿内已显露的黑白点与已知数入手，先推出边缘必定的数字来向外开图。',
      '填入数字后若周边迷雾立刻散开，即印证该步正确；迷雾未动则说明该数字有误。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 12;
      const s = 24;
      const cells = [
        ['4', '5', '?'],
        ['2', '8', '?'],
        ['?', '?', '?'],
      ];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const isFog = cells[r][c] === '?';
          const cls = isFog ? 'rd-fog-tile' : r === 0 && c < 2 ? 'rd-fill-jade' : '';
          out += svgCell(ox + c * s, oy + r * s, s, s, isFog ? '☁' : cells[r][c], cls, isFog ? 'rd-fog-q' : '');
        }
      }
      // Revealed white dot between 4 and 5, black dot between 4 and 2
      out += `<circle cx="${ox + s}" cy="${oy + s / 2}" r="4.5" class="rd-kropki-w"/>`;
      out += `<circle cx="${ox + s / 2}" cy="${oy + s}" r="4.5" class="rd-kropki-b"/>`;
      out += `<rect x="${ox}" y="${oy}" width="${s * 3}" height="${s * 3}" rx="4" class="rd-frame-thick"/>`;
      out += `<text x="108" y="30" class="rd-note-jade">✓ 填对数字 → 照亮 3×3</text>`;
      out += `<text x="108" y="51" class="rd-note-bold">显露隐藏 ○ 差一 / ● 两倍</text>`;
      out += `<text x="108" y="72" class="rd-note-muted">未探明格以迷雾遮蔽</text>`;
      return out + SVG_CLOSE;
    },
  },

  dutchwhisper: {
    specs: ['9×9 棋盘', '填入 1~9', '暖橙折线 · 差值 ≥ 4'],
    cards: [
      {
        icon: '≈',
        label: '相邻差值至少为 4',
        html: `暖橙折线上任意相邻两格的数字之差必须 ${pill('≥ 4', 'amber')}（例如 5 可配 1 或 9，4 可配 8 或 9）。`,
      },
      {
        icon: '⇄',
        label: '允许 5 上线',
        html: `与德语耳语线不同，数字 ${pill('5', 'accent')} 可以出现在荷兰耳语线上，但两侧相邻格只能是 ${pill('1 或 9', 'blue')}。`,
      },
    ],
    caption: '橙色折线上任意相邻两格满足 |a − b| ≥ 4（高低交替更灵活）',
    tips: [
      '线上出现 5 时，其紧邻格必定是 1 或 9；若 5 夹在中间，两端必一为 1、一为 9。',
      '4 只能配 8、9；6 只能配 1、2，中段数字对邻格的筛选力最强。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 24;
      const s = 30;
      const vals = ['1', '5', '9', '4', '8'];
      for (let i = 0; i < 5; i++) {
        out += svgCell(ox + i * s, oy, s, s, '');
      }
      out += `<polyline points="${ox + 15},${oy + 15} ${ox + s * 4 + 15},${oy + 15}" fill="none" class="rd-dutch-line"/>`;
      for (let i = 0; i < 5; i++) {
        out += `<text x="${ox + i * s + 15}" y="${oy + 20}" text-anchor="middle" class="rd-digit">${vals[i]}</text>`;
      }
      out += `<text x="176" y="34" class="rd-note-amber">✓ |1−5|=4, |5−9|=4</text>`;
      out += `<text x="176" y="54" class="rd-note-bold">✓ |9−4|=5, |4−8|=4</text>`;
      out += `<text x="176" y="74" class="rd-note-muted">5 仅能紧邻 1 或 9</text>`;
      return out + SVG_CLOSE;
    },
  },

  nabner: {
    specs: ['9×9 棋盘', '填入 1~9', '金黄折线 · 两两差 ≥ 2'],
    cards: [
      {
        icon: '⋈',
        label: '全线两两不连续',
        html: `金黄折线上 ${pill('任意两格', 'amber')}（不限相邻）既不可重复也不可连续，差值均须 ${pill('≥ 2', 'accent')}。`,
      },
      {
        icon: '⑤',
        label: '最长五格唯一组',
        html: `一条 5 格纳布纳线只能由 ${pill('1、3、5、7、9', 'jade')} 五个奇数组成（顺序不限）。`,
      },
    ],
    caption: '同一条金黄线上的任意两格都满足 |a − b| ≥ 2（无重无连号）',
    tips: [
      '先看最长纳布纳线：5 格线直接定死为 {1,3,5,7,9}，4 格线也大幅压缩剩余数字。',
      '每在线上确定一个数字 x，整条线其余所有格都立刻排除 x−1、x、x+1。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 24;
      const s = 30;
      const vals = ['2', '7', '4', '9'];
      for (let i = 0; i < 4; i++) {
        out += svgCell(ox + i * s, oy, s, s, '');
      }
      out += `<polyline points="${ox + 15},${oy + 15} ${ox + s * 3 + 15},${oy + 15}" fill="none" class="rd-nabner-line"/>`;
      for (let i = 0; i < 4; i++) {
        out += `<text x="${ox + i * s + 15}" y="${oy + 20}" text-anchor="middle" class="rd-digit">${vals[i]}</text>`;
      }
      out += `<text x="150" y="34" class="rd-note-amber">排序：{2, 4, 7, 9}</text>`;
      out += `<text x="150" y="54" class="rd-note-jade">✓ 任意两格差值均 ≥ 2</text>`;
      out += `<text x="150" y="74" class="rd-note-muted">整线不重复、不连号</text>`;
      return out + SVG_CLOSE;
    },
  },

  regionsum: {
    specs: ['9×9 棋盘', '填入 1~9', '天蓝折线 · 各宫等和'],
    cards: [
      {
        icon: '≍',
        label: '宫界分段求和相等',
        html: `每条天蓝折线被 ${pill('3×3 宫粗边线', 'blue')} 切分为多段，每段内所有格数字之和 ${pill('完全相等', 'accent')}。`,
      },
      {
        icon: '①',
        label: '单格宫段定上限',
        html: `若某条宫和线在某个宫内只占 1 格，则该格数字就是整条线的 ${pill('各宫目标和', 'jade')}（必 ≤ 9）。`,
      },
    ],
    caption: '天蓝线穿过不同 3×3 宫时，每一宫内经过格子的数字之和完全相等',
    tips: [
      '寻找含 1 格宫段的蓝线：单格值直接等于另一宫多格之和，马上限制大数与小数。',
      '同一 3×3 宫内的分段数字互不重复，例如 2 格宫段最小和为 3、3 格最小和为 6。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 18;
      const s = 30;
      const cells = [
        { c: 0, r: 0, v: '2', hl: 'rd-fill-blue' },
        { c: 1, r: 0, v: '6', hl: 'rd-fill-blue' },
        { c: 2, r: 0, v: '8', hl: 'rd-fill-jade' },
        { c: 2, r: 1, v: '', hl: '' },
      ];
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 4; c++) {
          const hit = cells.find((x) => x.r === r && x.c === c);
          out += svgCell(ox + c * s, oy + r * s, s, s, '', hit?.hl ?? '');
        }
      }
      // Thick box divider between col 1 and col 2
      out += `<line x1="${ox + s * 2}" y1="${oy - 3}" x2="${ox + s * 2}" y2="${oy + s * 2 + 3}" class="rd-frame-thick"/>`;
      out += `<polyline points="${ox + 15},${oy + 15} ${ox + s + 15},${oy + 15} ${ox + s * 2 + 15},${oy + 15}" fill="none" class="rd-regionsum-line"/>`;
      out += `<text x="${ox + 15}" y="${oy + 20}" text-anchor="middle" class="rd-digit">2</text>`;
      out += `<text x="${ox + s + 15}" y="${oy + 20}" text-anchor="middle" class="rd-digit">6</text>`;
      out += `<text x="${ox + s * 2 + 15}" y="${oy + 20}" text-anchor="middle" class="rd-digit">8</text>`;
      out += `<text x="150" y="34" class="rd-note-blue">左宫段：2 + 6 = 8</text>`;
      out += `<text x="150" y="54" class="rd-note-jade">右宫段：8 = 8 ✓</text>`;
      out += `<text x="150" y="74" class="rd-note-muted">粗线为 3×3 宫边界</text>`;
      return out + SVG_CLOSE;
    },
  },

  between: {
    specs: ['9×9 棋盘', '填入 1~9', '空心圆端点 · 严居其间'],
    cards: [
      {
        icon: '⊶',
        label: '严格介于两端之间',
        html: `带 ${pill('空心圆端点', 'blue')} 的区间线上，所有内部格数字必须 ${pill('严格大于小端点、严格小于大端点', 'accent')}。`,
      },
      {
        icon: '⊘',
        label: '内部不含 1 与 9',
        html: `数字 ${pill('1 和 9', 'amber')} 永远不可能落在区间线内部格中，常被推向端点圆圈。`,
      },
    ],
    caption: '线身内部每一格都满足 min(端点) < 内部格 < max(端点)',
    tips: [
      '若 3 格内部线都位于同一宫或同行（互不重复），两端点之差至少为 4。',
      '已知一个端点为 2 时，另一端点必 ≥ 4 且内部格全部 ≥ 3。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 24;
      const s = 32;
      const vals = ['2', '5', '3', '7'];
      for (let i = 0; i < 4; i++) out += svgCell(ox + i * s, oy, s, s, '');
      out += `<line x1="${ox + 26}" y1="${oy + 16}" x2="${ox + s * 3 + 6}" y2="${oy + 16}" class="rd-between-line"/>`;
      out += `<circle cx="${ox + 16}" cy="${oy + 16}" r="11" class="rd-between-bulb"/>`;
      out += `<circle cx="${ox + s * 3 + 16}" cy="${oy + 16}" r="11" class="rd-between-bulb"/>`;
      for (let i = 0; i < 4; i++) {
        out += `<text x="${ox + i * s + 16}" y="${oy + 20.5}" text-anchor="middle" class="rd-digit">${vals[i]}</text>`;
      }
      out += `<text x="156" y="34" class="rd-note-bold">端点：2 与 7</text>`;
      out += `<text x="156" y="54" class="rd-note-jade">✓ 2 &lt; 5, 3 &lt; 7</text>`;
      out += `<text x="156" y="74" class="rd-note-muted">内部格绝不出现 1 或 9</text>`;
      return out + SVG_CLOSE;
    },
  },

  lockout: {
    specs: ['9×9 棋盘', '填入 1~9', '菱形端点差≥4 · 内部严居其外'],
    cards: [
      {
        icon: '◈',
        label: '端点差值至少为 4',
        html: `紫红隔离线两端的 ${pill('菱形格', 'accent')} 数字之差必须 ${pill('≥ 4', 'amber')}（且不可同时为 1 和 9）。`,
      },
      {
        icon: '⇄',
        label: '内部严格落在区间外',
        html: `线身所有内部格数字必须 ${pill('小于小菱形 或 大于大菱形', 'blue')}，严禁落入两端闭区间内。`,
      },
    ],
    caption: '两端菱形差 ≥ 4，线身内部格全部严格在两端数字区间之外',
    tips: [
      '菱形两端为 3 和 7 时，内部格只能填 {1, 2, 8, 9}；两端为 2 和 8 时，内部只能填 {1, 9}。',
      '1 和 9 绝不能同时作为同一条隔离线的两个端点，否则内部无任何合法数字可填。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 24;
      const s = 32;
      const vals = ['3', '1', '9', '7'];
      for (let i = 0; i < 4; i++) out += svgCell(ox + i * s, oy, s, s, '');
      out += `<line x1="${ox + 16}" y1="${oy + 16}" x2="${ox + s * 3 + 16}" y2="${oy + 16}" class="rd-lockout-line"/>`;
      for (const cx of [ox + 16, ox + s * 3 + 16]) {
        const cy = oy + 16;
        out += `<polygon points="${cx},${cy - 12} ${cx + 12},${cy} ${cx},${cy + 12} ${cx - 12},${cy}" class="rd-lockout-diamond"/>`;
      }
      for (let i = 0; i < 4; i++) {
        out += `<text x="${ox + i * s + 16}" y="${oy + 20.5}" text-anchor="middle" class="rd-digit">${vals[i]}</text>`;
      }
      out += `<text x="156" y="34" class="rd-note-accent">菱形：3 与 7（差 4）</text>`;
      out += `<text x="156" y="54" class="rd-note-jade">✓ 内部 1 &lt; 3, 9 &gt; 7</text>`;
      out += `<text x="156" y="74" class="rd-note-muted">区间 [3..7] 为禁区</text>`;
      return out + SVG_CLOSE;
    },
  },

  entropic: {
    specs: ['9×9 棋盘', '填入 1~9', '珊瑚粉线 · 三连小中大'],
    cards: [
      {
        icon: '◬',
        label: '任意连续三格三态齐全',
        html: `珊瑚粉线上任意连续 3 格必各含 ${pill('小{1,2,3}', 'blue')}、${pill('中{4,5,6}', 'amber')}、${pill('大{7,8,9}', 'accent')} 各一。`,
      },
      {
        icon: '↻',
        label: '隔三同档周期律',
        html: `沿着折线每隔 3 格（第 1 格与第 4 格、第 2 格与第 5 格）必定属于 ${pill('同一大小档位', 'jade')}。`,
      },
    ],
    caption: '任意连续 3 格包含低{1-3}、中{4-6}、高{7-9}各一个数字',
    tips: [
      '顺着线每 3 格划为同组，只要确定前 3 格中任意 2 格的档位，整条线每格档位全部锁定。',
      '同一 3×3 宫内如果长熵增线占满 3 个某档位格，宫内其余格立即排除该档位全部 3 个数字。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 24;
      const s = 30;
      const vals = ['2', '5', '8', '1', '6'];
      for (let i = 0; i < 5; i++) out += svgCell(ox + i * s, oy, s, s, '');
      out += `<polyline points="${ox + 15},${oy + 15} ${ox + s * 4 + 15},${oy + 15}" fill="none" class="rd-entropic-line"/>`;
      for (let i = 0; i < 5; i++) {
        out += `<text x="${ox + i * s + 15}" y="${oy + 20}" text-anchor="middle" class="rd-digit">${vals[i]}</text>`;
      }
      out += `<text x="176" y="34" class="rd-note-blue">小：{1,2,3} → 2, 1</text>`;
      out += `<text x="176" y="54" class="rd-note-amber">中：{4,5,6} → 5, 6</text>`;
      out += `<text x="176" y="74" class="rd-note-accent">大：{7,8,9} → 8</text>`;
      return out + SVG_CLOSE;
    },
  },

  modular: {
    specs: ['9×9 棋盘', '填入 1~9', '碧青折线 · 三连模三各异'],
    cards: [
      {
        icon: '⫶',
        label: '连续三格余数各不同',
        html: `碧青线上任意连续 3 格必各含 ${pill('{1,4,7}', 'blue')}、${pill('{2,5,8}', 'amber')}、${pill('{3,6,9}', 'jade')} 各一。`,
      },
      {
        icon: '↻',
        label: '隔三同余周期律',
        html: `沿线第 k 格与第 k+3 格除以 3 的余数必然 ${pill('完全相同', 'accent')}。`,
      },
    ],
    caption: '任意连续 3 格除以 3 的余数恰好为 1、2、0 各一次',
    tips: [
      '和熵增线同理，确定任意两相邻格的余数集合，第三格的余数集合立刻唯一。',
      '每组模三集合只有 3 个数字，配合行列宫排除极易快速出唯一余数。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 16;
      const oy = 24;
      const s = 30;
      const vals = ['1', '5', '9', '4', '2'];
      for (let i = 0; i < 5; i++) out += svgCell(ox + i * s, oy, s, s, '');
      out += `<polyline points="${ox + 15},${oy + 15} ${ox + s * 4 + 15},${oy + 15}" fill="none" class="rd-modular-line"/>`;
      for (let i = 0; i < 5; i++) {
        out += `<text x="${ox + i * s + 15}" y="${oy + 20}" text-anchor="middle" class="rd-digit">${vals[i]}</text>`;
      }
      out += `<text x="176" y="34" class="rd-note-blue">余1：{1,4,7}</text>`;
      out += `<text x="176" y="54" class="rd-note-amber">余2：{2,5,8}</text>`;
      out += `<text x="176" y="74" class="rd-note-jade">余0：{3,6,9}</text>`;
      return out + SVG_CLOSE;
    },
  },

  xsum: {
    specs: ['9×9 棋盘', '填入 1~9', '盘外四边 · 首格定长求和'],
    cards: [
      {
        icon: '∑',
        label: '首格决定相加格数',
        html: `盘外四边标注的数字等于从该边看进去的 ${pill('前 X 格之和', 'accent')}，其中 ${pill('X 为紧靠该边的第 1 格数字', 'blue')}。`,
      },
      {
        icon: '①',
        label: '极值线索秒定首格',
        html: `线索为 ${pill('1', 'jade')} 时首格必为 1；线索为 ${pill('45', 'amber')} 时首格必为 9；线索为 3~5 时首格必为 2。`,
      },
    ],
    caption: '例如行首数字 X = 3 时，左侧线索即为前 3 格之和（3 + 7 + 2 = 12）',
    tips: [
      '线索 1→首格1、线索 3/4/5→首格2、线索 45→首格9、线索 36~44→首格8，先扫极值线索最快。',
      '记住每行满和为 45：若左侧 X 和较大，反过来从右侧剩余格推差值往往更轻松。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 48;
      const oy = 24;
      const s = 30;
      out += `<text x="24" y="${oy + 21}" text-anchor="middle" class="rd-clue-big">12</text>`;
      out += `<text x="40" y="${oy + 20}" text-anchor="middle" class="rd-note-accent">→</text>`;
      const vals = ['3', '7', '2', '5', '9'];
      for (let i = 0; i < 5; i++) {
        out += svgCell(ox + i * s, oy, s, s, vals[i], i === 0 ? 'rd-fill-accent' : i < 3 ? 'rd-fill-jade' : '');
      }
      out += `<text x="140" y="76" text-anchor="middle" class="rd-note-jade">首格 X = 3 → 前 3 格之和：3 + 7 + 2 = 12 ✓</text>`;
      return out + SVG_CLOSE;
    },
  },

  fortress: {
    specs: ['9×9 棋盘', '填入 1~9', '阴影高地 > 相邻平地'],
    cards: [
      {
        icon: '♜',
        label: '高地严格大于平地',
        html: `每个 ${pill('阴影堡垒格', 'blue')} 内的数字，必须 ${pill('严格大于', 'accent')} 所有与之上下左右相邻的白色平地格。`,
      },
      {
        icon: '↔',
        label: '同类相邻无限制',
        html: `两个相邻的阴影堡垒格之间、或两个相邻的白色平地格之间，均 ${pill('没有大小限制', 'amber')}。`,
      },
    ],
    caption: '阴影堡垒格必须大于紧邻的上下左右白色平地格（同色相邻不限制）',
    tips: [
      '被多格白色平地包围的堡垒格不可能填极小数（如 1、2），被堡垒包围的平地格不可能填 9。',
      '结合 3×3 宫内 9 的位置：若宫内平地全与堡垒相邻，则 9 必定落在堡垒格中。',
    ],
    renderDiagram: () => {
      let out = SVG_OPEN;
      const ox = 20;
      const oy = 12;
      const s = 24;
      const grid = [
        { r: 0, c: 0, v: '3', f: false },
        { r: 0, c: 1, v: '8', f: true },
        { r: 0, c: 2, v: '5', f: false },
        { r: 1, c: 0, v: '7', f: true },
        { r: 1, c: 1, v: '6', f: true },
        { r: 1, c: 2, v: '2', f: false },
        { r: 2, c: 0, v: '4', f: false },
        { r: 2, c: 1, v: '1', f: false },
        { r: 2, c: 2, v: '9', f: true },
      ];
      for (const g of grid) {
        out += svgCell(ox + g.c * s, oy + g.r * s, s, s, g.v, g.f ? 'rd-fortress-tile' : '');
      }
      out += `<rect x="${ox}" y="${oy}" width="${s * 3}" height="${s * 3}" rx="4" class="rd-frame-thick"/>`;
      out += `<text x="112" y="32" class="rd-note-blue">■ 阴影堡垒：8, 7, 6, 9</text>`;
      out += `<text x="112" y="53" class="rd-note-jade">✓ 8 &gt; 3,5；6 &gt; 2,1；7 &gt; 3,4</text>`;
      out += `<text x="112" y="74" class="rd-note-muted">相邻堡垒 8 与 6 无大小限制</text>`;
      return out + SVG_CLOSE;
    },
  },
};

function splitRuleClauses(html: string): string[] {
  const trimmed = html.trim();
  if (!trimmed.includes('；')) return [trimmed];
  return trimmed
    .split('；')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => (/[。！？]$/.test(part) ? part : `${part}。`));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatTipHtml(tip: string): string {
  const escaped = escapeHtml(tip);
  return escaped
    .replace(/「([^」]+)」/g, '<span class="rk-pill tone-blue">「$1」</span>')
    .replace(
      /(\{[0-9,，\-~]+\}|\[[^\]]+\]|(?:≥|≤|≠|=|±)\s*\d+(?:[~～\-−]\d+)?|\d+\s*[×xX]\s*\d+|\d+\s*[~～]\s*\d+|\b\d+(?:\+\d+)+\b|\b\d+(?:-\d+)+\b)/g,
      '<span class="rk-tip-num">$1</span>'
    );
}

function splitTipBullets(tips: [string, string]): string[] {
  const out: string[] = [];
  for (const tip of tips) {
    const parts = tip
      .split('；')
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    for (const part of parts) {
      out.push(/[。！？!]$/.test(part) ? part : `${part}。`);
    }
  }
  return out;
}

export function renderVariantRuleSheet(variant: VariantId): HTMLElement {
  const v = VARIANT_MAP[variant];
  const spec = RULE_SPECS[variant];
  const el = document.createElement('div');
  el.className = 'rule-sheet';
  const tipBullets = splitTipBullets(spec.tips);

  el.innerHTML = `
    <div class="rule-sheet-header">
      <div class="rule-hero-icon">${v.accentIcon}</div>
      <div class="rule-sheet-head-meta">
        <div class="rule-hero-name">${v.name} <small>${v.enName}</small></div>
        <div class="rule-spec-pills">
          ${spec.specs.map((s) => `<span class="rule-spec-pill">${s}</span>`).join('')}
        </div>
      </div>
    </div>

    <section class="rule-section">
      <div class="rule-sec-title">核心规则</div>
      <div class="rule-cards-list">
        ${spec.cards
          .map((c) => {
            const clauses = splitRuleClauses(c.html);
            const bodyHtml =
              clauses.length > 1
                ? `<ul class="rci-bullets">${clauses.map((cl) => `<li>${cl}</li>`).join('')}</ul>`
                : `<div class="rci-text">${clauses[0]}</div>`;
            return `
          <div class="rule-card-item">
            <span class="rci-icon">${c.icon}</span>
            <div class="rci-body">
              <div class="rci-label">${c.label}</div>
              ${bodyHtml}
            </div>
          </div>`;
          })
          .join('')}
      </div>
    </section>

    <section class="rule-section">
      <div class="rule-sec-title">一眼看懂图解</div>
      <div class="rule-diagram-card">
        ${spec.renderDiagram()}
        <div class="rule-diagram-caption">${spec.caption}</div>
      </div>
    </section>

    <section class="rule-section">
      <div class="rule-sec-title">推演要点</div>
      <ul class="rule-strategy-list">
        ${tipBullets
          .map(
            (tip, idx) =>
              `<li class="rule-strategy-item"><span class="rsi-idx">${idx + 1}</span><span class="rsi-text">${formatTipHtml(tip)}</span></li>`
          )
          .join('')}
      </ul>
    </section>
  `;

  return el;
}
