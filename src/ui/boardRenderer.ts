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
  highlightDigit: number;
  highlightPeers: boolean;
  highlightSameDigit: boolean;
  errorCheckMode: ErrorCheckMode;
  activeHint: HintResult | null;
  paused: boolean;
}

export class BoardRenderer {
  private container: HTMLElement;
  private underlaySvg: SVGSVGElement;
  private gridEl: HTMLElement;
  private overlaySvg: SVGSVGElement;
  private pauseCurtain: HTMLElement;
  private cellEls: HTMLButtonElement[] = [];

  private currentPuzzleId = '';
  private ctx: CompiledContext | null = null;
  private onCellSelect: (cellIndex: number) => void;

  constructor(container: HTMLElement, onCellSelect: (cellIndex: number) => void) {
    this.container = container;
    this.onCellSelect = onCellSelect;

    this.container.innerHTML = '';
    this.container.classList.add('board-stage');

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

    this.container.appendChild(this.underlaySvg);
    this.container.appendChild(this.gridEl);
    this.container.appendChild(this.overlaySvg);
    this.container.appendChild(this.pauseCurtain);
  }

  onResumeClick(handler: () => void): void {
    const btn = this.pauseCurtain.querySelector('.pause-resume-btn');
    if (btn) btn.addEventListener('click', handler);
  }

  private rebuildStructure(session: GameSession): void {
    const { puzzle } = session;
    const n = puzzle.size;
    const viewSize = n * 100;

    this.currentPuzzleId = puzzle.id;
    this.ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);

    this.underlaySvg.setAttribute('viewBox', `0 0 ${viewSize} ${viewSize}`);
    this.overlaySvg.setAttribute('viewBox', `0 0 ${viewSize} ${viewSize}`);
    this.underlaySvg.innerHTML = '';
    this.overlaySvg.innerHTML = '';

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
      btn.setAttribute('aria-label', `第${Math.floor(i / n) + 1}行第${(i % n) + 1}列`);
      btn.addEventListener('click', () => this.onCellSelect(i));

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

    // 1. Diagonal shading + subtle diagonal guide lines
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

    // 2. Windoku 4 windows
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

    // 3. Jigsaw soft regional tints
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

    // 4. Odd-Even geometric watermarks (circle = odd, square = even)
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

    // 5. Thermometers (bulb + smooth rounded tube)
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

    // 6. Arrows (hollow bulb ring + stem polyline + crisp arrowhead)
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
        // Start stem line from perimeter of bulb circle (radius 34)
        const sx = bcx + (dx0 / len0) * 34;
        const sy = bcy + (dy0 / len0) * 34;

        const stemCoords: Array<[number, number]> = [[sx, sy]];
        for (const sc of arr.stem) {
          stemCoords.push([(sc % n) * 100 + 50, Math.floor(sc / n) * 100 + 50]);
        }

        // Slightly shorten tip so arrowhead fits cleanly inside last cell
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

        // Arrowhead wings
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

        // Hollow bulb circle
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

    // 1. Thick box borders or Jigsaw irregular borders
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

