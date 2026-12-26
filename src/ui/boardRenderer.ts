import type {
  DrawInkColor,
  DrawToolId,
  ErrorCheckMode,
  GameSession,
  GridSize,
  HintResult,
  MarginSide,
  QuickMarkSymbol,
} from '../core/types.ts';
import {
  compileContext,
  computeFogRevealed,
  evaluateAllLittleKillerClues,
  evaluateAllSandwichClues,
  evaluateAllSkyscraperClues,
  evaluateAllXSumClues,
  findRuleConflicts,
  getDisjointGroupIndex,
  getRelatedHighlights,
  getWindokuWindowIndex,
  type CompiledContext,
} from '../core/solver.ts';
import { formatSymbol, getColLabel, getPuzzleMaxDigit } from '../core/variants.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

const DISJOINT_DOT_COLORS = [
  '#d64545',
  '#2563eb',
  '#1e9e63',
  '#d98218',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#65a30d',
  '#78553a',
] as const;

const INK_HEX: Record<DrawInkColor, string> = {
  red: '#D64545',
  blue: '#2563EB',
  green: '#1E9E63',
  amber: '#D98218',
};

/** Builds clean diagonal (2-color) or conic (3+ color) split gradient for SudokuPad multi-color cells */
function resolveCellColorVisual(mask: number): { singleId: number; bgImage: string } {
  const m = mask & 0x1ff;
  if (m === 0) return { singleId: 0, bgImage: '' };
  const ids: number[] = [];
  for (let c = 1; c <= 9; c++) {
    if (m & (1 << (c - 1))) ids.push(c);
  }
  if (ids.length === 1) return { singleId: ids[0], bgImage: '' };
  if (ids.length === 2) {
    return {
      singleId: 0,
      bgImage: `linear-gradient(135deg, var(--tint-${ids[0]}) 0% 50%, var(--tint-${ids[1]}) 50% 100%)`,
    };
  }
  const step = 360 / ids.length;
  const stops = ids
    .map((id, idx) => {
      const a0 = (idx * step).toFixed(2);
      const a1 = ((idx + 1) * step).toFixed(2);
      return `var(--tint-${id}) ${a0}deg ${a1}deg`;
    })
    .join(', ');
  return {
    singleId: 0,
    bgImage: `conic-gradient(from -45deg, ${stops})`,
  };
}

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

/**
 * Pure, safe arithmetic evaluator for simple +/- margin expressions (e.g. "45-17-14", "13+11").
 * Returns null if the input is just a plain number or not a pure +/- expression.
 */
export function evaluateMarginMath(raw: string): number | null {
  const cleaned = raw.replace(/\s+/g, '');
  if (!cleaned || !/[+-]/.test(cleaned)) return null;
  if (!/^[+-]?\d+(?:[+-]\d+)+$/.test(cleaned)) return null;
  const tokens = cleaned.match(/[+-]?\d+/g);
  if (!tokens || tokens.length < 2) return null;
  let total = 0;
  for (const tok of tokens) {
    total += Number(tok);
  }
  return Number.isFinite(total) ? total : null;
}

/** Greedy graph coloring for Killer cages so adjacent cages use distinct pastel tints */
function assignKillerCageColors(
  cages: NonNullable<GameSession['puzzle']['constraints']['killerCages']>,
  n: number
): number[] {
  const cageOf = new Int16Array(n * n).fill(-1);
  cages.forEach((c, idx) => {
    for (const cell of c.cells) cageOf[cell] = idx;
  });

  const adj: Array<Set<number>> = cages.map(() => new Set<number>());
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const a = cageOf[r * n + c];
      if (a < 0) continue;
      if (c + 1 < n) {
        const b = cageOf[r * n + c + 1];
        if (b >= 0 && b !== a) {
          adj[a].add(b);
          adj[b].add(a);
        }
      }
      if (r + 1 < n) {
        const b = cageOf[(r + 1) * n + c];
        if (b >= 0 && b !== a) {
          adj[a].add(b);
          adj[b].add(a);
        }
      }
    }
  }

  const colors = new Array<number>(cages.length).fill(0);
  for (let i = 0; i < cages.length; i++) {
    const used = new Set<number>();
    for (const nb of adj[i]) {
      if (nb < i) used.add(colors[nb]);
    }
    let pick = 0;
    while (used.has(pick) && pick < 5) pick++;
    colors[i] = pick % 5;
  }
  return colors;
}

export interface ActiveMarginNote {
  side: MarginSide;
  index: number;
}

export interface BoardRenderParams {
  session: GameSession;
  focusedCell: number;
  pinnedCells: ReadonlySet<number>;
  batchTargetActive: boolean;
  activeMarginNote: ActiveMarginNote | null;
  activeEdgeScratchKey?: string | null;
  activeJointKey?: string | null;
  focusedSubgridIndex?: number;
  showRulers: boolean;
  showMarginNotes: boolean;
  highlightedDigits: ReadonlySet<number>;
  highlightPeers: boolean;
  highlightSameDigit: boolean;
  errorCheckMode: ErrorCheckMode;
  activeHint: HintResult | null;
  activeDrawTool: DrawToolId | null;
  activeDrawColor: DrawInkColor;
  panModeActive?: boolean;
  paused: boolean;
}

export interface BoardInteractionHandlers {
  onCellPointerDown: (cellIndex: number, ev: PointerEvent) => void;
  onCellPointerEnter: (cellIndex: number) => void;
  onRowRulerClick: (rowIndex: number) => void;
  onColRulerClick: (colIndex: number) => void;
  onCornerRulerClick: () => void;
  onMarginNoteClick: (side: MarginSide, index: number) => void;
  onMarginNoteClearSingle: (side: MarginSide, index: number) => void;
  onEdgeScratchClick?: (key: string) => void;
  onEdgeScratchClearSingle?: (key: string) => void;
  onJointNoteSelect?: (key: string) => void;
  onJointNoteCommit?: (key: string, text: string) => void;
  onJointNoteCancel?: () => void;
  onChainLinkCreate: (from: number, to: number) => void;
  onEdgeWallAction: (a: number, b: number, isStart: boolean) => void;
}

export class BoardRenderer {
  private container: HTMLElement;
  private cornerBtnEl: HTMLButtonElement;
  private colRulerEl: HTMLElement;
  private rowRulerEl: HTMLElement;
  private topNotesRailEl: HTMLElement;
  private bottomNotesRailEl: HTMLElement;
  private leftNotesRailEl: HTMLElement;
  private rightNotesRailEl: HTMLElement;
  private centerSlotEl: HTMLElement;
  private skyTopEl: HTMLElement;
  private skyBottomEl: HTMLElement;
  private skyLeftEl: HTMLElement;
  private skyRightEl: HTMLElement;
  private boardStageEl: HTMLElement;

  private underlaySvg: SVGSVGElement;
  private marksSvg: SVGSVGElement;
  private gridEl: HTMLElement;
  private overlaySvg: SVGSVGElement;
  private fogSvg: SVGSVGElement;
  private annotationsSvg: SVGSVGElement;
  private dynamicOverlaySvg: SVGSVGElement;
  private jointNotesLayerEl: HTMLElement;
  private jointPillsHostEl: HTMLElement;
  private jointReticleEl: HTMLElement;
  private jointPopoverEl: HTMLElement;
  private jointInputEl: HTMLInputElement;
  private jointDelBtnEl: HTMLButtonElement;
  private pauseCurtain: HTMLElement;
  private editingJointKey: string | null = null;

  private cellEls: Array<HTMLElement | null> = [];
  private colLabelEls: HTMLButtonElement[] = [];
  private rowLabelEls: HTMLButtonElement[] = [];
  private topNoteEls: HTMLElement[] = [];
  private bottomNoteEls: HTMLElement[] = [];
  private leftNoteEls: HTMLElement[] = [];
  private rightNoteEls: HTMLElement[] = [];
  private edgeScratchEls = new Map<string, HTMLElement>();
  private skyTopEls: HTMLElement[] = [];
  private skyBottomEls: HTMLElement[] = [];
  private skyLeftEls: HTMLElement[] = [];
  private skyRightEls: HTMLElement[] = [];
  private littleKillerEls: HTMLElement[] = [];
  private fogClueEls: Array<{ el: SVGElement; a: number; b: number }> = [];
  private prevFogRevealed: Uint8Array | null = null;

  private currentPuzzleId = '';
  private currentSize: GridSize = 9;
  private ctx: CompiledContext | null = null;
  private killerSumAnchors = new Set<number>();
  private handlers: BoardInteractionHandlers;

  private activeDrawTool: DrawToolId | null = null;
  private activeDrawColor: DrawInkColor = 'blue';
  private panModeActive = false;
  private isPointerDown = false;
  private activeTouchIds = new Set<number>();
  private lastDragCell = -1;
  private dragLinkFrom = -1;
  private dragLinkHover = -1;
  private pendingLinkStart = -1;
  private lastEdgeKey = '';

