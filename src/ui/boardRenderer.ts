import type {
  ErrorCheckMode,
  GameSession,
  HintResult,
} from '../core/types.ts';
import {
  compileContext,
  findRuleConflicts,
  getRelatedHighlights,
  getWindokuWindowIndex,
  type CompiledContext,
} from '../core/solver.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] as const;

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export interface BoardRenderParams {
  session: GameSession;
  selectedCell: number;
  selectedCells: ReadonlySet<number>;
  highlightDigit: number;
  highlightPeers: boolean;
  highlightSameDigit: boolean;
  errorCheckMode: ErrorCheckMode;
  activeHint: HintResult | null;
  paused: boolean;
  rowHasScratch?: readonly boolean[];
  colHasScratch?: readonly boolean[];
}

export interface BoardInteractionHandlers {
  onCellPointerDown: (cellIndex: number, ev: PointerEvent) => void;
  onCellPointerEnter: (cellIndex: number) => void;
  onRowRulerClick: (rowIndex: number) => void;
  onColRulerClick: (colIndex: number) => void;
  onCornerRulerClick: () => void;
}

export class BoardRenderer {
  private container: HTMLElement;
  private colRulerEl: HTMLElement;
  private rowRulerEl: HTMLElement;
  private cornerBtnEl: HTMLButtonElement;
  private boardStageEl: HTMLElement;
  private underlaySvg: SVGSVGElement;
  private gridEl: HTMLElement;
  private overlaySvg: SVGSVGElement;
  private dynamicOverlaySvg: SVGSVGElement;
  private pauseCurtain: HTMLElement;
  private cellEls: HTMLButtonElement[] = [];
  private colLabelEls: HTMLButtonElement[] = [];
  private rowLabelEls: HTMLButtonElement[] = [];

  private currentPuzzleId = '';
  private ctx: CompiledContext | null = null;
  private killerSumAnchors = new Set<number>();
  private handlers: BoardInteractionHandlers;
  private isPointerDown = false;
  private lastDragCell = -1;

  constructor(container: HTMLElement, handlers: BoardInteractionHandlers) {
    this.container = container;
    this.handlers = handlers;

    this.container.innerHTML = '';
    this.container.classList.add('board-with-rulers');

    this.cornerBtnEl = document.createElement('button');
    this.cornerBtnEl.type = 'button';
    this.cornerBtnEl.className = 'ruler-corner-btn';
    this.cornerBtnEl.setAttribute('aria-label', '清除多格选中');
    this.cornerBtnEl.textContent = '⊞';
    this.cornerBtnEl.addEventListener('click', () => this.handlers.onCornerRulerClick());

    this.colRulerEl = document.createElement('div');
    this.colRulerEl.className = 'board-ruler col-ruler';

    this.rowRulerEl = document.createElement('div');
    this.rowRulerEl.className = 'board-ruler row-ruler';

    this.boardStageEl = document.createElement('div');
    this.boardStageEl.className = 'board-stage';

    this.underlaySvg = svgEl('svg', {
      class: 'board-svg-layer board-underlay',
      'aria-hidden': 'true',
    });

    this.gridEl = document.createElement('div');
    this.gridEl.className = 'board-grid';

    this.overlaySvg = svgEl('svg', {
      class: 'board-svg-layer board-overlay',
      'aria-hidden': 'true',
    });

    this.dynamicOverlaySvg = svgEl('svg', {
      class: 'board-svg-layer board-dynamic-overlay',
      'aria-hidden': 'true',
    });

    this.pauseCurtain = document.createElement('div');
    this.pauseCurtain.className = 'board-pause-curtain';
    this.pauseCurtain.innerHTML = `
      <div class="pause-card">
        <div class="pause-mark">⏸</div>
        <div class="pause-title">已暂停计时</div>
        <div class="pause-desc">盘面已自动遮罩保护，点击下方按钮继续推演</div>
        <button type="button" class="omni-btn primary pause-resume-btn">继续游戏</button>
      </div>
    `;

    this.boardStageEl.appendChild(this.underlaySvg);
    this.boardStageEl.appendChild(this.gridEl);
    this.boardStageEl.appendChild(this.overlaySvg);
    this.boardStageEl.appendChild(this.dynamicOverlaySvg);
    this.boardStageEl.appendChild(this.pauseCurtain);

    this.container.appendChild(this.cornerBtnEl);
    this.container.appendChild(this.colRulerEl);
    this.container.appendChild(this.rowRulerEl);
    this.container.appendChild(this.boardStageEl);

    // Global pointerup resets drag selection cleanly
    window.addEventListener('pointerup', () => {
      this.isPointerDown = false;
      this.lastDragCell = -1;
    });
    window.addEventListener('pointercancel', () => {
      this.isPointerDown = false;
      this.lastDragCell = -1;
    });

    // Support touch & pointer drag seamlessly across cells via elementFromPoint
    this.gridEl.addEventListener('pointermove', (e) => {
      if (!this.isPointerDown) return;
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('.board-cell') as HTMLElement | null;
      if (!hit || hit.dataset.idx === undefined) return;
      const idx = Number(hit.dataset.idx);
      if (idx !== this.lastDragCell) {
        this.lastDragCell = idx;
        this.handlers.onCellPointerEnter(idx);
      }
    });
  }