    // 2. Killer dashed cages + top-left sum badges
    if (puzzle.variant === 'killer' && puzzle.constraints.killerCages) {
      const inset = 9;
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

        // Sum label at top-leftmost cell (cells are already sorted ascending)
        const anchor = cage.cells[0];
        const ar = Math.floor(anchor / n);
        const ac = anchor % n;
        const labelX = ac * 100 + 6;
        const labelY = ar * 100 + 5;
        const textWidth = cage.sum >= 10 ? 28 : 19;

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

    // 3. Kropki White & Black Dots
    if (puzzle.variant === 'kropki' && puzzle.constraints.kropkiDots) {
      for (const dot of puzzle.constraints.kropkiDots) {
        const ra = Math.floor(dot.a / n);
        const ca = dot.a % n;
        const rb = Math.floor(dot.b / n);
        const cb = dot.b % n;
        const mx = ((ca + cb) * 50) + 50;
        const my = ((ra + rb) * 50) + 50;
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

    // 4. Greater / Less inequality chevrons
    if (puzzle.variant === 'greater' && puzzle.constraints.greaterSigns) {
      for (const gs of puzzle.constraints.greaterSigns) {
        const ra = Math.floor(gs.a / n);
        const ca = gs.a % n;
        const rb = Math.floor(gs.b / n);
        const cb = gs.b % n;
        const mx = ((ca + cb) * 50) + 50;
        const my = ((ra + rb) * 50) + 50;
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
          // a is left, b is right
          if (gs.rel === 'gt') {
            // '>'
            pts = `${mx - 5},${my - 7} ${mx + 5},${my} ${mx - 5},${my + 7}`;
          } else {
            // '<'
            pts = `${mx + 5},${my - 7} ${mx - 5},${my} ${mx + 5},${my + 7}`;
          }
        } else {
          // a is top, b is bottom
          if (gs.rel === 'gt') {
            // 'v' (top > bottom)
            pts = `${mx - 7},${my - 5} ${mx},${my + 5} ${mx + 7},${my - 5}`;
          } else {
            // '^' (top < bottom)
            pts = `${mx - 7},${my + 5} ${mx},${my - 5} ${mx + 7},${my + 5}`;
          }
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

  render(params: BoardRenderParams): void {
    const {
      session,
      selectedCell,
      highlightDigit,
      highlightPeers,
      highlightSameDigit,
      errorCheckMode,
      activeHint,
      paused,
    } = params;

    if (session.puzzle.id !== this.currentPuzzleId || !this.ctx) {
      this.rebuildStructure(session);
    }
    const ctx = this.ctx!;
    const { puzzle, values, centerNotes, cornerNotes, colors } = session;
    const n = puzzle.size;

    this.pauseCurtain.classList.toggle('visible', paused);

    const related =
      highlightPeers && selectedCell >= 0 && selectedCell < ctx.cellCount
        ? getRelatedHighlights(ctx, selectedCell)
        : { standardPeers: new Set<number>(), variantPeers: new Set<number>() };

    const activeDigit =
      highlightSameDigit
        ? highlightDigit > 0
          ? highlightDigit
          : selectedCell >= 0 && values[selectedCell] > 0
            ? values[selectedCell]
            : 0
        : 0;

    // Determine error cells based on errorCheckMode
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
      const isGiven = puzzle.givens[i] !== 0;
      const isSelected = i === selectedCell;
      const isStdPeer = !isSelected && related.standardPeers.has(i);
      const isVarPeer = !isSelected && related.variantPeers.has(i);
      const isSameVal = activeDigit > 0 && val === activeDigit;
      const isError = errorCells.has(i);
      const isHintTarget = activeHint !== null && activeHint.cell === i;
      const isHintEv = activeHint !== null && !isHintTarget && hintEvSet.has(i);
      const colorIdx = colors[i] || 0;

      // Update classes cleanly
      el.className = 'board-cell';
      if (isGiven) el.classList.add('is-given');
      else if (val > 0) el.classList.add('is-user');
      if (isSelected) el.classList.add('is-selected');
      if (isStdPeer) el.classList.add('is-peer');
      if (isVarPeer) el.classList.add('is-variant-peer');
      if (puzzle.variant === 'antiknight' && isVarPeer) el.classList.add('is-knight-peer');
      if (puzzle.variant === 'windoku' && getWindokuWindowIndex(i) >= 0) el.classList.add('in-window');
      if (isSameVal) el.classList.add('is-same-digit');
      if (isError) el.classList.add('is-error');
      if (isHintTarget) el.classList.add('is-hint-target');
      if (isHintEv) el.classList.add('is-hint-evidence');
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

        // Center notes (3x3 or 2x3 grid)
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

        // Corner Snyder notes (up to 4 corners cleanly laid out)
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