  constructor(container: HTMLElement, handlers: BoardInteractionHandlers) {
    this.container = container;
    this.handlers = handlers;

    this.container.innerHTML = '';
    this.container.classList.add('board-with-rulers');

    // Optional Coordinate Rulers (hidden when .hide-rulers is set)
    this.cornerBtnEl = document.createElement('button');
    this.cornerBtnEl.type = 'button';
    this.cornerBtnEl.className = 'ruler-corner-btn';
    this.cornerBtnEl.setAttribute('aria-label', '清除选框');
    this.cornerBtnEl.textContent = '⊞';
    this.cornerBtnEl.addEventListener('click', () => this.handlers.onCornerRulerClick());

    this.colRulerEl = document.createElement('div');
    this.colRulerEl.className = 'board-ruler col-ruler';

    this.rowRulerEl = document.createElement('div');
    this.rowRulerEl.className = 'board-ruler row-ruler';

    // Symmetrical 4-Side Editable Margin Note Rails (NO corner headers, NO corner 清边!)
    this.topNotesRailEl = document.createElement('div');
    this.topNotesRailEl.className = 'margin-notes-rail top-notes-rail';

    this.bottomNotesRailEl = document.createElement('div');
    this.bottomNotesRailEl.className = 'margin-notes-rail bottom-notes-rail';

    this.leftNotesRailEl = document.createElement('div');
    this.leftNotesRailEl.className = 'margin-notes-rail left-notes-rail';

    this.rightNotesRailEl = document.createElement('div');
    this.rightNotesRailEl.className = 'margin-notes-rail right-notes-rail';

    // Center slot houses optional Skyscraper 4-edge strips + Main Board
    this.centerSlotEl = document.createElement('div');
    this.centerSlotEl.className = 'board-center-slot';

    this.skyTopEl = document.createElement('div');
    this.skyTopEl.className = 'sky-strip sky-top';
    this.skyBottomEl = document.createElement('div');
    this.skyBottomEl.className = 'sky-strip sky-bottom';
    this.skyLeftEl = document.createElement('div');
    this.skyLeftEl.className = 'sky-strip sky-left';
    this.skyRightEl = document.createElement('div');
    this.skyRightEl.className = 'sky-strip sky-right';

    this.boardStageEl = document.createElement('div');
    this.boardStageEl.className = 'board-stage';

    // Layers inside Main Board
    this.underlaySvg = svgEl('svg', {
      class: 'board-svg-layer board-underlay',
      'aria-hidden': 'true',
    });
    this.marksSvg = svgEl('svg', {
      class: 'board-svg-layer board-marks-layer',
      'aria-hidden': 'true',
    });
    this.gridEl = document.createElement('div');
    this.gridEl.className = 'board-grid';
    this.overlaySvg = svgEl('svg', {
      class: 'board-svg-layer board-overlay',
      'aria-hidden': 'true',
    });
    this.fogSvg = svgEl('svg', {
      class: 'board-svg-layer board-fog-layer',
      'aria-hidden': 'true',
    });
    this.annotationsSvg = svgEl('svg', {
      class: 'board-svg-layer board-annotations-layer',
      'aria-hidden': 'true',
    });
    this.dynamicOverlaySvg = svgEl('svg', {
      class: 'board-svg-layer board-dynamic-overlay',
      'aria-hidden': 'true',
    });

    // Edge Midpoint & Corner Intersection Tiny Note Pins Layer (zoom-locked % coords inside boardStage)
    this.jointNotesLayerEl = document.createElement('div');
    this.jointNotesLayerEl.className = 'board-joint-notes-layer';

    this.jointPillsHostEl = document.createElement('div');
    this.jointPillsHostEl.className = 'joint-pills-host';

    this.jointReticleEl = document.createElement('div');
    this.jointReticleEl.className = 'joint-hover-reticle';

    this.jointPopoverEl = document.createElement('div');
    this.jointPopoverEl.className = 'joint-editor-popover';
    this.jointPopoverEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.jointPopoverEl.addEventListener('click', (e) => e.stopPropagation());

    this.jointInputEl = document.createElement('input');
    this.jointInputEl.type = 'text';
    this.jointInputEl.maxLength = 6;
    this.jointInputEl.placeholder = '小标';
    this.jointInputEl.className = 'joint-editor-input';
    this.jointInputEl.setAttribute('aria-label', '边角小标输入');
    this.jointInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.commitActiveJointEditor();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.editingJointKey = null;
        this.jointPopoverEl.classList.remove('open');
        this.handlers.onJointNoteCancel?.();
      }
    });

    this.jointDelBtnEl = document.createElement('button');
    this.jointDelBtnEl.type = 'button';
    this.jointDelBtnEl.className = 'joint-editor-del';
    this.jointDelBtnEl.setAttribute('aria-label', '删除此边角标');
    this.jointDelBtnEl.textContent = '×';
    this.jointDelBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.editingJointKey) return;
      const k = this.editingJointKey;
      this.editingJointKey = null;
      this.jointPopoverEl.classList.remove('open');
      this.handlers.onJointNoteCommit?.(k, '');
    });

    this.jointPopoverEl.appendChild(this.jointInputEl);
    this.jointPopoverEl.appendChild(this.jointDelBtnEl);

    this.jointNotesLayerEl.appendChild(this.jointPillsHostEl);
    this.jointNotesLayerEl.appendChild(this.jointReticleEl);
    this.jointNotesLayerEl.appendChild(this.jointPopoverEl);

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
    this.boardStageEl.appendChild(this.marksSvg);
    this.boardStageEl.appendChild(this.gridEl);
    this.boardStageEl.appendChild(this.overlaySvg);
    this.boardStageEl.appendChild(this.fogSvg);
    this.boardStageEl.appendChild(this.annotationsSvg);
    this.boardStageEl.appendChild(this.dynamicOverlaySvg);
    this.boardStageEl.appendChild(this.jointNotesLayerEl);
    this.boardStageEl.appendChild(this.pauseCurtain);

    this.centerSlotEl.appendChild(this.skyTopEl);
    this.centerSlotEl.appendChild(this.skyLeftEl);
    this.centerSlotEl.appendChild(this.boardStageEl);
    this.centerSlotEl.appendChild(this.skyRightEl);
    this.centerSlotEl.appendChild(this.skyBottomEl);

    // Explicit CSS grid-area elements inside .board-with-rulers (4x4 track architecture)
    this.container.appendChild(this.cornerBtnEl);
    this.container.appendChild(this.colRulerEl);
    this.container.appendChild(this.rowRulerEl);
    this.container.appendChild(this.topNotesRailEl);
    this.container.appendChild(this.leftNotesRailEl);
    this.container.appendChild(this.centerSlotEl);
    this.container.appendChild(this.rightNotesRailEl);
    this.container.appendChild(this.bottomNotesRailEl);

    this.bindBoardPointers();
  }

  private detectNearestEdge(clientX: number, clientY: number): { a: number; b: number } | null {
    const rect = this.boardStageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const n = this.currentSize;
    const gx = ((clientX - rect.left) / rect.width) * n;
    const gy = ((clientY - rect.top) / rect.height) * n;
    if (gx < 0 || gx > n || gy < 0 || gy > n) return null;

    const nearColLine = Math.round(gx);
    const nearRowLine = Math.round(gy);
    const dx = Math.abs(gx - nearColLine);
    const dy = Math.abs(gy - nearRowLine);

    const threshold = 0.34;
    const isActive = (idx: number): boolean => !this.ctx || this.ctx.activeMask[idx] === 1;
    if (dx <= dy && dx <= threshold && nearColLine >= 1 && nearColLine <= n - 1) {
      const r = Math.min(n - 1, Math.max(0, Math.floor(gy)));
      const a = r * n + (nearColLine - 1);
      const b = r * n + nearColLine;
      return isActive(a) && isActive(b) ? { a, b } : null;
    }
    if (dy < dx && dy <= threshold && nearRowLine >= 1 && nearRowLine <= n - 1) {
      const c = Math.min(n - 1, Math.max(0, Math.floor(gx)));
      const a = (nearRowLine - 1) * n + c;
      const b = nearRowLine * n + c;
      return isActive(a) && isActive(b) ? { a, b } : null;
    }
    return null;
  }

  /** Public helper so on-screen numpad / outside clicks can interact with open joint popover cleanly */
  commitActiveJointEditor(): void {
    if (!this.editingJointKey) return;
    const key = this.editingJointKey;
    const val = this.jointInputEl.value.trim();
    this.editingJointKey = null;
    this.jointPopoverEl.classList.remove('open');
    this.handlers.onJointNoteCommit?.(key, val);
  }

  appendToJointEditor(ch: string): void {
    if (!this.editingJointKey) return;
    if (this.jointInputEl.value.length >= 6) return;
    this.jointInputEl.value += ch;
    this.jointInputEl.focus();
  }

  backspaceJointEditor(): void {
    if (!this.editingJointKey) return;
    if (this.jointInputEl.value.length === 0) return;
    this.jointInputEl.value = this.jointInputEl.value.slice(0, -1);
    this.jointInputEl.focus();
  }

  /**
   * Snaps pointer coordinates to the nearest valid half-grid edge midpoint or corner intersection:
   * - (even, even) = 4-cell corner / outer corner
   * - (even, odd)  = horizontal edge midpoint
   * - (odd, even)  = vertical edge midpoint
   * Excludes cell centers (odd, odd) and requires touching >= 1 active cell on sparse grids.
   */
  private detectNearestJoint(clientX: number, clientY: number): { gy: number; gx: number; key: string } | null {
    const rect = this.boardStageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const n = this.currentSize;
    const maxH = n * 2;
    const hx = ((clientX - rect.left) / rect.width) * maxH;
    const hy = ((clientY - rect.top) / rect.height) * maxH;
    if (hx < -0.65 || hx > maxH + 0.65 || hy < -0.65 || hy > maxH + 0.65) return null;

    let gx = Math.min(maxH, Math.max(0, Math.round(hx)));
    let gy = Math.min(maxH, Math.max(0, Math.round(hy)));

    // If snapped to a cell center (odd, odd), redirect to nearest surrounding edge midpoint
    if (gx % 2 === 1 && gy % 2 === 1) {
      const cands: Array<[number, number]> = [
        [gy, gx - 1],
        [gy, gx + 1],
        [gy - 1, gx],
        [gy + 1, gx],
      ];
      let bestDist = Infinity;
      for (const [cy, cx] of cands) {
        if (cy < 0 || cy > maxH || cx < 0 || cx > maxH) continue;
        const d = Math.hypot(hx - cx, hy - cy);
        if (d < bestDist) {
          bestDist = d;
          gy = cy;
          gx = cx;
        }
      }
    }

    if (Math.hypot(hx - gx, hy - gy) > 0.78) return null;

    // Sparse/composite grid guard: joint must touch at least one active Sudoku cell
    if (this.ctx) {
      const rMin = Math.max(0, Math.floor((gy - 1) / 2));
      const rMax = Math.min(n - 1, Math.floor(gy / 2));
      const cMin = Math.max(0, Math.floor((gx - 1) / 2));
      const cMax = Math.min(n - 1, Math.floor(gx / 2));
      let touchesActive = false;
      for (let r = rMin; r <= rMax && !touchesActive; r++) {
        for (let c = cMin; c <= cMax; c++) {
          if (this.ctx.activeMask[r * n + c] === 1) {
            touchesActive = true;
            break;
          }
        }
      }
      if (!touchesActive) return null;
    }

    return { gy, gx, key: `${gy},${gx}` };
  }

  private bindBoardPointers(): void {
    this.boardStageEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        this.activeTouchIds.add(e.pointerId);
        if (this.activeTouchIds.size >= 2) {
          // 2-finger pinch-zoom/pan cancels 1-finger cell drag cleanly
          this.isPointerDown = false;
          this.lastDragCell = -1;
          this.dragLinkFrom = -1;
          this.dragLinkHover = -1;
          this.clearDragLinkPreview();
          return;
        }
      }
      if (this.panModeActive) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      if (this.activeDrawTool === 'joint-note') {
        if ((e.target as HTMLElement).closest('.joint-editor-popover')) return;
        e.preventDefault();
        e.stopPropagation();
        if (this.editingJointKey) {
          this.commitActiveJointEditor();
        }
        const joint = this.detectNearestJoint(e.clientX, e.clientY);
        if (joint) {
          this.jointReticleEl.classList.remove('visible');
          this.handlers.onJointNoteSelect?.(joint.key);
        }
        return;
      }

      if (this.activeDrawTool === 'edge-wall') {
        e.preventDefault();
        e.stopPropagation();
        this.isPointerDown = true;
        this.lastEdgeKey = '';
        const edge = this.detectNearestEdge(e.clientX, e.clientY);
        if (edge) {
          this.lastEdgeKey = `${edge.a}-${edge.b}`;
          this.handlers.onEdgeWallAction(edge.a, edge.b, true);
        }
      }
    });

    this.boardStageEl.addEventListener('pointerleave', () => {
      this.jointReticleEl.classList.remove('visible');
    });

    this.boardStageEl.addEventListener('pointermove', (e) => {
      if (this.activeDrawTool === 'joint-note' && !this.panModeActive) {
        if (this.editingJointKey) {
          this.jointReticleEl.classList.remove('visible');
          return;
        }
        const joint = this.detectNearestJoint(e.clientX, e.clientY);
        if (joint) {
          const maxH = this.currentSize * 2;
          this.jointReticleEl.style.left = `${(joint.gx / maxH) * 100}%`;
          this.jointReticleEl.style.top = `${(joint.gy / maxH) * 100}%`;
          this.jointReticleEl.style.setProperty('--reticle-color', INK_HEX[this.activeDrawColor]);
          this.jointReticleEl.classList.add('visible');
        } else {
          this.jointReticleEl.classList.remove('visible');
        }
      }
    });

    // Track active drag on window so fast mouse & mobile 1-finger touch drags across sibling cells never drop!
    window.addEventListener('pointermove', (e) => {
      if (!this.isPointerDown || this.activeTouchIds.size >= 2) return;
      if (this.activeDrawTool === 'joint-note') return;

      if (this.activeDrawTool === 'edge-wall') {
        const edge = this.detectNearestEdge(e.clientX, e.clientY);
        if (edge) {
          const key = `${edge.a}-${edge.b}`;
          if (key !== this.lastEdgeKey) {
            this.lastEdgeKey = key;
            this.handlers.onEdgeWallAction(edge.a, edge.b, false);
          }
        }
        return;
      }

      const hit = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('.board-cell') as HTMLElement | null;
      if (!hit || hit.dataset.idx === undefined || hit.classList.contains('is-void-cell')) return;
      const idx = Number(hit.dataset.idx);

      if (this.activeDrawTool && this.dragLinkFrom >= 0) {
        if (idx !== this.dragLinkHover) {
          this.dragLinkHover = idx;
          this.renderDragLinkPreview();
        }
        return;
      }

      if (idx !== this.lastDragCell) {
        this.lastDragCell = idx;
        this.handlers.onCellPointerEnter(idx);
      }
    });

    const endDrag = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') {
        this.activeTouchIds.delete(e.pointerId);
      }
      if (
        this.activeDrawTool &&
        this.activeDrawTool !== 'edge-wall' &&
        this.activeDrawTool !== 'joint-note' &&
        this.dragLinkFrom >= 0
      ) {
        const from = this.dragLinkFrom;
        const to = this.dragLinkHover;
        this.dragLinkFrom = -1;
        this.dragLinkHover = -1;
        this.clearDragLinkPreview();
        if (to >= 0 && to !== from) {
          this.pendingLinkStart = -1;
          this.handlers.onChainLinkCreate(from, to);
        } else {
          if (this.pendingLinkStart >= 0 && this.pendingLinkStart !== from) {
            const start = this.pendingLinkStart;
            this.pendingLinkStart = -1;
            this.handlers.onChainLinkCreate(start, from);
          } else {
            this.pendingLinkStart = this.pendingLinkStart === from ? -1 : from;
            this.renderDragLinkPreview();
          }
        }
      }
      this.isPointerDown = false;
      this.lastDragCell = -1;
      this.lastEdgeKey = '';
    };

    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  }

  private clearDragLinkPreview(): void {
    const existing = this.annotationsSvg.querySelector('.svg-link-preview-group');
    if (existing) existing.remove();
  }

  private renderDragLinkPreview(): void {
    this.clearDragLinkPreview();
    const n = this.currentSize;
    const g = svgEl('g', { class: 'svg-link-preview-group' });
    const color = INK_HEX[this.activeDrawColor];

    if (
      this.dragLinkFrom >= 0 &&
      this.dragLinkHover >= 0 &&
      this.dragLinkFrom !== this.dragLinkHover &&
      this.activeDrawTool &&
      this.activeDrawTool !== 'edge-wall' &&
      this.activeDrawTool !== 'joint-note'
    ) {
      this.appendLinkGeometry(g, this.activeDrawTool, this.dragLinkFrom, this.dragLinkHover, color, n, true);
    } else if (this.pendingLinkStart >= 0) {
      const r = Math.floor(this.pendingLinkStart / n);
      const c = this.pendingLinkStart % n;
      g.appendChild(
        svgEl('circle', {
          cx: c * 100 + 50,
          cy: r * 100 + 50,
          r: 22,
          fill: 'none',
          stroke: color,
          'stroke-width': 4,
          'stroke-dasharray': '6 4',
        })
      );
    }
    this.annotationsSvg.appendChild(g);
  }

  onResumeClick(handler: () => void): void {
    const btn = this.pauseCurtain.querySelector('.pause-resume-btn');
    if (btn) btn.addEventListener('click', handler);
  }

  triggerUnitCompletionRipple(cells: number[]): void {
    const unique = Array.from(new Set(cells));
    unique.forEach((cellIdx, order) => {
      const el = this.cellEls[cellIdx];
      if (!el) return;
      el.classList.remove('is-unit-complete');
      el.style.setProperty('--ripple-delay', `${order * 28}ms`);
      void el.offsetWidth;
      el.classList.add('is-unit-complete');
      window.setTimeout(() => {
        el.classList.remove('is-unit-complete');
      }, 780 + order * 28);
    });
  }

  private makeMarginNoteBox(side: MarginSide, index: number): HTMLElement {
    const box = document.createElement('div');
    box.className = `margin-note-cell side-${side}`;
    box.setAttribute('role', 'button');
    box.setAttribute('tabindex', '0');
    const desc =
      side === 'top'
        ? `顶部第 ${getColLabel(index)} 列手记框`
        : side === 'bottom'
          ? `底部第 ${getColLabel(index)} 列手记框`
          : side === 'left'
            ? `左侧第 ${index + 1} 行手记框`
            : `右侧第 ${index + 1} 行手记框`;
    box.setAttribute('aria-label', desc);
    box.addEventListener('click', () => this.handlers.onMarginNoteClick(side, index));

    const textEl = document.createElement('span');
    textEl.className = 'mnc-text';

    const evalEl = document.createElement('span');
    evalEl.className = 'mnc-eval';

    const clearX = document.createElement('button');
    clearX.type = 'button';
    clearX.className = 'mnc-clear-x';
    clearX.setAttribute('aria-label', `清空${desc}`);
    clearX.textContent = '×';
    clearX.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handlers.onMarginNoteClearSingle(side, index);
    });

    box.appendChild(textEl);
    box.appendChild(evalEl);
    box.appendChild(clearX);
    return box;
  }

  private makeEdgeScratchBox(key: string, isConcave: boolean): HTMLElement {
    const box = document.createElement('div');
    box.className = `margin-note-cell edge-scratch-box${isConcave ? ' is-concave-slot' : ''}`;
    box.setAttribute('role', 'button');
    box.setAttribute('tabindex', '0');
    box.setAttribute('aria-label', `边缘手记格 ${key}`);
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handlers.onEdgeScratchClick?.(key);
    });

    const textEl = document.createElement('span');
    textEl.className = 'mnc-text';

    const evalEl = document.createElement('span');
    evalEl.className = 'mnc-eval';

    const clearX = document.createElement('button');
    clearX.type = 'button';
    clearX.className = 'mnc-clear-x';
    clearX.setAttribute('aria-label', `清空边缘手记格 ${key}`);
    clearX.textContent = '×';
    clearX.addEventListener('pointerdown', (e) => e.stopPropagation());
    clearX.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handlers.onEdgeScratchClearSingle?.(key);
    });

    box.appendChild(textEl);
    box.appendChild(evalEl);
    box.appendChild(clearX);
    this.edgeScratchEls.set(key, box);
    return box;
  }

  private rebuildStructure(session: GameSession): void {
    const { puzzle } = session;
    const n = puzzle.size;
    const maxD = getPuzzleMaxDigit(puzzle);
    const viewSize = n * 100;
    const isSky = puzzle.variant === 'skyscraper';
    const isXSum = puzzle.variant === 'xsum';
    const isSandwich = puzzle.variant === 'sandwich';
    const isLittleKiller = puzzle.variant === 'littlekiller';

    this.currentPuzzleId = puzzle.id;
    this.currentSize = n;
    this.pendingLinkStart = -1;
    this.ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
    const isComposite = this.ctx.isComposite;
    this.killerSumAnchors.clear();
    if (puzzle.variant === 'killer' && puzzle.constraints.killerCages) {
      for (const cage of puzzle.constraints.killerCages) {
        if (cage.cells.length > 0) this.killerSumAnchors.add(cage.cells[0]);
      }
    }

    this.container.classList.toggle('has-skyscraper', isSky || isLittleKiller || isXSum);
    this.container.classList.toggle('has-littlekiller', isLittleKiller);
    this.container.classList.toggle('has-sandwich', isSandwich);
    this.container.classList.toggle('is-composite-grid', isComposite);
    this.container.classList.toggle('is-mega12-grid', n === 12);
    this.centerSlotEl.classList.toggle('has-skyscraper', isSky || isLittleKiller || isXSum);
    this.centerSlotEl.classList.toggle('has-littlekiller', isLittleKiller);
    this.centerSlotEl.classList.toggle('has-sandwich', isSandwich);
    this.boardStageEl.classList.toggle('is-composite-board', isComposite);

    for (const svg of [
      this.underlaySvg,
      this.marksSvg,
      this.overlaySvg,
      this.fogSvg,
      this.annotationsSvg,
      this.dynamicOverlaySvg,
    ]) {
      svg.setAttribute('viewBox', `0 0 ${viewSize} ${viewSize}`);
      svg.innerHTML = '';
    }

    // Build Skyscraper (4 edges) or Sandwich (top & left edges) outside clue strips
    this.skyTopEl.innerHTML = '';
    this.skyBottomEl.innerHTML = '';
    this.skyLeftEl.innerHTML = '';
    this.skyRightEl.innerHTML = '';
    this.skyTopEls = [];
    this.skyBottomEls = [];
    this.skyLeftEls = [];
    this.skyRightEls = [];
    this.littleKillerEls = [];
    this.fogClueEls = [];
    this.prevFogRevealed = null;

    if ((isSky && puzzle.constraints.skyscraper) || (isXSum && puzzle.constraints.xSums)) {
      const sky = isSky ? puzzle.constraints.skyscraper! : puzzle.constraints.xSums!;
      this.skyTopEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      this.skyBottomEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      this.skyLeftEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;
      this.skyRightEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;

      const makeClueCell = (val: number): HTMLElement => {
        const el = document.createElement('div');
        el.className = `sky-clue${isXSum ? ' xsum-clue' : ''}${val > 0 ? ' has-clue' : ''}`;
        el.textContent = val > 0 ? String(val) : '';
        return el;
      };

      for (let i = 0; i < n; i++) {
        const tEl = makeClueCell(sky.top[i] ?? 0);
        const bEl = makeClueCell(sky.bottom[i] ?? 0);
        const lEl = makeClueCell(sky.left[i] ?? 0);
        const rEl = makeClueCell(sky.right[i] ?? 0);
        this.skyTopEl.appendChild(tEl);
        this.skyBottomEl.appendChild(bEl);
        this.skyLeftEl.appendChild(lEl);
        this.skyRightEl.appendChild(rEl);
        this.skyTopEls.push(tEl);
        this.skyBottomEls.push(bEl);
        this.skyLeftEls.push(lEl);
        this.skyRightEls.push(rEl);
      }
    } else if (isSandwich && puzzle.constraints.sandwich) {
      const sand = puzzle.constraints.sandwich;
      this.skyTopEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      this.skyLeftEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;

      const makeSandCell = (val: number): HTMLElement => {
        const el = document.createElement('div');
        el.className = `sky-clue sandwich-clue${val >= 0 ? ' has-clue' : ''}`;
        el.textContent = val >= 0 ? String(val) : '';
        return el;
      };

      for (let i = 0; i < n; i++) {
        const tEl = makeSandCell(sand.top[i] ?? -1);
        const lEl = makeSandCell(sand.left[i] ?? -1);
        this.skyTopEl.appendChild(tEl);
        this.skyLeftEl.appendChild(lEl);
        this.skyTopEls.push(tEl);
        this.skyLeftEls.push(lEl);
      }
    } else if (isLittleKiller && puzzle.constraints.littleKillers) {
      this.skyTopEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      this.skyBottomEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      this.skyLeftEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;
      this.skyRightEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;

      const makeSlot = (): HTMLElement => {
        const el = document.createElement('div');
        el.className = 'sky-clue lk-clue';
        return el;
      };
      for (let i = 0; i < n; i++) {
        const tEl = makeSlot();
        const bEl = makeSlot();
        const lEl = makeSlot();
        const rEl = makeSlot();
        this.skyTopEl.appendChild(tEl);
        this.skyBottomEl.appendChild(bEl);
        this.skyLeftEl.appendChild(lEl);
        this.skyRightEl.appendChild(rEl);
        this.skyTopEls.push(tEl);
        this.skyBottomEls.push(bEl);
        this.skyLeftEls.push(lEl);
        this.skyRightEls.push(rEl);
      }

      const dirArrow = (dr: 1 | -1, dc: 1 | -1): string =>
        dr === 1 && dc === 1 ? '↘' : dr === 1 && dc === -1 ? '↙' : dr === -1 && dc === 1 ? '↗' : '↖';

      for (const lk of puzzle.constraints.littleKillers) {
        const target =
          lk.edge === 'top'
            ? this.skyTopEls[lk.index]
            : lk.edge === 'bottom'
              ? this.skyBottomEls[lk.index]
              : lk.edge === 'left'
                ? this.skyLeftEls[lk.index]
                : this.skyRightEls[lk.index];
        if (target) {
          target.classList.add('has-clue');
          target.innerHTML = `<span class="lk-num">${lk.sum}</span><span class="lk-arr">${dirArrow(lk.dr, lk.dc)}</span>`;
          this.littleKillerEls.push(target);
        }
      }
    }

    // Optional Coordinate Rulers
    this.colRulerEl.innerHTML = '';
    this.colRulerEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    this.colLabelEls = [];
    for (let c = 0; c < n; c++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ruler-btn';
      btn.textContent = getColLabel(c);
      btn.setAttribute('aria-label', `框选第 ${getColLabel(c)} 列`);
      btn.addEventListener('click', () => this.handlers.onColRulerClick(c));
      this.colRulerEl.appendChild(btn);
      this.colLabelEls.push(btn);
    }

    this.rowRulerEl.innerHTML = '';
    this.rowRulerEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;
    this.rowLabelEls = [];
    for (let r = 0; r < n; r++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ruler-btn';
      btn.textContent = String(r + 1);
      btn.setAttribute('aria-label', `框选第 ${r + 1} 行`);
      btn.addEventListener('click', () => this.handlers.onRowRulerClick(r));
      this.rowRulerEl.appendChild(btn);
      this.rowLabelEls.push(btn);
    }

    // 4-Side Editable Margin Note Boxes (normal grids) OR Outer Perimeter Scratch Cells (composite twin/samurai)
    this.topNotesRailEl.innerHTML = '';
    this.bottomNotesRailEl.innerHTML = '';
    this.leftNotesRailEl.innerHTML = '';
    this.rightNotesRailEl.innerHTML = '';
    this.topNoteEls = [];
    this.bottomNoteEls = [];
    this.leftNoteEls = [];
    this.rightNoteEls = [];
    this.edgeScratchEls.clear();

    this.topNotesRailEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    this.bottomNotesRailEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    this.leftNotesRailEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;
    this.rightNotesRailEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;

    if (!isComposite) {
      for (let c = 0; c < n; c++) {
        const tBox = this.makeMarginNoteBox('top', c);
        const bBox = this.makeMarginNoteBox('bottom', c);
        this.topNotesRailEl.appendChild(tBox);
        this.bottomNotesRailEl.appendChild(bBox);
        this.topNoteEls.push(tBox);
        this.bottomNoteEls.push(bBox);
      }

      for (let r = 0; r < n; r++) {
        const lBox = this.makeMarginNoteBox('left', r);
        const rBox = this.makeMarginNoteBox('right', r);
        this.leftNotesRailEl.appendChild(lBox);
        this.rightNotesRailEl.appendChild(rBox);
        this.leftNoteEls.push(lBox);
        this.rightNoteEls.push(rBox);
      }
    } else {
      const activeMask = this.ctx.activeMask;
      const makeSpacer = (): HTMLElement => {
        const sp = document.createElement('div');
        sp.className = 'margin-void-spacer';
        return sp;
      };
      for (let c = 0; c < n; c++) {
        this.topNotesRailEl.appendChild(
          activeMask[c] ? this.makeEdgeScratchBox(`-1,${c}`, false) : makeSpacer()
        );
        this.bottomNotesRailEl.appendChild(
          activeMask[(n - 1) * n + c] ? this.makeEdgeScratchBox(`${n},${c}`, false) : makeSpacer()
        );
      }
      for (let r = 0; r < n; r++) {
        this.leftNotesRailEl.appendChild(
          activeMask[r * n] ? this.makeEdgeScratchBox(`${r},-1`, false) : makeSpacer()
        );
        this.rightNotesRailEl.appendChild(
          activeMask[r * n + (n - 1)] ? this.makeEdgeScratchBox(`${r},${n}`, false) : makeSpacer()
        );
      }
    }

    // Main Board Grid
    this.gridEl.innerHTML = '';
    this.gridEl.dataset.size = String(n);
    this.gridEl.dataset.maxDigit = String(maxD);
    this.gridEl.classList.toggle('is-killer', puzzle.variant === 'killer');
    this.gridEl.classList.toggle('is-composite', isComposite);
    this.gridEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    this.gridEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;

    const hasOrthogonalActiveNeighbor = (r: number, c: number): boolean => {
      const m = this.ctx!.activeMask;
      if (r > 0 && m[(r - 1) * n + c]) return true;
      if (r + 1 < n && m[(r + 1) * n + c]) return true;
      if (c > 0 && m[r * n + (c - 1)]) return true;
      if (c + 1 < n && m[r * n + (c + 1)]) return true;
      return false;
    };

    this.cellEls = [];
    for (let i = 0; i < n * n; i++) {
      const active = this.ctx.activeMask[i] === 1;
      const r = Math.floor(i / n);
      const c = i % n;

      if (!active) {
        if (isComposite && hasOrthogonalActiveNeighbor(r, c)) {
          const slot = this.makeEdgeScratchBox(`${r},${c}`, true);
          this.gridEl.appendChild(slot);
          this.cellEls.push(null);
        } else {
          const voidBtn = document.createElement('div');
          voidBtn.className = 'board-cell is-void-cell';
          voidBtn.setAttribute('aria-hidden', 'true');
          this.gridEl.appendChild(voidBtn);
          this.cellEls.push(null);
        }
        continue;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'board-cell';
      btn.dataset.idx = String(i);

      btn.setAttribute('aria-label', `第${r + 1}行第${getColLabel(c)}列`);
      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') {
          this.activeTouchIds.add(e.pointerId);
          if (this.activeTouchIds.size >= 2) {
            this.isPointerDown = false;
            return;
          }
        }
        if (this.panModeActive) return;
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (this.activeDrawTool === 'edge-wall' || this.activeDrawTool === 'joint-note') return;
        e.preventDefault();
        this.isPointerDown = true;
        this.lastDragCell = i;
        if (this.activeDrawTool) {
          this.dragLinkFrom = i;
          this.dragLinkHover = i;
          this.renderDragLinkPreview();
          return;
        }
        this.handlers.onCellPointerDown(i, e);
      });

      const cornerEl = document.createElement('div');
      cornerEl.className = 'cell-corner-notes';

      const centerEl = document.createElement('div');
      centerEl.className = `cell-center-notes size-${maxD}`;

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

    if (puzzle.variant === 'killer' && puzzle.constraints.killerCages) {
      const cages = puzzle.constraints.killerCages;
      const palette = assignKillerCageColors(cages, n);
      cages.forEach((cage, idx) => {
        const cls = `svg-killer-tint killer-c-${palette[idx]}`;
        for (const cell of cage.cells) {
          this.underlaySvg.appendChild(
            svgEl('rect', {
              x: (cell % n) * 100,
              y: Math.floor(cell / n) * 100,
              width: 100,
              height: 100,
              class: cls,
            })
          );
        }
      });
    }

    if (puzzle.variant === 'diagonal') {
      for (let k = 0; k < n; k++) {
        this.underlaySvg.appendChild(
          svgEl('rect', { x: k * 100, y: k * 100, width: 100, height: 100, class: 'svg-diag-cell' })
        );
        if (k !== n - 1 - k) {
          this.underlaySvg.appendChild(
            svgEl('rect', { x: (n - 1 - k) * 100, y: k * 100, width: 100, height: 100, class: 'svg-diag-cell' })
          );
        }
      }
      this.underlaySvg.appendChild(
        svgEl('line', { x1: 12, y1: 12, x2: n * 100 - 12, y2: n * 100 - 12, class: 'svg-diag-line' })
      );
      this.underlaySvg.appendChild(
        svgEl('line', { x1: n * 100 - 12, y1: 12, x2: 12, y2: n * 100 - 12, class: 'svg-diag-line' })
      );
    }

    if (puzzle.variant === 'windoku') {
      for (const [r0, c0] of [[1, 1], [1, 5], [5, 1], [5, 5]]) {
        this.underlaySvg.appendChild(
          svgEl('rect', { x: c0 * 100 + 3, y: r0 * 100 + 3, width: 294, height: 294, rx: 10, class: 'svg-windoku-window' })
        );
      }
    }

    if (puzzle.variant === 'disjoint') {
      for (let i = 0; i < n * n; i++) {
        const r = Math.floor(i / n);
        const c = i % n;
        const gid = getDisjointGroupIndex(i);
        const col = DISJOINT_DOT_COLORS[gid];
        this.underlaySvg.appendChild(
          svgEl('circle', {
            cx: c * 100 + 86,
            cy: r * 100 + 86,
            r: 5.5,
            fill: col,
            opacity: 0.48,
          })
        );
      }
    }

    if (this.ctx?.isComposite) {
      // Draw crisp card backdrop under every active subgrid + subtle tint on shared 3x3 overlap boxes
      const overlapCount = new Uint8Array(n * n);
      for (const sg of this.ctx.subgrids) {
        this.underlaySvg.appendChild(
          svgEl('rect', {
            x: sg.c0 * 100,
            y: sg.r0 * 100,
            width: 900,
            height: 900,
            class: 'svg-subgrid-bg',
          })
        );
        for (let dr = 0; dr < 9; dr++) {
          for (let dc = 0; dc < 9; dc++) {
            overlapCount[(sg.r0 + dr) * n + (sg.c0 + dc)]++;
          }
        }
      }
      for (let i = 0; i < n * n; i++) {
        if (overlapCount[i] > 1) {
          this.underlaySvg.appendChild(
            svgEl('rect', {
              x: (i % n) * 100,
              y: Math.floor(i / n) * 100,
              width: 100,
              height: 100,
              class: 'svg-overlap-box-tint',
            })
          );
        }
      }
    }

    if (puzzle.variant === 'jigsaw' && puzzle.constraints.jigsawRegions) {
      const reg = puzzle.constraints.jigsawRegions;
      for (let i = 0; i < n * n; i++) {
        this.underlaySvg.appendChild(
          svgEl('rect', {
            x: (i % n) * 100,
            y: Math.floor(i / n) * 100,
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
        if (oe[i] === 1) {
          this.underlaySvg.appendChild(svgEl('circle', { cx: c * 100 + 50, cy: r * 100 + 50, r: 35, class: 'svg-oe-odd' }));
        } else {
          this.underlaySvg.appendChild(svgEl('rect', { x: c * 100 + 16, y: r * 100 + 16, width: 68, height: 68, rx: 9, class: 'svg-oe-even' }));
        }
      }
    }

    if (puzzle.variant === 'thermo' && puzzle.constraints.thermos) {
      for (const path of puzzle.constraints.thermos) {
        if (path.length < 2) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points, class: 'svg-thermo-tube' }));
        const b = path[0];
        this.underlaySvg.appendChild(svgEl('circle', { cx: (b % n) * 100 + 50, cy: Math.floor(b / n) * 100 + 50, r: 35, class: 'svg-thermo-bulb' }));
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
        const stemCoords: Array<[number, number]> = [[bcx + (dx0 / len0) * 34, bcy + (dy0 / len0) * 34]];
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
        const w1x = tipX - ux * 17 - uy * 12;
        const w1y = tipY - uy * 17 + ux * 12;
        const w2x = tipX - ux * 17 + uy * 12;
        const w2y = tipY - uy * 17 - ux * 12;
        this.underlaySvg.appendChild(
          svgEl('polyline', {
            points: `${w1x.toFixed(1)},${w1y.toFixed(1)} ${tipX.toFixed(1)},${tipY.toFixed(1)} ${w2x.toFixed(1)},${w2y.toFixed(1)}`,
            class: 'svg-arrow-head',
          })
        );
        this.underlaySvg.appendChild(svgEl('circle', { cx: bcx, cy: bcy, r: 34, class: 'svg-arrow-bulb' }));
      }
    }

    if (puzzle.variant === 'whisper' && puzzle.constraints.whispers) {
      for (const path of puzzle.constraints.whispers) {
        if (path.length < 2) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points, class: 'svg-whisper-line' }));
      }
    }

    if (puzzle.variant === 'renban' && puzzle.constraints.renbans) {
      for (const path of puzzle.constraints.renbans) {
        if (path.length < 2) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points, class: 'svg-renban-line' }));
      }
    }

    if (puzzle.variant === 'palindrome' && puzzle.constraints.palindromes) {
      for (const path of puzzle.constraints.palindromes) {
        if (path.length < 2) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points, class: 'svg-palindrome-line' }));
        const first = path[0];
        const last = path[path.length - 1];
        this.underlaySvg.appendChild(
          svgEl('circle', { cx: (first % n) * 100 + 50, cy: Math.floor(first / n) * 100 + 50, r: 10, class: 'svg-palindrome-cap' })
        );
        this.underlaySvg.appendChild(
          svgEl('circle', { cx: (last % n) * 100 + 50, cy: Math.floor(last / n) * 100 + 50, r: 10, class: 'svg-palindrome-cap' })
        );
      }
    }

    if (puzzle.variant === 'dutchwhisper' && puzzle.constraints.dutchWhispers) {
      for (const path of puzzle.constraints.dutchWhispers) {
        if (path.length < 2) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points, class: 'svg-dutchwhisper-line' }));
      }
    }

    if (puzzle.variant === 'nabner' && puzzle.constraints.nabners) {
      for (const path of puzzle.constraints.nabners) {
        if (path.length < 2) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points, class: 'svg-nabner-line' }));
      }
    }

    if (puzzle.variant === 'regionsum' && puzzle.constraints.regionSumLines) {
      for (const path of puzzle.constraints.regionSumLines) {
        if (path.length < 2) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points, class: 'svg-regionsum-line' }));
      }
    }

    if (puzzle.variant === 'between' && puzzle.constraints.betweenLines) {
      for (const path of puzzle.constraints.betweenLines) {
        if (path.length < 3) continue;
        const pts = path.map((cell) => ({
          x: (cell % n) * 100 + 50,
          y: Math.floor(cell / n) * 100 + 50,
        }));
        // Trim line starts & ends to stop cleanly on the hollow endpoint circle rim (r=34)
        const trimEnd = (a: { x: number; y: number }, b: { x: number; y: number }, r: number) => {
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          return { x: a.x + (dx / len) * r, y: a.y + (dy / len) * r };
        };
        const pStart = trimEnd(pts[0], pts[1], 33);
        const pEnd = trimEnd(pts[pts.length - 1], pts[pts.length - 2], 33);
        const polyPts = [pStart, ...pts.slice(1, -1), pEnd].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points: polyPts, class: 'svg-between-line' }));
        this.underlaySvg.appendChild(
          svgEl('circle', { cx: pts[0].x, cy: pts[0].y, r: 33, class: 'svg-between-bulb' })
        );
        this.underlaySvg.appendChild(
          svgEl('circle', { cx: pts[pts.length - 1].x, cy: pts[pts.length - 1].y, r: 33, class: 'svg-between-bulb' })
        );
      }
    }

    if (puzzle.variant === 'lockout' && puzzle.constraints.lockoutLines) {
      for (const path of puzzle.constraints.lockoutLines) {
        if (path.length < 3) continue;
        const pts = path.map((cell) => ({
          x: (cell % n) * 100 + 50,
          y: Math.floor(cell / n) * 100 + 50,
        }));
        const polyPts = pts.map((p) => `${p.x},${p.y}`).join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points: polyPts, class: 'svg-lockout-line' }));
        for (const endPt of [pts[0], pts[pts.length - 1]]) {
          const d = 34;
          const dPts = `${endPt.x},${endPt.y - d} ${endPt.x + d},${endPt.y} ${endPt.x},${endPt.y + d} ${endPt.x - d},${endPt.y}`;
          this.underlaySvg.appendChild(svgEl('polygon', { points: dPts, class: 'svg-lockout-diamond' }));
        }
      }
    }

    if (puzzle.variant === 'entropic' && puzzle.constraints.entropicLines) {
      for (const path of puzzle.constraints.entropicLines) {
        if (path.length < 3) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points, class: 'svg-entropic-line' }));
      }
    }

    if (puzzle.variant === 'modular' && puzzle.constraints.modularLines) {
      for (const path of puzzle.constraints.modularLines) {
        if (path.length < 3) continue;
        const points = path
          .map((cell) => `${(cell % n) * 100 + 50},${Math.floor(cell / n) * 100 + 50}`)
          .join(' ');
        this.underlaySvg.appendChild(svgEl('polyline', { points, class: 'svg-modular-line' }));
      }
    }

    if (puzzle.variant === 'fortress' && puzzle.constraints.fortressMask) {
      const fm = puzzle.constraints.fortressMask;
      for (let i = 0; i < fm.length; i++) {
        if (fm[i] !== 1) continue;
        const r = Math.floor(i / n);
        const c = i % n;
        this.underlaySvg.appendChild(
          svgEl('rect', { x: c * 100 + 2, y: r * 100 + 2, width: 96, height: 96, rx: 4, class: 'svg-fortress-cell' })
        );
        // Subtle inner castle corner ticks
        this.underlaySvg.appendChild(
          svgEl('rect', { x: c * 100 + 9, y: r * 100 + 9, width: 82, height: 82, rx: 2, class: 'svg-fortress-inner' })
        );
      }
    }
  }

  private renderStaticOverlay(session: GameSession): void {
    const { puzzle } = session;
    const n = puzzle.size;
    const viewSize = n * 100;

    if (this.ctx?.isComposite) {
      for (const sg of this.ctx.subgrids) {
        const x0 = sg.c0 * 100;
        const y0 = sg.r0 * 100;
        // Outer crisp 9x9 subgrid frame
        this.overlaySvg.appendChild(
          svgEl('rect', {
            x: x0 + 2,
            y: y0 + 2,
            width: 896,
            height: 896,
            class: 'svg-subgrid-outer-frame',
          })
        );
        for (let k = 3; k < 9; k += 3) {
          this.overlaySvg.appendChild(
            svgEl('line', {
              x1: x0 + k * 100,
              y1: y0,
              x2: x0 + k * 100,
              y2: y0 + 900,
              class: 'svg-thick-border',
            })
          );
          this.overlaySvg.appendChild(
            svgEl('line', {
              x1: x0,
              y1: y0 + k * 100,
              x2: x0 + 900,
              y2: y0 + k * 100,
              class: 'svg-thick-border',
            })
          );
        }
      }
    } else if (puzzle.variant === 'jigsaw' && puzzle.constraints.jigsawRegions) {
      const reg = puzzle.constraints.jigsawRegions;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const cur = reg[r * n + c];
          if (c + 1 < n && reg[r * n + c + 1] !== cur) {
            this.overlaySvg.appendChild(svgEl('line', { x1: (c + 1) * 100, y1: r * 100, x2: (c + 1) * 100, y2: (r + 1) * 100, class: 'svg-thick-border' }));
          }
          if (r + 1 < n && reg[(r + 1) * n + c] !== cur) {
            this.overlaySvg.appendChild(svgEl('line', { x1: c * 100, y1: (r + 1) * 100, x2: (c + 1) * 100, y2: (r + 1) * 100, class: 'svg-thick-border' }));
          }
        }
      }
    } else {
      for (let c = puzzle.boxCols; c < n; c += puzzle.boxCols) {
        this.overlaySvg.appendChild(svgEl('line', { x1: c * 100, y1: 0, x2: c * 100, y2: viewSize, class: 'svg-thick-border' }));
      }
      for (let r = puzzle.boxRows; r < n; r += puzzle.boxRows) {
        this.overlaySvg.appendChild(svgEl('line', { x1: 0, y1: r * 100, x2: viewSize, y2: r * 100, class: 'svg-thick-border' }));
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
        this.overlaySvg.appendChild(svgEl('path', { d: dParts.join(' '), class: 'svg-killer-cage' }));

        const anchor = cage.cells[0];
        const ar = Math.floor(anchor / n);
        const ac = anchor % n;
        const labelX = ac * 100 + 5;
        const labelY = ar * 100 + 4;
        const textWidth = cage.sum >= 10 ? 29 : 19;
        this.overlaySvg.appendChild(svgEl('rect', { x: labelX, y: labelY, width: textWidth, height: 20, rx: 4, class: 'svg-killer-label-bg' }));
        const textEl = svgEl('text', { x: labelX + 3, y: labelY + 15.5, class: 'svg-killer-label' });
        textEl.textContent = String(cage.sum);
        this.overlaySvg.appendChild(textEl);
      }
    }

    if ((puzzle.variant === 'kropki' || puzzle.variant === 'fog') && puzzle.constraints.kropkiDots) {
      for (const dot of puzzle.constraints.kropkiDots) {
        const mx = ((dot.a % n) + (dot.b % n)) * 50 + 50;
        const my = (Math.floor(dot.a / n) + Math.floor(dot.b / n)) * 50 + 50;
        const dotEl = svgEl('circle', {
          cx: mx,
          cy: my,
          r: 11.5,
          class:
            (dot.kind === 'white' ? 'svg-kropki-white' : 'svg-kropki-black') +
            (puzzle.variant === 'fog' ? ' svg-fog-clue' : ''),
        });
        this.overlaySvg.appendChild(dotEl);
        if (puzzle.variant === 'fog') {
          this.fogClueEls.push({ el: dotEl, a: dot.a, b: dot.b });
        }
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
        this.overlaySvg.appendChild(svgEl('circle', { cx: mx, cy: my, r: 13.5, class: 'svg-greater-bg' }));
        let pts = '';
        if (horizontal) {
          pts = gs.rel === 'gt'
            ? `${mx - 5},${my - 7} ${mx + 5},${my} ${mx - 5},${my + 7}`
            : `${mx + 5},${my - 7} ${mx - 5},${my} ${mx + 5},${my + 7}`;
        } else {
          pts = gs.rel === 'gt'
            ? `${mx - 7},${my - 5} ${mx},${my + 5} ${mx + 7},${my - 5}`
            : `${mx - 7},${my + 5} ${mx},${my - 5} ${mx + 7},${my + 5}`;
        }
        this.overlaySvg.appendChild(svgEl('polyline', { points: pts, class: 'svg-greater-chevron' }));
      }
    }

    if (puzzle.variant === 'xv' && puzzle.constraints.xvMarks) {
      for (const xv of puzzle.constraints.xvMarks) {
        const mx = ((xv.a % n) + (xv.b % n)) * 50 + 50;
        const my = (Math.floor(xv.a / n) + Math.floor(xv.b / n)) * 50 + 50;
        this.overlaySvg.appendChild(svgEl('circle', { cx: mx, cy: my, r: 14, class: 'svg-xv-bg' }));
        const txt = svgEl('text', {
          x: mx,
          y: my + 6.5,
          'text-anchor': 'middle',
          class: `svg-xv-text is-${xv.kind.toLowerCase()}`,
        });
        txt.textContent = xv.kind;
        this.overlaySvg.appendChild(txt);
      }
    }

    if (puzzle.variant === 'quadruple' && puzzle.constraints.quadruples) {
      for (const q of puzzle.constraints.quadruples) {
        const cx = (q.c + 1) * 100;
        const cy = (q.r + 1) * 100;
        this.overlaySvg.appendChild(svgEl('circle', { cx, cy, r: 26, class: 'svg-quad-circle' }));
        if (q.digits.length <= 2) {
          const txt = svgEl('text', {
            x: cx,
            y: cy + 5,
            'text-anchor': 'middle',
            class: 'svg-quad-text',
          });
          txt.textContent = q.digits.join(' ');
          this.overlaySvg.appendChild(txt);
        } else {
          const topStr = q.digits.slice(0, 2).join(' ');
          const botStr = q.digits.slice(2).join(' ');
          const t1 = svgEl('text', {
            x: cx,
            y: cy - 3.5,
            'text-anchor': 'middle',
            class: 'svg-quad-text',
          });
          t1.textContent = topStr;
          const t2 = svgEl('text', {
            x: cx,
            y: cy + 12.5,
            'text-anchor': 'middle',
            class: 'svg-quad-text',
          });
          t2.textContent = botStr;
          this.overlaySvg.appendChild(t1);
          this.overlaySvg.appendChild(t2);
        }
      }
    }
  }

  private renderQuickMarks(session: GameSession): void {
    this.marksSvg.innerHTML = '';
    const marks = session.cellMarks;
    if (!marks) return;
    const n = session.puzzle.size;

    for (const [key, mark] of Object.entries(marks)) {
      const idx = Number(key);
      if (!Number.isInteger(idx) || idx < 0 || idx >= n * n) continue;
      const r = Math.floor(idx / n);
      const c = idx % n;
      this.appendMarkGeometry(this.marksSvg, mark.symbol, c * 100 + 50, r * 100 + 50, INK_HEX[mark.color]);
    }
  }

  private appendMarkGeometry(
    parent: SVGElement,
    symbol: QuickMarkSymbol,
    cx: number,
    cy: number,
    color: string
  ): void {
    const common = {
      fill: 'none',
      stroke: color,
      'stroke-width': 5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.44,
    };

    if (symbol === 'circle') {
      parent.appendChild(svgEl('circle', { ...common, cx, cy, r: 34 }));
    } else if (symbol === 'cross') {
      parent.appendChild(svgEl('line', { ...common, x1: cx - 28, y1: cy - 28, x2: cx + 28, y2: cy + 28 }));
      parent.appendChild(svgEl('line', { ...common, x1: cx + 28, y1: cy - 28, x2: cx - 28, y2: cy + 28 }));
    } else if (symbol === 'box') {
      parent.appendChild(svgEl('rect', { ...common, x: cx - 32, y: cy - 32, width: 64, height: 64, rx: 8 }));
    } else if (symbol === 'diamond') {
      parent.appendChild(
        svgEl('polygon', {
          ...common,
          points: `${cx},${cy - 36} ${cx + 36},${cy} ${cx},${cy + 36} ${cx - 36},${cy}`,
        })
      );
    } else if (symbol === 'slash') {
      parent.appendChild(svgEl('line', { ...common, x1: cx - 30, y1: cy + 30, x2: cx + 30, y2: cy - 30 }));
    } else if (symbol === 'star') {
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? 34 : 15;
        const ang = (Math.PI / 5) * i - Math.PI / 2;
        pts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
      }
      parent.appendChild(svgEl('polygon', { ...common, points: pts.join(' ') }));
    }
  }

  private appendLinkGeometry(
    parent: SVGElement,
    kind: 'solid-arrow' | 'dashed-arrow' | 'solid-link' | 'dashed-link',
    from: number,
    to: number,
    color: string,
    n: number,
    isPreview: boolean = false
  ): void {
    const x1 = (from % n) * 100 + 50;
    const y1 = Math.floor(from / n) * 100 + 50;
    const x2 = (to % n) * 100 + 50;
    const y2 = Math.floor(to / n) * 100 + 50;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;

    const pad = Math.min(20, dist * 0.22);
    const sx = x1 + ux * pad;
    const sy = y1 + uy * pad;
    const ex = x2 - ux * pad;
    const ey = y2 - uy * pad;

    const dashed = kind === 'dashed-arrow' || kind === 'dashed-link';
    const isArrow = kind === 'solid-arrow' || kind === 'dashed-arrow';

    parent.appendChild(
      svgEl('line', {
        x1: sx.toFixed(1),
        y1: sy.toFixed(1),
        x2: ex.toFixed(1),
        y2: ey.toFixed(1),
        stroke: color,
        'stroke-width': 5.5,
        'stroke-linecap': 'round',
        'stroke-dasharray': dashed ? '12 9' : 'none',
        opacity: isPreview ? 0.65 : 0.86,
      })
    );

    parent.appendChild(
      svgEl('circle', {
        cx: sx.toFixed(1),
        cy: sy.toFixed(1),
        r: 4.5,
        fill: color,
        opacity: isPreview ? 0.65 : 0.86,
      })
    );

    if (isArrow) {
      const headLen = 18;
      const headSpread = 11;
      const w1x = ex - ux * headLen - uy * headSpread;
      const w1y = ey - uy * headLen + ux * headSpread;
      const w2x = ex - ux * headLen + uy * headSpread;
      const w2y = ey - uy * headLen - ux * headSpread;
      parent.appendChild(
        svgEl('polyline', {
          points: `${w1x.toFixed(1)},${w1y.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)} ${w2x.toFixed(1)},${w2y.toFixed(1)}`,
          fill: 'none',
          stroke: color,
          'stroke-width': 5.5,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          opacity: isPreview ? 0.65 : 0.88,
        })
      );
    } else {
      parent.appendChild(
        svgEl('circle', {
          cx: ex.toFixed(1),
          cy: ey.toFixed(1),
          r: 4.5,
          fill: color,
          opacity: isPreview ? 0.65 : 0.86,
        })
      );
    }
  }

  private renderAnnotations(session: GameSession): void {
    this.annotationsSvg.innerHTML = '';
    const n = session.puzzle.size;

    if (session.edgeWalls) {
      for (const wall of session.edgeWalls) {
        const ra = Math.floor(wall.a / n);
        const ca = wall.a % n;
        const rb = Math.floor(wall.b / n);
        const cb = wall.b % n;
        const color = INK_HEX[wall.color];
        if (ra === rb && Math.abs(ca - cb) === 1) {
          const x = Math.max(ca, cb) * 100;
          this.annotationsSvg.appendChild(
            svgEl('line', {
              x1: x,
              y1: ra * 100 + 2,
              x2: x,
              y2: (ra + 1) * 100 - 2,
              stroke: color,
              'stroke-width': 8.5,
              'stroke-linecap': 'round',
              opacity: 0.92,
            })
          );
        } else if (ca === cb && Math.abs(ra - rb) === 1) {
          const y = Math.max(ra, rb) * 100;
          this.annotationsSvg.appendChild(
            svgEl('line', {
              x1: ca * 100 + 2,
              y1: y,
              x2: (ca + 1) * 100 - 2,
              y2: y,
              stroke: color,
              'stroke-width': 8.5,
              'stroke-linecap': 'round',
              opacity: 0.92,
            })
          );
        }
      }
    }

    if (session.links) {
      for (const link of session.links) {
        this.appendLinkGeometry(
          this.annotationsSvg,
          link.kind,
          link.from,
          link.to,
          INK_HEX[link.color],
          n,
          false
        );
      }
    }

    if (this.pendingLinkStart >= 0 || this.dragLinkFrom >= 0) {
      this.renderDragLinkPreview();
    }
  }

  private renderContiguousSelectionContour(
    cells: ReadonlySet<number>,
    n: number,
    activeBatch: boolean
  ): void {
    const pad = 3.5;
    const dParts: string[] = [];
    const has = (r: number, c: number): boolean =>
      r >= 0 && r < n && c >= 0 && c < n && cells.has(r * n + c);

    for (const idx of cells) {
      const r = Math.floor(idx / n);
      const c = idx % n;
      const top = has(r - 1, c);
      const bottom = has(r + 1, c);
      const left = has(r, c - 1);
      const right = has(r, c + 1);

      if (!top) {
        const x1 = left ? c * 100 : c * 100 + pad;
        const x2 = right ? (c + 1) * 100 : (c + 1) * 100 - pad;
        dParts.push(`M ${x1} ${r * 100 + pad} L ${x2} ${r * 100 + pad}`);
      }
      if (!bottom) {
        const x1 = left ? c * 100 : c * 100 + pad;
        const x2 = right ? (c + 1) * 100 : (c + 1) * 100 - pad;
        dParts.push(`M ${x1} ${(r + 1) * 100 - pad} L ${x2} ${(r + 1) * 100 - pad}`);
      }
      if (!left) {
        const y1 = top ? r * 100 : r * 100 + pad;
        const y2 = bottom ? (r + 1) * 100 : (r + 1) * 100 - pad;
        dParts.push(`M ${c * 100 + pad} ${y1} L ${c * 100 + pad} ${y2}`);
      }
      if (!right) {
        const y1 = top ? r * 100 : r * 100 + pad;
        const y2 = bottom ? (r + 1) * 100 : (r + 1) * 100 - pad;
        dParts.push(`M ${(c + 1) * 100 - pad} ${y1} L ${(c + 1) * 100 - pad} ${y2}`);
      }
    }

    if (dParts.length > 0) {
      this.dynamicOverlaySvg.appendChild(
        svgEl('path', {
          d: dParts.join(' '),
          class: `svg-selection-contour${activeBatch ? ' is-batch-active' : ''}`,
        })
      );
    }
  }

  private renderDynamicOverlay(
    n: number,
    focusedCell: number,
    pinnedCells: ReadonlySet<number>,
    batchTargetActive: boolean,
    activeMarginNote: ActiveMarginNote | null,
    activeEdgeScratchKey: string | null,
    focusedSubgridIndex: number,
    highlightPeers: boolean,
    paused: boolean
  ): void {
    this.dynamicOverlaySvg.innerHTML = '';
    if (paused) return;

    const viewSize = n * 100;

    // 0. Subtle active subgrid perimeter focus frame on Twin / Samurai when focused on one 9x9 subgrid
    if (this.ctx?.isComposite && focusedSubgridIndex >= 0 && focusedSubgridIndex < this.ctx.subgrids.length) {
      const sg = this.ctx.subgrids[focusedSubgridIndex];
      this.dynamicOverlaySvg.appendChild(
        svgEl('rect', {
          x: sg.c0 * 100 + 3,
          y: sg.r0 * 100 + 3,
          width: 894,
          height: 894,
          rx: 6,
          class: 'svg-subgrid-focus-frame',
        })
      );
    }

    // 1. Always keep pinned selection boxes visibly rendered with unified continuous blue contour!
    if (pinnedCells.size > 0) {
      this.renderContiguousSelectionContour(pinnedCells, n, batchTargetActive);
    }

    if (activeEdgeScratchKey) return;

    // 2. Active margin note linked full row / full col band
    if (activeMarginNote) {
      if (activeMarginNote.side === 'left' || activeMarginNote.side === 'right') {
        this.dynamicOverlaySvg.appendChild(
          svgEl('rect', {
            x: 2,
            y: activeMarginNote.index * 100 + 2,
            width: viewSize - 4,
            height: 96,
            rx: 5,
            class: 'svg-margin-link-band',
          })
        );
      } else {
        this.dynamicOverlaySvg.appendChild(
          svgEl('rect', {
            x: activeMarginNote.index * 100 + 2,
            y: 2,
            width: 96,
            height: viewSize - 4,
            rx: 5,
            class: 'svg-margin-link-band',
          })
        );
      }
      return;
    }

    // 3. Normal single-cell focus crosshair & accent border (even while pinnedCells remain visible!)
    if (!batchTargetActive && focusedCell >= 0 && this.ctx?.activeMask[focusedCell]) {
      const r = Math.floor(focusedCell / n);
      const c = focusedCell % n;
      if (highlightPeers) {
        if (this.ctx.isComposite) {
          for (const sg of this.ctx.subgrids) {
            if (r >= sg.r0 && r < sg.r0 + 9 && c >= sg.c0 && c < sg.c0 + 9) {
              this.dynamicOverlaySvg.appendChild(
                svgEl('rect', {
                  x: sg.c0 * 100 + 2,
                  y: r * 100 + 2,
                  width: 896,
                  height: 96,
                  rx: 4,
                  class: 'svg-crosshair-band',
                })
              );
              this.dynamicOverlaySvg.appendChild(
                svgEl('rect', {
                  x: c * 100 + 2,
                  y: sg.r0 * 100 + 2,
                  width: 96,
                  height: 896,
                  rx: 4,
                  class: 'svg-crosshair-band',
                })
              );
            }
          }
        } else {
          this.dynamicOverlaySvg.appendChild(
            svgEl('rect', { x: 2, y: r * 100 + 2, width: viewSize - 4, height: 96, rx: 4, class: 'svg-crosshair-band' })
          );
          this.dynamicOverlaySvg.appendChild(
            svgEl('rect', { x: c * 100 + 2, y: 2, width: 96, height: viewSize - 4, rx: 4, class: 'svg-crosshair-band' })
          );
        }
      }
      this.dynamicOverlaySvg.appendChild(
        svgEl('rect', { x: c * 100 + 4, y: r * 100 + 4, width: 92, height: 92, rx: 6, class: 'svg-primary-focus-frame' })
      );
    }
  }

  private renderJointNotes(
    session: GameSession,
    activeJointKey: string | null,
    isJointMode: boolean,
    paused: boolean
  ): void {
    const n = session.puzzle.size;
    const maxH = n * 2;

    if (!isJointMode || paused) {
      this.jointReticleEl.classList.remove('visible');
    }

    // 1. Render ONLY populated tiny note pills (ZERO visual clutter when empty/idle!)
    this.jointPillsHostEl.innerHTML = '';
    if (!paused) {
      const notes = session.jointNotes ?? {};
      for (const [key, item] of Object.entries(notes)) {
        if (!item?.text) continue;
        const [gyStr, gxStr] = key.split(',');
        const gy = Number(gyStr);
        const gx = Number(gxStr);
        if (!Number.isInteger(gy) || !Number.isInteger(gx)) continue;
        const pill = document.createElement('span');
        pill.className = `joint-note-pill ink-${item.color}${
          isJointMode ? ' is-editable' : ''
        }${activeJointKey === key ? ' is-editing' : ''}${
          n >= 15 ? ' is-giant-pill' : ''
        }`;
        pill.style.left = `${(gx / maxH) * 100}%`;
        pill.style.top = `${(gy / maxH) * 100}%`;
        pill.textContent = item.text;
        this.jointPillsHostEl.appendChild(pill);
      }
    }

    // 2. Anchored floating mini input popover (only when a joint is actively clicked in joint-note mode!)
    if (!paused && isJointMode && activeJointKey) {
      if (this.editingJointKey !== activeJointKey) {
        this.editingJointKey = activeJointKey;
        const [gyStr, gxStr] = activeJointKey.split(',');
        const gy = Number(gyStr);
        const gx = Number(gxStr);
        const leftPct = (gx / maxH) * 100;
        const topPct = (gy / maxH) * 100;

        this.jointPopoverEl.style.left = `${leftPct}%`;
        this.jointPopoverEl.style.top = `${topPct}%`;
        this.jointPopoverEl.classList.toggle('align-left', leftPct < 14);
        this.jointPopoverEl.classList.toggle('align-right', leftPct > 86);
        this.jointPopoverEl.classList.toggle('align-top', topPct < 14);
        this.jointPopoverEl.classList.toggle('align-bottom', topPct > 86);

        const curText = session.jointNotes?.[activeJointKey]?.text ?? '';
        this.jointInputEl.value = curText;
        this.jointDelBtnEl.style.display = curText.length > 0 ? 'inline-flex' : 'none';
        this.jointPopoverEl.classList.add('open');

        window.requestAnimationFrame(() => {
          this.jointInputEl.focus();
          this.jointInputEl.select();
        });
      }
    } else if (this.editingJointKey !== null) {
      this.editingJointKey = null;
      this.jointPopoverEl.classList.remove('open');
    }
  }

  render(params: BoardRenderParams): void {
    const {
      session,
      focusedCell,
      pinnedCells,
      batchTargetActive,
      activeMarginNote,
      activeEdgeScratchKey = null,
      activeJointKey = null,
      focusedSubgridIndex = -1,
      showRulers,
      showMarginNotes,
      highlightedDigits,
      highlightPeers,
      highlightSameDigit,
      errorCheckMode,
      activeHint,
      activeDrawTool,
      activeDrawColor,
      panModeActive,
      paused,
    } = params;

    this.activeDrawTool = activeDrawTool;
    this.activeDrawColor = activeDrawColor;
    this.panModeActive = Boolean(panModeActive);
    if (!activeDrawTool) this.pendingLinkStart = -1;
    this.boardStageEl.classList.toggle('draw-mode-active', activeDrawTool !== null && !this.panModeActive);
    this.boardStageEl.classList.toggle('edge-wall-mode', activeDrawTool === 'edge-wall' && !this.panModeActive);
    this.boardStageEl.classList.toggle('joint-note-mode', activeDrawTool === 'joint-note' && !this.panModeActive);

    if (session.puzzle.id !== this.currentPuzzleId || !this.ctx) {
      this.rebuildStructure(session);
    }
    const ctx = this.ctx!;
    const effectiveRulers = showRulers && !ctx.isComposite;
    const effectiveMargins = showMarginNotes;
    this.container.classList.toggle('hide-rulers', !effectiveRulers);
    this.container.classList.toggle('hide-margins', !effectiveMargins);

    const {
      puzzle,
      values,
      centerNotes,
      cornerNotes,
      colors,
      colorMasks,
      topNotes,
      bottomNotes,
      leftNotes,
      rightNotes,
      edgeScratchNotes,
    } = session;
    const n = puzzle.size;
    const maxD = ctx.maxDigit;

    const isFog = puzzle.variant === 'fog';
    const fogRev = isFog ? computeFogRevealed(puzzle, values) : null;
    if (isFog && fogRev) {
      for (const item of this.fogClueEls) {
        const visible = fogRev[item.a] === 1 && fogRev[item.b] === 1;
        item.el.classList.toggle('is-fog-hidden', !visible);
      }
    }

    this.pauseCurtain.classList.toggle('visible', paused);

    // Update Skyscraper, X-Sums, Sandwich or Little Killer live clue statuses
    if (
      (puzzle.variant === 'skyscraper' && puzzle.constraints.skyscraper) ||
      (puzzle.variant === 'xsum' && puzzle.constraints.xSums)
    ) {
      const statuses =
        puzzle.variant === 'skyscraper'
          ? evaluateAllSkyscraperClues(values, puzzle.constraints.skyscraper!, n)
          : evaluateAllXSumClues(values, puzzle.constraints.xSums!, n);
      const showErr = errorCheckMode !== 'off';
      const applyStatus = (els: HTMLElement[], list: ('neutral' | 'satisfied' | 'violated')[]) => {
        els.forEach((el, idx) => {
          el.classList.toggle('is-satisfied', list[idx] === 'satisfied');
          el.classList.toggle('is-violated', showErr && list[idx] === 'violated');
        });
      };
      applyStatus(this.skyTopEls, statuses.top);
      applyStatus(this.skyBottomEls, statuses.bottom);
      applyStatus(this.skyLeftEls, statuses.left);
      applyStatus(this.skyRightEls, statuses.right);
    } else if (puzzle.variant === 'sandwich' && puzzle.constraints.sandwich) {
      const statuses = evaluateAllSandwichClues(values, puzzle.constraints.sandwich, n);
      const showErr = errorCheckMode !== 'off';
      this.skyTopEls.forEach((el, idx) => {
        el.classList.toggle('is-satisfied', statuses.top[idx] === 'satisfied');
        el.classList.toggle('is-violated', showErr && statuses.top[idx] === 'violated');
      });
      this.skyLeftEls.forEach((el, idx) => {
        el.classList.toggle('is-satisfied', statuses.left[idx] === 'satisfied');
        el.classList.toggle('is-violated', showErr && statuses.left[idx] === 'violated');
      });
    } else if (puzzle.variant === 'littlekiller' && puzzle.constraints.littleKillers) {
      const statuses = evaluateAllLittleKillerClues(values, puzzle.constraints.littleKillers, maxD);
      const showErr = errorCheckMode !== 'off';
      this.littleKillerEls.forEach((el, idx) => {
        el.classList.toggle('is-satisfied', statuses[idx] === 'satisfied');
        el.classList.toggle('is-violated', showErr && statuses[idx] === 'violated');
      });
    }

    this.renderQuickMarks(session);
    this.renderAnnotations(session);
    this.renderFogLayer(isFog, fogRev, this.prevFogRevealed, values, n, errorCheckMode);
    this.renderJointNotes(session, activeJointKey, activeDrawTool === 'joint-note' && !this.panModeActive, paused);

    // Update Margin Note Boxes (normal 4-sides) OR Composite Perimeter/Concave Edge Scratch Boxes
    const updateMarginBox = (el: HTMLElement, txt: string, isFocused: boolean): void => {
      el.classList.toggle('active', isFocused);
      el.classList.toggle('has-value', txt.length > 0);
      const textEl = el.children[0] as HTMLElement | undefined;
      const evalEl = el.children[1] as HTMLElement | undefined;
      if (textEl) textEl.textContent = txt;
      const evalVal = evaluateMarginMath(txt);
      if (evalEl) {
        if (evalVal !== null) {
          evalEl.textContent = `=${evalVal}`;
          evalEl.classList.add('visible');
        } else {
          evalEl.textContent = '';
          evalEl.classList.remove('visible');
        }
      }
    };

    if (!ctx.isComposite) {
      this.topNoteEls.forEach((el, i) =>
        updateMarginBox(el, topNotes[i] ?? '', !paused && activeMarginNote?.side === 'top' && activeMarginNote.index === i)
      );
      this.bottomNoteEls.forEach((el, i) =>
        updateMarginBox(el, bottomNotes[i] ?? '', !paused && activeMarginNote?.side === 'bottom' && activeMarginNote.index === i)
      );
      this.leftNoteEls.forEach((el, i) =>
        updateMarginBox(el, leftNotes[i] ?? '', !paused && activeMarginNote?.side === 'left' && activeMarginNote.index === i)
      );
      this.rightNoteEls.forEach((el, i) =>
        updateMarginBox(el, rightNotes[i] ?? '', !paused && activeMarginNote?.side === 'right' && activeMarginNote.index === i)
      );
    } else {
      const notesMap = edgeScratchNotes ?? {};
      this.edgeScratchEls.forEach((el, key) => {
        updateMarginBox(el, notesMap[key] ?? '', !paused && activeEdgeScratchKey === key);
      });
    }

    // Update optional coordinate rulers
    if (effectiveRulers) {
      const activeRows = new Set<number>();
      const activeCols = new Set<number>();
      if (!paused) {
        if (activeMarginNote) {
          if (activeMarginNote.side === 'left' || activeMarginNote.side === 'right') {
            activeRows.add(activeMarginNote.index);
          } else {
            activeCols.add(activeMarginNote.index);
          }
        } else if (focusedCell >= 0) {
          activeRows.add(Math.floor(focusedCell / n));
          activeCols.add(focusedCell % n);
        }
      }
      this.rowLabelEls.forEach((btn, r) => {
        btn.classList.toggle('active', activeRows.has(r));
        btn.classList.toggle(
          'has-scratch',
          (leftNotes[r]?.length ?? 0) > 0 || (rightNotes[r]?.length ?? 0) > 0
        );
      });
      this.colLabelEls.forEach((btn, c) => {
        btn.classList.toggle('active', activeCols.has(c));
        btn.classList.toggle(
          'has-scratch',
          (topNotes[c]?.length ?? 0) > 0 || (bottomNotes[c]?.length ?? 0) > 0
        );
      });
      this.cornerBtnEl.classList.toggle('has-multi', pinnedCells.size > 0);
    }

    // Dynamic SVG Overlay
    this.renderDynamicOverlay(
      n,
      focusedCell,
      pinnedCells,
      batchTargetActive,
      !ctx.isComposite && effectiveMargins ? activeMarginNote : null,
      ctx.isComposite && effectiveMargins ? activeEdgeScratchKey : null,
      focusedSubgridIndex,
      highlightPeers,
      paused
    );

    const anyScratchFocused = activeMarginNote !== null || activeEdgeScratchKey !== null;

    const related =
      !anyScratchFocused && !batchTargetActive && highlightPeers && focusedCell >= 0 && focusedCell < ctx.cellCount
        ? getRelatedHighlights(ctx, focusedCell)
        : { standardPeers: new Set<number>(), variantPeers: new Set<number>() };

    const selRow = !anyScratchFocused && !batchTargetActive && focusedCell >= 0 ? Math.floor(focusedCell / n) : -1;
    const selCol = !anyScratchFocused && !batchTargetActive && focusedCell >= 0 ? focusedCell % n : -1;

    const activeDigitSet = new Set<number>(highlightedDigits);
    if (!anyScratchFocused && highlightSameDigit) {
      if (focusedCell >= 0 && values[focusedCell] > 0) {
        activeDigitSet.add(values[focusedCell]);
      }
    }

    const errorCells = new Set<number>();
    if (errorCheckMode === 'conflict') {
      const conflicts = findRuleConflicts(ctx, values);
      for (const c of conflicts) errorCells.add(c);
    } else if (errorCheckMode === 'solution') {
      for (const i of ctx.activeIndices) {
        if (values[i] !== 0 && values[i] !== puzzle.solution[i]) {
          errorCells.add(i);
        }
      }
    }

    const hintEvSet = new Set<number>(activeHint?.evidenceCells ?? []);

    for (const i of ctx.activeIndices) {
      const el = this.cellEls[i];
      if (!el) continue;
      const val = values[i];
      const r = Math.floor(i / n);
      const c = i % n;
      const isGiven = puzzle.givens[i] !== 0;
      const isMarginLinked =
        !ctx.isComposite &&
        effectiveMargins &&
        activeMarginNote !== null &&
        (((activeMarginNote.side === 'left' || activeMarginNote.side === 'right') && r === activeMarginNote.index) ||
          ((activeMarginNote.side === 'top' || activeMarginNote.side === 'bottom') && c === activeMarginNote.index));
      const isPinned = pinnedCells.has(i);
      const isFocused = !anyScratchFocused && !batchTargetActive && i === focusedCell;
      const isCrosshairAxis =
        !anyScratchFocused &&
        !batchTargetActive &&
        highlightPeers &&
        focusedCell >= 0 &&
        !isFocused &&
        (ctx.isComposite
          ? related.standardPeers.has(i) && (r === selRow || c === selCol)
          : r === selRow || c === selCol);
      const isStdPeer = !isFocused && !isCrosshairAxis && related.standardPeers.has(i);
      const isVarPeer =
        !isFocused &&
        related.variantPeers.has(i) &&
        (!isFog || (fogRev !== null && fogRev[i] === 1 && focusedCell >= 0 && fogRev[focusedCell] === 1));
      const isSameVal = val > 0 && activeDigitSet.has(val);
      const isError = errorCells.has(i);
      const isHintTarget = activeHint !== null && activeHint.cell === i;
      const isHintEv = activeHint !== null && !isHintTarget && hintEvSet.has(i);
      const rawColorMask =
        colorMasks && colorMasks.length === values.length
          ? colorMasks[i] || 0
          : colors[i] >= 1 && colors[i] <= 9
            ? 1 << (colors[i] - 1)
            : 0;
      const colorVis = resolveCellColorVisual(rawColorMask);
      const hasKillerSum = this.killerSumAnchors.has(i);
      const hadRipple = el.classList.contains('is-unit-complete');
      const isFoggedCell = isFog && fogRev !== null && fogRev[i] === 0;
      const justClearedFog =
        isFog &&
        fogRev !== null &&
        fogRev[i] === 1 &&
        this.prevFogRevealed !== null &&
        this.prevFogRevealed[i] === 0;
      const hadFogClearAnim = !isFoggedCell && el.classList.contains('is-fog-clearing');

      el.className = 'board-cell';
      if (hadRipple) el.classList.add('is-unit-complete');
      if (hasKillerSum) el.classList.add('has-killer-sum');
      if (isGiven) el.classList.add('is-given');
      else if (val > 0) el.classList.add('is-user');
      if (isMarginLinked) el.classList.add('is-margin-linked');
      if (isCrosshairAxis) el.classList.add('is-crosshair-axis');
      if (isStdPeer) el.classList.add('is-peer');
      if (isVarPeer) el.classList.add('is-variant-peer');
      if (puzzle.variant === 'antiknight' && isVarPeer) el.classList.add('is-knight-peer');
      if (puzzle.variant === 'antiking' && isVarPeer) el.classList.add('is-king-peer');
      if (puzzle.variant === 'windoku' && getWindokuWindowIndex(i) >= 0) el.classList.add('in-window');
      if (isSameVal) el.classList.add('is-same-digit');
      if (isHintEv) el.classList.add('is-hint-evidence');
      if (isHintTarget) el.classList.add('is-hint-target');
      if (isPinned) el.classList.add('is-pinned-cell');
      if (isFocused) el.classList.add('is-selected');
      if (isError) el.classList.add('is-error');
      if (isFoggedCell) el.classList.add('is-fogged');
      if (justClearedFog || hadFogClearAnim) el.classList.add('is-fog-clearing');
      if (justClearedFog) {
        window.setTimeout(() => el.classList.remove('is-fog-clearing'), 520);
      }

      if (colorVis.singleId >= 1 && colorVis.singleId <= 9) {
        el.classList.add(`tint-${colorVis.singleId}`);
        el.style.backgroundImage = '';
      } else if (colorVis.bgImage) {
        el.classList.add('has-multi-tint');
        el.style.backgroundImage = colorVis.bgImage;
      } else {
        el.style.backgroundImage = '';
      }

      const cornerEl = el.children[0] as HTMLElement;
      const centerEl = el.children[1] as HTMLElement;
      const valEl = el.children[2] as HTMLElement;

      if (val > 0) {
        valEl.textContent = formatSymbol(val);
        cornerEl.innerHTML = '';
        centerEl.innerHTML = '';
      } else {
        valEl.textContent = '';

        // Compute bitmask of peer filled digits so conflicting candidates highlight in RED without being erased!
        let peerFilledMask = 0;
        if (errorCheckMode !== 'off' && (centerNotes[i] !== 0 || cornerNotes[i] !== 0)) {
          const peers = ctx.peers[i];
          for (let p = 0; p < peers.length; p++) {
            const pv = values[peers[p]];
            if (pv > 0) peerFilledMask |= 1 << pv;
          }
        }

        const cMask = centerNotes[i];
        if (cMask !== 0) {
          let html = '';
          for (let d = 1; d <= maxD; d++) {
            const bit = 1 << d;
            const has = (cMask & bit) !== 0;
            const isConflict = has && (peerFilledMask & bit) !== 0;
            const hit = has && activeDigitSet.has(d);
            const cls = `cn${isConflict ? ' conflict' : hit ? ' hit' : ''}`;
            html += `<span class="${cls}">${has ? formatSymbol(d) : ''}</span>`;
          }
          centerEl.innerHTML = html;
        } else if (centerEl.innerHTML !== '') {
          centerEl.innerHTML = '';
        }

        const sMask = cornerNotes[i];
        if (sMask !== 0) {
          const digits: number[] = [];
          for (let d = 1; d <= maxD; d++) {
            if (sMask & (1 << d)) digits.push(d);
          }
          cornerEl.innerHTML = digits
            .map((d) => {
              const isConflict = (peerFilledMask & (1 << d)) !== 0;
              const hit = activeDigitSet.has(d);
              return `<span class="sn${isConflict ? ' conflict' : hit ? ' hit' : ''}">${formatSymbol(d)}</span>`;
            })
            .join('');
        } else if (cornerEl.innerHTML !== '') {
          cornerEl.innerHTML = '';
        }
      }
    }

    if (isFog && fogRev) {
      this.prevFogRevealed = fogRev;
    }
  }

  /**
   * Renders a unified, seamless atmospheric silver-cloud mist bank for Fog of War ('fog').
   * Merges adjacent fogged cells with zero internal gridlines and zero per-cell brown pillows!
   */
  private renderFogLayer(
    isFog: boolean,
    fogRev: Uint8Array | null,
    prevRev: Uint8Array | null,
    values: readonly number[],
    n: number,
    errorCheckMode: ErrorCheckMode
  ): void {
    this.fogSvg.innerHTML = '';
    if (!isFog || !fogRev) return;

    const viewSize = n * 100;
    let hasFog = false;
    for (let i = 0; i < fogRev.length; i++) {
      if (fogRev[i] === 0) {
        hasFog = true;
        break;
      }
    }

    const defs = svgEl('defs', {});
    const clip = svgEl('clipPath', { id: 'omni-fog-union-clip' });

    if (hasFog) {
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (fogRev[r * n + c] !== 0) continue;
          // 1.5px overlap seamlessly erases internal gridlines between adjacent fogged cells
          const x = c === 0 ? 0 : c * 100 - 1.5;
          const y = r === 0 ? 0 : r * 100 - 1.5;
          const w = 100 + (c === 0 ? 1.5 : c === n - 1 ? 1.5 : 3);
          const h = 100 + (r === 0 ? 1.5 : r === n - 1 ? 1.5 : 3);
          clip.appendChild(svgEl('rect', { x, y, width: w, height: h }));
        }
      }

      const gradLight = svgEl('radialGradient', { id: 'omni-fog-puff-light', cx: '50%', cy: '50%', r: '50%' });
      gradLight.appendChild(svgEl('stop', { offset: '0%', class: 'svg-fog-stop-light-0' }));
      gradLight.appendChild(svgEl('stop', { offset: '52%', class: 'svg-fog-stop-light-1' }));
      gradLight.appendChild(svgEl('stop', { offset: '100%', class: 'svg-fog-stop-light-2' }));

      const gradDeep = svgEl('radialGradient', { id: 'omni-fog-puff-deep', cx: '50%', cy: '50%', r: '50%' });
      gradDeep.appendChild(svgEl('stop', { offset: '0%', class: 'svg-fog-stop-deep-0' }));
      gradDeep.appendChild(svgEl('stop', { offset: '55%', class: 'svg-fog-stop-deep-1' }));
      gradDeep.appendChild(svgEl('stop', { offset: '100%', class: 'svg-fog-stop-deep-2' }));

      defs.appendChild(clip);
      defs.appendChild(gradLight);
      defs.appendChild(gradDeep);
      this.fogSvg.appendChild(defs);

      // Unified velvety cloud layer clipped strictly to the union of fogged cells
      const cloudGroup = svgEl('g', { 'clip-path': 'url(#omni-fog-union-clip)' });
      cloudGroup.appendChild(
        svgEl('rect', { x: 0, y: 0, width: viewSize, height: viewSize, class: 'svg-fog-sheet' })
      );

      // Broad multi-cell organic atmospheric cloud wisps spanning smoothly across the unified bank
      const puffs: Array<{ cx: number; cy: number; rx: number; ry: number; deep?: boolean }> = [
        { cx: 140, cy: 130, rx: 280, ry: 210 },
        { cx: 480, cy: 210, rx: 330, ry: 240, deep: true },
        { cx: 760, cy: 160, rx: 280, ry: 220 },
        { cx: 240, cy: 460, rx: 320, ry: 240, deep: true },
        { cx: 590, cy: 520, rx: 350, ry: 260 },
        { cx: 160, cy: 760, rx: 300, ry: 230 },
        { cx: 740, cy: 740, rx: 310, ry: 240, deep: true },
        { cx: 430, cy: 820, rx: 290, ry: 210 },
      ];
      for (const p of puffs) {
        cloudGroup.appendChild(
          svgEl('ellipse', {
            cx: p.cx,
            cy: p.cy,
            rx: p.rx,
            ry: p.ry,
            fill: p.deep ? 'url(#omni-fog-puff-deep)' : 'url(#omni-fog-puff-light)',
          })
        );
      }

      // Soft feathered silver-mist rim strictly clipped inside fog edges touching revealed cells
      const rimGroup = svgEl('g', { class: 'svg-fog-rim-group' });
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (fogRev[r * n + c] !== 0) continue;
          const x = c * 100;
          const y = r * 100;
          if (r > 0 && fogRev[(r - 1) * n + c] === 1) {
            rimGroup.appendChild(svgEl('line', { x1: x, y1: y + 2, x2: x + 100, y2: y + 2, class: 'svg-fog-rim' }));
          }
          if (r + 1 < n && fogRev[(r + 1) * n + c] === 1) {
            rimGroup.appendChild(svgEl('line', { x1: x, y1: y + 98, x2: x + 100, y2: y + 98, class: 'svg-fog-rim' }));
          }
          if (c > 0 && fogRev[r * n + (c - 1)] === 1) {
            rimGroup.appendChild(svgEl('line', { x1: x + 2, y1: y, x2: x + 2, y2: y + 100, class: 'svg-fog-rim' }));
          }
          if (c + 1 < n && fogRev[r * n + (c + 1)] === 1) {
            rimGroup.appendChild(svgEl('line', { x1: x + 98, y1: y, x2: x + 98, y2: y + 100, class: 'svg-fog-rim' }));
          }
        }
      }
      cloudGroup.appendChild(rimGroup);
      this.fogSvg.appendChild(cloudGroup);

      // If player typed a wrong digit directly inside a fogged cell, render it cleanly above mist so they can see & erase it
      for (let i = 0; i < fogRev.length; i++) {
        if (fogRev[i] === 0 && values[i] > 0) {
          const r = Math.floor(i / n);
          const c = i % n;
          const txt = svgEl('text', {
            x: c * 100 + 50,
            y: r * 100 + 68,
            'text-anchor': 'middle',
            class: `svg-fog-typed-digit${errorCheckMode !== 'off' ? ' is-err' : ''}`,
          });
          txt.textContent = formatSymbol(values[i]);
          this.fogSvg.appendChild(txt);
        }
      }
    }

    // Smooth dissolve overlay tiles for cells that just cleared on this render
    if (prevRev) {
      for (let i = 0; i < fogRev.length; i++) {
        if (prevRev[i] === 0 && fogRev[i] === 1) {
          const r = Math.floor(i / n);
          const c = i % n;
          const tile = svgEl('rect', {
            x: c * 100,
            y: r * 100,
            width: 100,
            height: 100,
            class: 'svg-fog-dissolve-tile',
          });
          this.fogSvg.appendChild(tile);
        }
      }
    }
  }
}