  onResumeClick(handler: () => void): void {
    const btn = this.pauseCurtain.querySelector('.pause-resume-btn');
    if (btn) btn.addEventListener('click', handler);
  }

  /** Triggers an animated jade/gold ripple along completed row/col/box cells */
  triggerUnitCompletionRipple(cells: number[]): void {
    const unique = Array.from(new Set(cells));
    unique.forEach((cellIdx, order) => {
      const el = this.cellEls[cellIdx];
      if (!el) return;
      el.classList.remove('is-unit-complete');
      el.style.setProperty('--ripple-delay', `${order * 28}ms`);
      // Force reflow for repeatable animation
      void el.offsetWidth;
      el.classList.add('is-unit-complete');
      window.setTimeout(() => {
        el.classList.remove('is-unit-complete');
      }, 780 + order * 28);
    });
  }

  private rebuildStructure(session: GameSession): void {
    const { puzzle } = session;
    const n = puzzle.size;
    const viewSize = n * 100;

    this.currentPuzzleId = puzzle.id;
    this.ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
    this.killerSumAnchors.clear();
    if (puzzle.variant === 'killer' && puzzle.constraints.killerCages) {
      for (const cage of puzzle.constraints.killerCages) {
        if (cage.cells.length > 0) this.killerSumAnchors.add(cage.cells[0]);
      }
    }

    this.underlaySvg.setAttribute('viewBox', `0 0 ${viewSize} ${viewSize}`);
    this.overlaySvg.setAttribute('viewBox', `0 0 ${viewSize} ${viewSize}`);
    this.dynamicOverlaySvg.setAttribute('viewBox', `0 0 ${viewSize} ${viewSize}`);
    this.underlaySvg.innerHTML = '';
    this.overlaySvg.innerHTML = '';
    this.dynamicOverlaySvg.innerHTML = '';

    // Build Column Ruler (A..I or A..F)
    this.colRulerEl.innerHTML = '';
    this.colRulerEl.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    this.colLabelEls = [];
    for (let c = 0; c < n; c++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ruler-btn';
      btn.textContent = COL_LABELS[c];
      btn.setAttribute('aria-label', `选中第 ${COL_LABELS[c]} 列`);
      btn.addEventListener('click', () => this.handlers.onColRulerClick(c));
      this.colRulerEl.appendChild(btn);
      this.colLabelEls.push(btn);
    }

    // Build Row Ruler (1..9 or 1..6)
    this.rowRulerEl.innerHTML = '';
    this.rowRulerEl.style.gridTemplateRows = `repeat(${n}, 1fr)`;
    this.rowLabelEls = [];
    for (let r = 0; r < n; r++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ruler-btn';
      btn.textContent = String(r + 1);
      btn.setAttribute('aria-label', `选中第 ${r + 1} 行`);
      btn.addEventListener('click', () => this.handlers.onRowRulerClick(r));
      this.rowRulerEl.appendChild(btn);
      this.rowLabelEls.push(btn);
    }

    this.gridEl.innerHTML = '';
    this.gridEl.dataset.size = String(n);
    this.gridEl.classList.toggle('is-killer', puzzle.variant === 'killer');
    this.gridEl.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    this.gridEl.style.gridTemplateRows = `repeat(${n}, 1fr)`;

    this.cellEls = [];
    for (let i = 0; i < n * n; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'board-cell';
      btn.dataset.idx = String(i);
      const r = Math.floor(i / n);
      const c = i % n;
      btn.setAttribute('aria-label', `第${r + 1}行第${COL_LABELS[c]}列`);
      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        this.isPointerDown = true;
        this.lastDragCell = i;
        this.handlers.onCellPointerDown(i, e);
      });

