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
};

export function renderVariantRuleSheet(variant: VariantId): HTMLElement {
  const v = VARIANT_MAP[variant];
  const spec = RULE_SPECS[variant];
  const el = document.createElement('div');
  el.className = 'rule-sheet';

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
          .map(
            (c) => `
          <div class="rule-card-item">
            <span class="rci-icon">${c.icon}</span>
            <div class="rci-body">
              <div class="rci-label">${c.label}</div>
              <div class="rci-text">${c.html}</div>
            </div>
          </div>`
          )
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
      <div class="rule-sec-title">解题思路</div>
      <ul class="rule-strategy-list">
        <li>${spec.tips[0]}</li>
        <li>${spec.tips[1]}</li>
      </ul>
    </section>
  `;

  return el;
}