      const cornerEl = document.createElement('div');
      cornerEl.className = 'cell-corner-notes';

      const centerEl = document.createElement('div');
      centerEl.className = `cell-center-notes size-${n}`;

      const valEl = document.createElement('span');
      valEl.className = 'cell-value';

      btn.appendChild(cornerEl);
      btn.appendChild(centerEl);
      btn.appendChild(valEl);

      this.gridEl.appendChild(btn);
      this.cellEls.push(btn);
    }

    this.renderStaticUnderlay(session);
    this.renderStaticOverlay(session);
  }

  private renderStaticUnderlay(session: GameSession): void {
    const { puzzle } = session;
    const n = puzzle.size;

    if (puzzle.variant === 'diagonal') {
      for (let k = 0; k < n; k++) {
        this.underlaySvg.appendChild(
          svgEl('rect', {
            x: k * 100,
            y: k * 100,
            width: 100,
            height: 100,
            class: 'svg-diag-cell',
          })
        );
        if (k !== n - 1 - k) {
          this.underlaySvg.appendChild(
            svgEl('rect', {
              x: (n - 1 - k) * 100,
              y: k * 100,
              width: 100,
              height: 100,
              class: 'svg-diag-cell',
            })
          );
        }
      }
      this.underlaySvg.appendChild(
        svgEl('line', {
          x1: 12,
          y1: 12,
          x2: n * 100 - 12,
          y2: n * 100 - 12,
          class: 'svg-diag-line',
        })
      );
      this.underlaySvg.appendChild(
        svgEl('line', {
          x1: n * 100 - 12,
          y1: 12,
          x2: 12,
          y2: n * 100 - 12,
          class: 'svg-diag-line',
        })
      );
    }

    if (puzzle.variant === 'windoku') {
      const starts = [
        [1, 1],
        [1, 5],
        [5, 1],
        [5, 5],
      ];
      for (const [r0, c0] of starts) {
        this.underlaySvg.appendChild(
          svgEl('rect', {
            x: c0 * 100 + 3,
            y: r0 * 100 + 3,
            width: 294,
            height: 294,
            rx: 10,
            class: 'svg-windoku-window',
          })
        );
      }
    }

    if (puzzle.variant === 'jigsaw' && puzzle.constraints.jigsawRegions) {
      const reg = puzzle.constraints.jigsawRegions;
      for (let i = 0; i < n * n; i++) {
        const r = Math.floor(i / n);
        const c = i % n;
        this.underlaySvg.appendChild(
          svgEl('rect', {
            x: c * 100,
            y: r * 100,
            width: 100,
            height: 100,
            class: `svg-jigsaw-tint jigsaw-c-${reg[i] % 9}`,
          })
        );
      }
    }

    if (puzzle.variant === 'oddeven' && puzzle.constraints.oddEven) {
      const oe = puzzle.constraints.oddEven;
      for (let i = 0; i < n * n; i++) {
        if (!oe[i]) continue;
        const r = Math.floor(i / n);
        const c = i % n;
        const cx = c * 100 + 50;
        const cy = r * 100 + 50;
        if (oe[i] === 1) {
          this.underlaySvg.appendChild(
            svgEl('circle', {
              cx,
              cy,
              r: 35,
              class: 'svg-oe-odd',
            })
          );
        } else {
          this.underlaySvg.appendChild(
            svgEl('rect', {
              x: c * 100 + 16,
              y: r * 100 + 16,
              width: 68,
              height: 68,
              rx: 9,
              class: 'svg-oe-even',
            })
          );
        }
      }
    }

    if (puzzle.variant === 'thermo' && puzzle.constraints.thermos) {
      for (const path of puzzle.constraints.thermos) {
        if (path.length < 2) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(
          svgEl('polyline', {
            points,
            class: 'svg-thermo-tube',
          })
        );
        const b = path[0];
        this.underlaySvg.appendChild(
          svgEl('circle', {
            cx: (b % n) * 100 + 50,
            cy: Math.floor(b / n) * 100 + 50,
            r: 35,
            class: 'svg-thermo-bulb',
          })
        );
      }
    }

    if (puzzle.variant === 'arrow' && puzzle.constraints.arrows) {
      for (const arr of puzzle.constraints.arrows) {
        if (arr.stem.length === 0) continue;
        const bcx = (arr.bulb % n) * 100 + 50;
        const bcy = Math.floor(arr.bulb / n) * 100 + 50;

        const firstStem = arr.stem[0];
        const fcx = (firstStem % n) * 100 + 50;
        const fcy = Math.floor(firstStem / n) * 100 + 50;
        const dx0 = fcx - bcx;
        const dy0 = fcy - bcy;
        const len0 = Math.hypot(dx0, dy0) || 1;
        const sx = bcx + (dx0 / len0) * 34;
        const sy = bcy + (dy0 / len0) * 34;

        const stemCoords: Array<[number, number]> = [[sx, sy]];
        for (const sc of arr.stem) {
          stemCoords.push([(sc % n) * 100 + 50, Math.floor(sc / n) * 100 + 50]);
        }

        const lastIdx = stemCoords.length - 1;
        const [px, py] = stemCoords[lastIdx - 1];
        const [tx, ty] = stemCoords[lastIdx];
        const dxt = tx - px;
        const dyt = ty - py;
        const lent = Math.hypot(dxt, dyt) || 1;
        const ux = dxt / lent;
        const uy = dyt / lent;
        const tipX = tx - ux * 16;
        const tipY = ty - uy * 16;
        stemCoords[lastIdx] = [tipX, tipY];

        this.underlaySvg.appendChild(
          svgEl('polyline', {
            points: stemCoords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
            class: 'svg-arrow-stem',
          })
        );

        const wingLen = 17;
        const wingSpread = 12;
        const w1x = tipX - ux * wingLen - uy * wingSpread;
        const w1y = tipY - uy * wingLen + ux * wingSpread;
        const w2x = tipX - ux * wingLen + uy * wingSpread;
        const w2y = tipY - uy * wingLen - ux * wingSpread;
        this.underlaySvg.appendChild(
          svgEl('polyline', {
            points: `${w1x.toFixed(1)},${w1y.toFixed(1)} ${tipX.toFixed(1)},${tipY.toFixed(1)} ${w2x.toFixed(1)},${w2y.toFixed(1)}`,
            class: 'svg-arrow-head',
          })
        );

        this.underlaySvg.appendChild(
          svgEl('circle', {
            cx: bcx,
            cy: bcy,
            r: 34,
            class: 'svg-arrow-bulb',
          })
        );
      }
    }
  }

  private renderStaticOverlay(session: GameSession): void {
    const { puzzle } = session;
    const n = puzzle.size;
    const viewSize = n * 100;

    if (puzzle.variant === 'jigsaw' && puzzle.constraints.jigsawRegions) {
      const reg = puzzle.constraints.jigsawRegions;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const cur = reg[r * n + c];
          if (c + 1 < n && reg[r * n + c + 1] !== cur) {
            this.overlaySvg.appendChild(
              svgEl('line', {
                x1: (c + 1) * 100,
                y1: r * 100,
                x2: (c + 1) * 100,
                y2: (r + 1) * 100,
                class: 'svg-thick-border',
              })
            );
          }
          if (r + 1 < n && reg[(r + 1) * n + c] !== cur) {
            this.overlaySvg.appendChild(
              svgEl('line', {
                x1: c * 100,
                y1: (r + 1) * 100,
                x2: (c + 1) * 100,
                y2: (r + 1) * 100,
                class: 'svg-thick-border',
              })
            );
          }
        }
      }
    } else {
      for (let c = puzzle.boxCols; c < n; c += puzzle.boxCols) {
        this.overlaySvg.appendChild(
          svgEl('line', {
            x1: c * 100,
            y1: 0,
            x2: c * 100,
            y2: viewSize,
            class: 'svg-thick-border',
          })
        );
      }
      for (let r = puzzle.boxRows; r < n; r += puzzle.boxRows) {
        this.overlaySvg.appendChild(
          svgEl('line', {
            x1: 0,
            y1: r * 100,
            x2: viewSize,
            y2: r * 100,
            class: 'svg-thick-border',
          })
        );
      }
    }

    if (puzzle.variant === 'killer' && puzzle.constraints.killerCages) {
      const inset = 8.5;
      for (const cage of puzzle.constraints.killerCages) {
        const set = new Set<number>(cage.cells);
        const has = (r: number, c: number): boolean =>
          r >= 0 && r < n && c >= 0 && c < n && set.has(r * n + c);

        const dParts: string[] = [];
        for (const cell of cage.cells) {
          const r = Math.floor(cell / n);
          const c = cell % n;
          const top = has(r - 1, c);
          const bottom = has(r + 1, c);
          const left = has(r, c - 1);
          const right = has(r, c + 1);
          const topLeft = has(r - 1, c - 1);
          const topRight = has(r - 1, c + 1);
          const botLeft = has(r + 1, c - 1);
          const botRight = has(r + 1, c + 1);

          if (!top) {
            const x1 = !left ? c * 100 + inset : topLeft ? c * 100 - inset : c * 100;
            const x2 = !right ? (c + 1) * 100 - inset : topRight ? (c + 1) * 100 + inset : (c + 1) * 100;
            dParts.push(`M ${x1} ${r * 100 + inset} L ${x2} ${r * 100 + inset}`);
          }
          if (!bottom) {
            const x1 = !left ? c * 100 + inset : botLeft ? c * 100 - inset : c * 100;
            const x2 = !right ? (c + 1) * 100 - inset : botRight ? (c + 1) * 100 + inset : (c + 1) * 100;
            dParts.push(`M ${x1} ${(r + 1) * 100 - inset} L ${x2} ${(r + 1) * 100 - inset}`);
          }
          if (!left) {
            const y1 = !top ? r * 100 + inset : topLeft ? r * 100 - inset : r * 100;
            const y2 = !bottom ? (r + 1) * 100 - inset : botLeft ? (r + 1) * 100 + inset : (r + 1) * 100;
            dParts.push(`M ${c * 100 + inset} ${y1} L ${c * 100 + inset} ${y2}`);
          }
          if (!right) {
            const y1 = !top ? r * 100 + inset : topRight ? r * 100 - inset : r * 100;
            const y2 = !bottom ? (r + 1) * 100 - inset : botRight ? (r + 1) * 100 + inset : (r + 1) * 100;
            dParts.push(`M ${(c + 1) * 100 - inset} ${y1} L ${(c + 1) * 100 - inset} ${y2}`);
          }
        }

        this.overlaySvg.appendChild(
          svgEl('path', {
            d: dParts.join(' '),
            class: 'svg-killer-cage',
          })
        );

        const anchor = cage.cells[0];
        const ar = Math.floor(anchor / n);
        const ac = anchor % n;
        const labelX = ac * 100 + 5;
        const labelY = ar * 100 + 4;
        const textWidth = cage.sum >= 10 ? 29 : 19;

        this.overlaySvg.appendChild(
          svgEl('rect', {
            x: labelX,
            y: labelY,
            width: textWidth,
            height: 20,
            rx: 4,
            class: 'svg-killer-label-bg',
          })
        );
        const textEl = svgEl('text', {
          x: labelX + 3,
          y: labelY + 15.5,
          class: 'svg-killer-label',
        });
        textEl.textContent = String(cage.sum);
        this.overlaySvg.appendChild(textEl);
      }
    }

    if (puzzle.variant === 'kropki' && puzzle.constraints.kropkiDots) {
      for (const dot of puzzle.constraints.kropkiDots) {
        const ra = Math.floor(dot.a / n);
        const ca = dot.a % n;
        const rb = Math.floor(dot.b / n);
        const cb = dot.b % n;
        const mx = (ca + cb) * 50 + 50;
        const my = (ra + rb) * 50 + 50;
        this.overlaySvg.appendChild(
          svgEl('circle', {
            cx: mx,
            cy: my,
            r: 11.5,
            class: dot.kind === 'white' ? 'svg-kropki-white' : 'svg-kropki-black',
          })
        );
      }
    }

    if (puzzle.variant === 'greater' && puzzle.constraints.greaterSigns) {
      for (const gs of puzzle.constraints.greaterSigns) {
        const ra = Math.floor(gs.a / n);
        const ca = gs.a % n;
        const rb = Math.floor(gs.b / n);
        const cb = gs.b % n;
        const mx = (ca + cb) * 50 + 50;
        const my = (ra + rb) * 50 + 50;
        const horizontal = ra === rb;

        this.overlaySvg.appendChild(
          svgEl('circle', {
            cx: mx,
            cy: my,
            r: 13.5,
            class: 'svg-greater-bg',
          })
        );

        let pts = '';
        if (horizontal) {
          pts =
            gs.rel === 'gt'
              ? `${mx - 5},${my - 7} ${mx + 5},${my} ${mx - 5},${my + 7}`
              : `${mx + 5},${my - 7} ${mx - 5},${my} ${mx + 5},${my + 7}`;
        } else {
          pts =
            gs.rel === 'gt'
              ? `${mx - 7},${my - 5} ${mx},${my + 5} ${mx + 7},${my - 5}`
              : `${mx - 7},${my + 5} ${mx},${my - 5} ${mx + 7},${my + 5}`;
        }

        this.overlaySvg.appendChild(
          svgEl('polyline', {
            points: pts,
            class: 'svg-greater-chevron',
          })
        );
      }
    }
  }

  /** Renders crisp vector Row & Column crosshair frames on the dynamic SVG overlay */
  private renderDynamicCrosshair(
    n: number,
    selectedCell: number,
    selectedCells: ReadonlySet<number>,
    highlightPeers: boolean,
    paused: boolean
  ): void {
    this.dynamicOverlaySvg.innerHTML = '';
    if (paused) return;

    const viewSize = n * 100;

    // Single-cell focus: crisp row + column crosshair band frames!
    if (highlightPeers && selectedCell >= 0 && selectedCells.size <= 1) {
      const r = Math.floor(selectedCell / n);
      const c = selectedCell % n;

      // Full-row frame outline
      this.dynamicOverlaySvg.appendChild(
        svgEl('rect', {
          x: 2,
          y: r * 100 + 2,
          width: viewSize - 4,
          height: 96,
          rx: 4,
          class: 'svg-crosshair-band',
        })
      );

      // Full-col frame outline
      this.dynamicOverlaySvg.appendChild(
        svgEl('rect', {
          x: c * 100 + 2,
          y: 2,
          width: 96,
          height: viewSize - 4,
          rx: 4,
          class: 'svg-crosshair-band',
        })
      );

      // Primary cell bold double-focus frame
      this.dynamicOverlaySvg.appendChild(
        svgEl('rect', {
          x: c * 100 + 3,
          y: r * 100 + 3,
          width: 94,
          height: 94,
          rx: 6,
          class: 'svg-primary-focus-frame',
        })
      );
      return;
    }

    // Multi-cell selection: draw crisp selection frame around each selected cell
    if (selectedCells.size > 1) {
      // Check if selection is an entire single row or single column for extra-clean band frame
      const rows = new Set<number>();
      const cols = new Set<number>();
      for (const idx of selectedCells) {
        rows.add(Math.floor(idx / n));
        cols.add(idx % n);
      }
      if (rows.size === 1 && selectedCells.size === n) {
        const r = Array.from(rows)[0];
        this.dynamicOverlaySvg.appendChild(
          svgEl('rect', {
            x: 2,
            y: r * 100 + 2,
            width: viewSize - 4,
            height: 96,
            rx: 5,
            class: 'svg-ruler-selection-band',
          })
        );
      } else if (cols.size === 1 && selectedCells.size === n) {
        const c = Array.from(cols)[0];
        this.dynamicOverlaySvg.appendChild(
          svgEl('rect', {
            x: c * 100 + 2,
            y: 2,
            width: 96,
            height: viewSize - 4,
            rx: 5,
            class: 'svg-ruler-selection-band',
          })
        );
      } else {
        for (const idx of selectedCells) {
          const r = Math.floor(idx / n);
          const c = idx % n;
          this.dynamicOverlaySvg.appendChild(
            svgEl('rect', {
              x: c * 100 + 4,
              y: r * 100 + 4,
              width: 92,
              height: 92,
              rx: 6,
              class: idx === selectedCell ? 'svg-primary-focus-frame' : 'svg-multi-select-frame',
            })
          );
        }
      }
    }
  }

  render(params: BoardRenderParams): void {
    const {
      session,
      selectedCell,
      selectedCells,
      highlightDigit,
      highlightPeers,
      highlightSameDigit,
      errorCheckMode,
      activeHint,
      paused,
      rowHasScratch,
      colHasScratch,
    } = params;

    if (session.puzzle.id !== this.currentPuzzleId || !this.ctx) {
      this.rebuildStructure(session);
    }
    const ctx = this.ctx!;
    const { puzzle, values, centerNotes, cornerNotes, colors } = session;
    const n = puzzle.size;

    this.pauseCurtain.classList.toggle('visible', paused);

    // Update coordinate ruler active highlights
    const activeRows = new Set<number>();
    const activeCols = new Set<number>();
    if (!paused) {
      if (selectedCells.size > 0) {
        for (const idx of selectedCells) {
          activeRows.add(Math.floor(idx / n));
          activeCols.add(idx % n);
        }
      } else if (selectedCell >= 0) {
        activeRows.add(Math.floor(selectedCell / n));
        activeCols.add(selectedCell % n);
      }
    }
    this.rowLabelEls.forEach((btn, r) => {
      btn.classList.toggle('active', activeRows.has(r));
      btn.classList.toggle('has-scratch', Boolean(rowHasScratch?.[r]));
    });
    this.colLabelEls.forEach((btn, c) => {
      btn.classList.toggle('active', activeCols.has(c));
      btn.classList.toggle('has-scratch', Boolean(colHasScratch?.[c]));
    });
    this.cornerBtnEl.classList.toggle('has-multi', selectedCells.size > 1);

    // Dynamic SVG Crosshair Frame
    this.renderDynamicCrosshair(n, selectedCell, selectedCells, highlightPeers, paused);

    const related =
      highlightPeers && selectedCell >= 0 && selectedCell < ctx.cellCount && selectedCells.size <= 1
        ? getRelatedHighlights(ctx, selectedCell)
        : { standardPeers: new Set<number>(), variantPeers: new Set<number>() };

    const selRow = selectedCell >= 0 ? Math.floor(selectedCell / n) : -1;
    const selCol = selectedCell >= 0 ? selectedCell % n : -1;

    const activeDigit =
      highlightSameDigit
        ? highlightDigit > 0
          ? highlightDigit
          : selectedCell >= 0 && values[selectedCell] > 0
            ? values[selectedCell]
            : 0
        : 0;

    const errorCells = new Set<number>();
    if (errorCheckMode === 'conflict') {
      const conflicts = findRuleConflicts(ctx, values);
      for (const c of conflicts) errorCells.add(c);
    } else if (errorCheckMode === 'solution') {
      for (let i = 0; i < ctx.cellCount; i++) {
        if (values[i] !== 0 && values[i] !== puzzle.solution[i]) {
          errorCells.add(i);
        }
      }
    }

    const hintEvSet = new Set<number>(activeHint?.evidenceCells ?? []);

    for (let i = 0; i < ctx.cellCount; i++) {
      const el = this.cellEls[i];
      const val = values[i];
      const r = Math.floor(i / n);
      const c = i % n;
      const isGiven = puzzle.givens[i] !== 0;
      const isPrimarySelected = i === selectedCell;
      const isMultiSelected = selectedCells.size > 1 && selectedCells.has(i);
      const isCrosshairAxis =
        highlightPeers && selectedCells.size <= 1 && selectedCell >= 0 && !isPrimarySelected && (r === selRow || c === selCol);
      const isStdPeer = !isPrimarySelected && !isCrosshairAxis && related.standardPeers.has(i);
      const isVarPeer = !isPrimarySelected && related.variantPeers.has(i);
      const isSameVal = activeDigit > 0 && val === activeDigit;
      const isError = errorCells.has(i);
      const isHintTarget = activeHint !== null && activeHint.cell === i;
      const isHintEv = activeHint !== null && !isHintTarget && hintEvSet.has(i);
      const colorIdx = colors[i] || 0;
      const hasKillerSum = this.killerSumAnchors.has(i);
      const hadRipple = el.classList.contains('is-unit-complete');

      el.className = 'board-cell';
      if (hadRipple) el.classList.add('is-unit-complete');
      if (hasKillerSum) el.classList.add('has-killer-sum');
      if (isGiven) el.classList.add('is-given');
      else if (val > 0) el.classList.add('is-user');
      if (isCrosshairAxis) el.classList.add('is-crosshair-axis');
      if (isStdPeer) el.classList.add('is-peer');
      if (isVarPeer) el.classList.add('is-variant-peer');
      if (puzzle.variant === 'antiknight' && isVarPeer) el.classList.add('is-knight-peer');
      if (puzzle.variant === 'windoku' && getWindokuWindowIndex(i) >= 0) el.classList.add('in-window');
      if (isSameVal) el.classList.add('is-same-digit');
      if (isHintEv) el.classList.add('is-hint-evidence');
      if (isHintTarget) el.classList.add('is-hint-target');
      if (isMultiSelected) el.classList.add('is-multi-selected');
      if (isPrimarySelected) el.classList.add('is-selected');
      if (isError) el.classList.add('is-error');
      if (colorIdx >= 1 && colorIdx <= 6) el.classList.add(`tint-${colorIdx}`);

      const cornerEl = el.children[0] as HTMLElement;
      const centerEl = el.children[1] as HTMLElement;
      const valEl = el.children[2] as HTMLElement;

      if (val > 0) {
        valEl.textContent = String(val);
        cornerEl.innerHTML = '';
        centerEl.innerHTML = '';
      } else {
        valEl.textContent = '';

        const cMask = centerNotes[i];
        if (cMask !== 0) {
          let html = '';
          for (let d = 1; d <= n; d++) {
            const has = (cMask & (1 << d)) !== 0;
            const hit = has && activeDigit === d;
            html += `<span class="cn${hit ? ' hit' : ''}">${has ? d : ''}</span>`;
          }
          centerEl.innerHTML = html;
        } else if (centerEl.innerHTML !== '') {
          centerEl.innerHTML = '';
        }

        const sMask = cornerNotes[i];
        if (sMask !== 0) {
          const digits: number[] = [];
          for (let d = 1; d <= n; d++) {
            if (sMask & (1 << d)) digits.push(d);
          }
          cornerEl.innerHTML = digits
            .map((d) => `<span class="sn${activeDigit === d ? ' hit' : ''}">${d}</span>`)
            .join('');
        } else if (cornerEl.innerHTML !== '') {
          cornerEl.innerHTML = '';
        }
      }
    }
  }
}
