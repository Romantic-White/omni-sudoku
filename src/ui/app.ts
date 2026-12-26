import type {
  BoardSnapshot,
  CellMark,
  ChainLink,
  Difficulty,
  DrawInkColor,
  DrawToolId,
  EdgeWall,
  EntryMode,
  ErrorCheckMode,
  GameSession,
  HintResult,
  PersistedStore,
  QuickMarkSymbol,
  RecordEntry,
  ThemeId,
  ToolPanelId,
  VariantId,
} from '../core/types.ts';
import {
  APP_AUTHOR,
  APP_VERSION,
  DIFFICULTIES,
  DIFFICULTY_MAP,
  getDailyChallengeSpec,
  getTodayDateString,
  VARIANT_MAP,
  VARIANTS,
} from '../core/variants.ts';
import { generatePuzzle } from '../core/generator.ts';
import {
  compileContext,
  findRuleConflicts,
  getLegalMask,
  popcount,
  validateCompletedBoard,
} from '../core/solver.ts';
import { getKillerCombinations } from '../core/killerCombos.ts';
import { findTeachingHint } from '../core/hintEngine.ts';
import {
  addCompletionRecord,
  ALL_TOOL_PANEL_IDS,
  createDefaultToolPanels,
  createFreshSession,
  getTopRecords,
  loadStore,
  normalizeSessionNotes,
  saveStore,
} from '../data/storage.ts';
import {
  exportSaveCode,
  exportSaveJson,
  parseSaveCode,
  parseSaveJson,
  type ParseSaveResult,
} from '../data/transfer.ts';
import { soundEngine } from '../utils/audio.ts';
import { formatDuration, renderRecordPosterDataUrl } from '../utils/poster.ts';
import { BoardRenderer, type ActiveMarginNote } from './boardRenderer.ts';
import { ModalManager } from './modals.ts';

const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] as const;
const MAX_MARGIN_NOTE_LEN = 18;

const CELL_SWATCHES = [
  { id: 1, name: '天青蓝' },
  { id: 2, name: '丁香紫' },
  { id: 3, name: '浅绯粉' },
  { id: 4, name: '青竹绿' },
  { id: 5, name: '暖沙棕' },
  { id: 6, name: '珊瑚橘' },
  { id: 7, name: '嫩芽绿' },
  { id: 8, name: '奶油黄' },
  { id: 9, name: '雾雅灰' },
] as const;

const CAND_SWATCHES = [
  { id: 1, name: '朱红' },
  { id: 2, name: '钴蓝' },
  { id: 3, name: '翠绿' },
  { id: 4, name: '琥珀' },
  { id: 5, name: '紫罗兰' },
  { id: 6, name: '湖青' },
  { id: 7, name: '玫粉' },
  { id: 8, name: '深褐' },
] as const;

const INK_COLORS: ReadonlyArray<{ id: DrawInkColor; name: string }> = [
  { id: 'red', name: '朱砂红' },
  { id: 'blue', name: '钴蓝' },
  { id: 'green', name: '翠绿' },
  { id: 'amber', name: '琥珀金' },
];

const DRAW_TOOLS: ReadonlyArray<{ id: DrawToolId; icon: string; label: string }> = [
  { id: 'solid-arrow', icon: '→', label: '实箭' },
  { id: 'dashed-arrow', icon: '⇢', label: '虚箭' },
  { id: 'solid-link', icon: '—', label: '强链' },
  { id: 'dashed-link', icon: '---', label: '弱链' },
  { id: 'edge-wall', icon: '┃', label: '格边墙' },
];

const QUICK_MARKS: ReadonlyArray<{ id: QuickMarkSymbol; icon: string; label: string }> = [
  { id: 'circle', icon: '○', label: '圆圈' },
  { id: 'cross', icon: '×', label: '叉号' },
  { id: 'box', icon: '□', label: '方框' },
  { id: 'diamond', icon: '◇', label: '菱形' },
  { id: 'slash', icon: '/', label: '斜杠' },
  { id: 'star', icon: '★', label: '星标' },
];

const SHIFT_SYMBOL_TO_DIGIT: Record<string, number> = {
  '!': 1,
  '@': 2,
  '#': 3,
  '$': 4,
  '%': 5,
  '^': 6,
  '&': 7,
  '*': 8,
  '(': 9,
};

function parseDigitFromKeyboardEvent(e: KeyboardEvent): number {
  const code = e.code || '';
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  if (m) return Number(m[1]);
  if (e.key >= '1' && e.key <= '9') return Number(e.key);
  if (e.key in SHIFT_SYMBOL_TO_DIGIT) return SHIFT_SYMBOL_TO_DIGIT[e.key];
  return 0;
}

function isZeroKey(e: KeyboardEvent): boolean {
  return e.code === 'Digit0' || e.code === 'Numpad0' || e.key === '0';
}

function safeDiffName(diff: Difficulty): string {
  return DIFFICULTY_MAP[diff]?.name ?? '进阶';
}

function cloneKillerEliminated(
  src: Record<number, string[]>
): Record<number, string[]> {
  const out: Record<number, string[]> = {};
  for (const [k, v] of Object.entries(src)) {
    out[Number(k)] = v.slice();
  }
  return out;
}

function cloneCellMarks(src: Record<number, CellMark>): Record<number, CellMark> {
  const out: Record<number, CellMark> = {};
  for (const [k, v] of Object.entries(src)) {
    out[Number(k)] = { symbol: v.symbol, color: v.color };
  }
  return out;
}

function captureSnapshot(session: GameSession): BoardSnapshot {
  return {
    values: session.values.slice(),
    centerNotes: session.centerNotes.slice(),
    cornerNotes: session.cornerNotes.slice(),
    colors: session.colors.slice(),
    candidateColors: { ...session.candidateColors },
    links: session.links.map((l) => ({ ...l })),
    edgeWalls: session.edgeWalls.map((w) => ({ ...w })),
    cellMarks: cloneCellMarks(session.cellMarks),
    killerEliminated: cloneKillerEliminated(session.killerEliminated),
  };
}

function applySnapshot(session: GameSession, snap: BoardSnapshot): void {
  session.values = snap.values.slice();
  session.centerNotes = snap.centerNotes.slice();
  session.cornerNotes = snap.cornerNotes.slice();
  session.colors = snap.colors.slice();
  session.candidateColors = snap.candidateColors ? { ...snap.candidateColors } : {};
  session.links = snap.links ? snap.links.map((l) => ({ ...l })) : [];
  session.edgeWalls = snap.edgeWalls ? snap.edgeWalls.map((w) => ({ ...w })) : [];
  session.cellMarks = snap.cellMarks ? cloneCellMarks(snap.cellMarks) : {};
  session.killerEliminated = snap.killerEliminated
    ? cloneKillerEliminated(snap.killerEliminated)
    : {};
}

function hasSessionProgress(session: GameSession): boolean {
  if (session.completed) return false;
  if (session.elapsedSeconds > 3) return true;
  for (let i = 0; i < session.values.length; i++) {
    if (session.puzzle.givens[i] === 0 && session.values[i] !== 0) return true;
    if (session.centerNotes[i] !== 0 || session.cornerNotes[i] !== 0 || session.colors[i] !== 0) {
      return true;
    }
  }
  if (
    session.rowNotes?.some((s) => s.length > 0) ||
    session.colNotes?.some((s) => s.length > 0) ||
    session.links.length > 0 ||
    session.edgeWalls.length > 0 ||
    Object.keys(session.cellMarks).length > 0 ||
    Object.keys(session.candidateColors).length > 0
  ) {
    return true;
  }
  return false;
}

export class OmniSudokuApp {
  private root: HTMLElement;
  private store: PersistedStore;
  private modals: ModalManager;
  private boardRenderer!: BoardRenderer;

  private isDailyMode = false;
  private session!: GameSession;
  private selectedCell = -1;
  private selectedCells = new Set<number>();
  private multiSelectMode = false;
  private activeMarginNote: ActiveMarginNote | null = null;
  private lockedDigit = 1;
  private entryMode: EntryMode = 'value';
  private activeCellColor = 1;
  private activeCandColor = 1;
  private activeDrawTool: DrawToolId | null = null;
  private activeDrawColor: DrawInkColor = 'blue';
  private activeMarkColor: DrawInkColor = 'blue';
  private highlightedDigits = new Set<number>();
  private highlightBivalue = false;
  private calc45Target: number | 'auto' = 'auto';
  private calc45Custom = '';
  private calc45Eliminated = new Set<string>();
  private activeHint: HintResult | null = null;
  private paused = false;
  private timerHandle: number | null = null;

  private variantMenuOpen = false;
  private dragPaintValue: number | null = null;
  private dragAddMulti = false;
  private edgeWallDragAdd = true;

  // Cached DOM references
  private dropdownWrapEl!: HTMLElement;
  private dropdownTriggerEl!: HTMLButtonElement;
  private dropdownPanelEl!: HTMLElement;
  private statusTimerEl!: HTMLElement;
  private mobileTimerEl!: HTMLElement;
  private mobileVariantBtnEl!: HTMLButtonElement;
  private ruleStripEl!: HTMLElement;
  private statusBadgeEl!: HTMLElement;
  private rightWorkbenchEl!: HTMLElement;
  private numpadMobileEl!: HTMLElement;
  private modeSwitchMobileEl!: HTMLElement;
  private directionBtnMobileEl!: HTMLButtonElement;
  private multiBtnMobileEl!: HTMLButtonElement;
  private toolRowMobileEl!: HTMLElement;
  private contextStripMobileEl!: HTMLElement;
  private pauseBtnDesktopEl!: HTMLButtonElement;
  private pauseBtnMobileEl!: HTMLButtonElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.store = loadStore();
    soundEngine.setEnabled(this.store.preferences.soundEnabled);
    this.modals = new ModalManager(document.body);

    this.applyAppearance();
    this.buildShell();
    this.loadOrStartVariant(
      this.store.preferences.lastVariant,
      this.store.preferences.lastDifficulty,
      false
    );
    this.bindKeyboard();
    this.bindGlobalClickClose();
    this.startTimer();
  }

  private applyAppearance(): void {
    document.documentElement.dataset.theme = this.store.preferences.theme;
    document.documentElement.classList.toggle('large-font', this.store.preferences.largeFont);
    const themeColorMap: Record<ThemeId, string> = {
      paper: '#F3ECE0',
      bamboo: '#E7F0E9',
      night: '#14181C',
    };
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', themeColorMap[this.store.preferences.theme]);
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="omni-shell">
        <!-- Unified Desktop Studio Top Bar (>= 960px) -->
        <header class="desktop-topbar">
          <div class="topbar-left">
            <div class="brand-inline">
              <span class="brand-seal sm">象</span>
              <div class="brand-text-col">
                <span class="brand-title sm">万象数独</span>
                <span class="brand-sub sm">${APP_VERSION} · ${APP_AUTHOR}</span>
              </div>
            </div>

            <div class="variant-dropdown-wrap" id="variant-dropdown-wrap">
              <button type="button" class="variant-dropdown-trigger" id="variant-dropdown-trigger" aria-haspopup="true" aria-expanded="false">
                <span class="vdt-icon">⊞</span>
                <span class="vdt-name">经典数独</span>
                <span class="vdt-diff">进阶级</span>
                <span class="vdt-caret">切换数独 ▾</span>
              </button>
              <div class="variant-dropdown-panel" id="variant-dropdown-panel" role="menu"></div>
            </div>

            <button type="button" class="omni-pill-btn subtle" id="stage-rule-btn">规则</button>
          </div>

          <div class="topbar-right">
            <div class="timer-pill">
              <span class="timer-display" id="desktop-timer">00:00</span>
              <button type="button" class="omni-icon-btn xs" id="desktop-pause-btn" aria-label="暂停或继续">⏸</button>
            </div>
            <button type="button" class="omni-pill-btn" id="desktop-new-btn">新开</button>
            <button type="button" class="omni-pill-btn" id="desktop-restart-btn">重开</button>
            <button type="button" class="omni-pill-btn" id="desktop-theme-btn">主题</button>
            <button type="button" class="omni-pill-btn" id="desktop-rank-btn">极速榜</button>
            <button type="button" class="omni-pill-btn" id="desktop-save-btn">存档</button>
            <button type="button" class="omni-pill-btn" id="desktop-settings-btn">设置</button>
          </div>
        </header>

        <!-- Mobile Top Bar (< 960px) -->
        <header class="mobile-topbar">
          <button type="button" class="mobile-variant-trigger" id="mobile-variant-btn">
            <span class="mvt-name">经典数独</span>
            <span class="mvt-diff">进阶</span>
            <span class="mvt-caret">▾</span>
          </button>
          <div class="mobile-timer-wrap">
            <span class="timer-display" id="mobile-timer">00:00</span>
            <button type="button" class="omni-icon-btn sm" id="mobile-pause-btn" aria-label="暂停或继续">⏸</button>
          </div>
          <div class="mobile-top-actions">
            <button type="button" class="omni-icon-btn sm" id="mobile-rank-btn" aria-label="极速记录榜">🏆</button>
            <button type="button" class="omni-icon-btn sm" id="mobile-save-btn" aria-label="存档管理">⇄</button>
            <button type="button" class="omni-icon-btn sm" id="mobile-settings-btn" aria-label="偏好设置">⚙</button>
          </div>
        </header>

        <!-- Focused 2-Column Desktop Studio (Center Giant Board + Right Modular Collapsible Workbench) -->
        <div class="workspace-layout">
          <main class="center-stage">
            <div class="board-frame-wrap">
              <div id="board-mount"></div>
            </div>

            <div class="stage-footer-row">
              <div class="stage-rule-strip" id="stage-rule-strip"></div>
              <div class="multi-select-badge" id="multi-select-badge"></div>
            </div>

            <!-- Mobile Contextual Strip (Hint / Draw / Margin / Killer) -->
            <div class="mobile-context-strip" id="mobile-context-strip"></div>
          </main>

          <!-- Modular Collapsible Pro Workbench (internal scroll, never crushes the square board) -->
          <aside class="right-panel" id="right-workbench"></aside>
        </div>

        <!-- Mobile Bottom Dock (< 960px) -->
        <section class="mobile-dock">
          <div class="mobile-mode-row">
            <button type="button" class="direction-toggle compact" id="mobile-dir-btn"></button>
            <button type="button" class="multi-toggle-btn compact" id="mobile-multi-btn" aria-pressed="false">☐多选</button>
            <div class="entry-mode-tabs compact" id="mobile-entry-modes"></div>
          </div>
          <div class="mobile-tool-row" id="mobile-tool-row"></div>
          <div class="mobile-numpad" id="mobile-numpad"></div>
        </section>
      </div>
    `;

    // Bind DOM refs
    this.dropdownWrapEl = this.q('#variant-dropdown-wrap');
    this.dropdownTriggerEl = this.q('#variant-dropdown-trigger') as HTMLButtonElement;
    this.dropdownPanelEl = this.q('#variant-dropdown-panel');
    this.statusTimerEl = this.q('#desktop-timer');
    this.mobileTimerEl = this.q('#mobile-timer');
    this.mobileVariantBtnEl = this.q('#mobile-variant-btn') as HTMLButtonElement;
    this.ruleStripEl = this.q('#stage-rule-strip');
    this.statusBadgeEl = this.q('#multi-select-badge');
    this.rightWorkbenchEl = this.q('#right-workbench');
    this.numpadMobileEl = this.q('#mobile-numpad');
    this.modeSwitchMobileEl = this.q('#mobile-entry-modes');
    this.directionBtnMobileEl = this.q('#mobile-dir-btn') as HTMLButtonElement;
    this.multiBtnMobileEl = this.q('#mobile-multi-btn') as HTMLButtonElement;
    this.toolRowMobileEl = this.q('#mobile-tool-row');
    this.contextStripMobileEl = this.q('#mobile-context-strip');
    this.pauseBtnDesktopEl = this.q('#desktop-pause-btn') as HTMLButtonElement;
    this.pauseBtnMobileEl = this.q('#mobile-pause-btn') as HTMLButtonElement;

    const boardMount = this.q('#board-mount');
    this.boardRenderer = new BoardRenderer(boardMount, {
      onCellPointerDown: (cellIdx, ev) => this.handleCellPointerDown(cellIdx, ev),
      onCellPointerEnter: (cellIdx) => this.handleCellPointerEnter(cellIdx),
      onRowRulerClick: (r) => this.selectWholeRow(r),
      onColRulerClick: (c) => this.selectWholeCol(c),
      onCornerRulerClick: () => this.clearMultiSelection(true),
      onMarginNoteClick: (axis, idx) => this.focusMarginNote(axis, idx),
      onClearAllMarginNotes: () => this.clearAllMarginNotes(),
      onChainLinkCreate: (from, to) => this.toggleChainLink(from, to),
      onEdgeWallAction: (a, b, isStart) => this.handleEdgeWallAction(a, b, isStart),
    });
    this.boardRenderer.onResumeClick(() => this.togglePause(false));

    this.dropdownTriggerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleVariantMenu();
    });

    this.q('#desktop-new-btn').addEventListener('click', () => {
      void this.promptNewGame(this.session.puzzle.variant, this.session.puzzle.difficulty);
    });
    this.q('#desktop-restart-btn').addEventListener('click', () => void this.promptRestartCurrent());
    this.q('#stage-rule-btn').addEventListener('click', () => this.openRuleModal());
    this.q('#desktop-theme-btn').addEventListener('click', () => this.cycleTheme());
    this.q('#desktop-rank-btn').addEventListener('click', () => this.openLeaderboardModal());
    this.q('#desktop-save-btn').addEventListener('click', () => this.openSaveTransferModal());
    this.q('#desktop-settings-btn').addEventListener('click', () => this.openSettingsModal());

    this.mobileVariantBtnEl.addEventListener('click', () => this.openVariantDrawerModal());
    this.q('#mobile-rank-btn').addEventListener('click', () => this.openLeaderboardModal());
    this.q('#mobile-save-btn').addEventListener('click', () => this.openSaveTransferModal());
    this.q('#mobile-settings-btn').addEventListener('click', () => this.openSettingsModal());

    this.pauseBtnDesktopEl.addEventListener('click', () => this.togglePause());
    this.pauseBtnMobileEl.addEventListener('click', () => this.togglePause());

    this.directionBtnMobileEl.addEventListener('click', () => this.toggleInputDirection());
    this.multiBtnMobileEl.addEventListener('click', () => this.toggleMultiSelectMode());
  }

  private bindGlobalClickClose(): void {
    window.addEventListener('pointerdown', (e) => {
      if (this.variantMenuOpen && !this.dropdownWrapEl.contains(e.target as Node)) {
        this.toggleVariantMenu(false);
      }
    });
    window.addEventListener('pointerup', () => {
      this.dragPaintValue = null;
      this.dragAddMulti = false;
    });
  }

  private toggleVariantMenu(force?: boolean): void {
    const next = force !== undefined ? force : !this.variantMenuOpen;
    this.variantMenuOpen = next;
    this.dropdownPanelEl.classList.toggle('open', next);
    this.dropdownTriggerEl.classList.toggle('open', next);
    this.dropdownTriggerEl.setAttribute('aria-expanded', String(next));
    if (next) this.renderVariantDropdownPanel();
  }

  private q(selector: string): HTMLElement {
    const el = this.root.querySelector(selector);
    if (!el) throw new Error(`Missing DOM element: ${selector}`);
    return el as HTMLElement;
  }

  private persist(): void {
    this.session.updatedAt = Date.now();
    if (this.isDailyMode) {
      this.store.dailySession = this.session;
    } else {
      this.store.sessions[this.session.puzzle.variant] = this.session;
    }
    saveStore(this.store);
  }

  // ==================== TOOL PANEL PRESETS & COLLAPSE ====================

  private setPanelPreset(preset: 'minimal' | 'expanded'): void {
    if (preset === 'minimal') {
      this.store.preferences.toolPanels = createDefaultToolPanels();
    } else {
      const next = { ...this.store.preferences.toolPanels };
      for (const id of ALL_TOOL_PANEL_IDS) next[id] = true;
      this.store.preferences.toolPanels = next;
    }
    saveStore(this.store);
    soundEngine.tap();
    this.renderWorkbench();
  }

  private toggleToolPanel(id: ToolPanelId): void {
    this.store.preferences.toolPanels[id] = !this.store.preferences.toolPanels[id];
    saveStore(this.store);
    soundEngine.tap();
    this.renderWorkbench();
  }

  // ==================== SELECTION & MODES ====================

  private setSingleSelection(cellIdx: number): void {
    this.activeMarginNote = null;
    this.selectedCell = cellIdx;
    this.selectedCells.clear();
    if (cellIdx >= 0) this.selectedCells.add(cellIdx);
  }

  private toggleMultiSelectMode(force?: boolean): void {
    const next = force !== undefined ? force : !this.multiSelectMode;
    this.multiSelectMode = next;
    if (next) {
      this.activeMarginNote = null;
      this.activeDrawTool = null;
      if (this.selectedCell >= 0) this.selectedCells.add(this.selectedCell);
    }
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusBadge();
    if (next) {
      this.modals.toast('多选模式已开启：逐个点选/拖选格子，连续按数字批量记候选不丢失选中', 'info', 2200);
    }
  }

  private clearMultiSelection(alsoExitMode: boolean = false): void {
    this.activeMarginNote = null;
    if (alsoExitMode) this.multiSelectMode = false;
    const anchor = this.selectedCell >= 0 ? this.selectedCell : 0;
    this.setSingleSelection(anchor);
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusBadge();
  }

  private selectWholeRow(r: number): void {
    if (this.paused) return;
    this.activeMarginNote = null;
    this.activeDrawTool = null;
    const n = this.session.puzzle.size;
    this.selectedCells.clear();
    for (let c = 0; c < n; c++) this.selectedCells.add(r * n + c);
    this.selectedCell = r * n;
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderStatusBadge();
  }

  private selectWholeCol(c: number): void {
    if (this.paused) return;
    this.activeMarginNote = null;
    this.activeDrawTool = null;
    const n = this.session.puzzle.size;
    this.selectedCells.clear();
    for (let r = 0; r < n; r++) this.selectedCells.add(r * n + c);
    this.selectedCell = c;
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderStatusBadge();
  }

  private setDrawTool(tool: DrawToolId | null): void {
    this.activeDrawTool = this.activeDrawTool === tool ? null : tool;
    if (this.activeDrawTool) {
      this.activeMarginNote = null;
    }
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderStatusBadge();
    this.renderMobileContextStrip();
  }

  // ==================== CHAINS, ARROWS, EDGE WALLS & QUICK MARKS ====================

  private toggleChainLink(from: number, to: number): void {
    if (this.paused || !this.activeDrawTool || this.activeDrawTool === 'edge-wall') return;
    const kind = this.activeDrawTool;
    const color = this.activeDrawColor;

    this.pushUndo();
    const isUndirected = kind === 'solid-link' || kind === 'dashed-link';
    const existingIdx = this.session.links.findIndex((l) => {
      if (l.kind !== kind) return false;
      if (l.from === from && l.to === to) return true;
      if (isUndirected && l.from === to && l.to === from) return true;
      return false;
    });

    if (existingIdx >= 0) {
      this.session.links.splice(existingIdx, 1);
      soundEngine.erase();
    } else {
      const link: ChainLink = { kind, from, to, color };
      this.session.links.push(link);
      soundEngine.note();
    }

    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
  }

  private handleEdgeWallAction(aRaw: number, bRaw: number, isStart: boolean): void {
    if (this.paused || this.activeDrawTool !== 'edge-wall') return;
    const a = Math.min(aRaw, bRaw);
    const b = Math.max(aRaw, bRaw);
    const existingIdx = this.session.edgeWalls.findIndex((w) => w.a === a && w.b === b);

    if (isStart) {
      this.edgeWallDragAdd = existingIdx < 0;
      this.pushUndo();
    }

    if (this.edgeWallDragAdd) {
      if (existingIdx < 0) {
        const wall: EdgeWall = { a, b, color: this.activeDrawColor };
        this.session.edgeWalls.push(wall);
        soundEngine.note();
      } else {
        this.session.edgeWalls[existingIdx].color = this.activeDrawColor;
      }
    } else if (existingIdx >= 0) {
      this.session.edgeWalls.splice(existingIdx, 1);
      soundEngine.erase();
    }

    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
  }

  private clearAllDrawingAnnotations(): void {
    if (this.session.links.length === 0 && this.session.edgeWalls.length === 0) return;
    this.pushUndo();
    this.session.links = [];
    this.session.edgeWalls = [];
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.modals.toast('已清空全部画链与格边墙', 'info', 1600);
  }

  private stampQuickMark(symbol: QuickMarkSymbol): void {
    if (this.paused) return;
    const targets = this.getTargetCells();
    if (targets.length === 0) return;
    this.pushUndo();
    const allSame = targets.every((idx) => {
      const m = this.session.cellMarks[idx];
      return m && m.symbol === symbol && m.color === this.activeMarkColor;
    });
    for (const idx of targets) {
      if (allSame) {
        delete this.session.cellMarks[idx];
      } else {
        this.session.cellMarks[idx] = { symbol, color: this.activeMarkColor };
      }
    }
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
  }

  private clearSelectedQuickMarks(): void {
    const targets = this.getTargetCells();
    if (!targets.some((idx) => this.session.cellMarks[idx])) return;
    this.pushUndo();
    for (const idx of targets) delete this.session.cellMarks[idx];
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
  }

  private clearAllQuickMarks(): void {
    if (Object.keys(this.session.cellMarks).length === 0) return;
    this.pushUndo();
    this.session.cellMarks = {};
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.modals.toast('已清空全盘符号标记', 'info', 1500);
  }

  // ==================== INDIVIDUAL CANDIDATE COLORING ====================

  private applyCandidateColorToSelection(digit: number, colorId: number): void {
    if (this.paused) return;
    const targets = this.getTargetCells().filter((idx) => {
      if (this.session.values[idx] !== 0) return false;
      const bit = 1 << digit;
      return (this.session.centerNotes[idx] & bit) !== 0 || (this.session.cornerNotes[idx] & bit) !== 0;
    });
    if (targets.length === 0) {
      this.modals.toast(`选中格尚未包含候选数 ${digit}，请先记入候选数`, 'info', 1700);
      return;
    }

    this.pushUndo();
    const allSame = targets.every((idx) => this.session.candidateColors[`${idx}:${digit}`] === colorId);
    for (const idx of targets) {
      const key = `${idx}:${digit}`;
      if (allSame || colorId === 0) {
        delete this.session.candidateColors[key];
      } else {
        this.session.candidateColors[key] = colorId;
      }
    }
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
  }

  private clearCandidateColors(scope: 'selected' | 'all'): void {
    if (Object.keys(this.session.candidateColors).length === 0) return;
    if (scope === 'all') {
      this.pushUndo();
      this.session.candidateColors = {};
      soundEngine.erase();
      this.persist();
      this.renderBoard();
      this.renderWorkbench();
      this.modals.toast('已清空全盘候选数涂色', 'info', 1500);
      return;
    }
    const targetSet = new Set(this.getTargetCells());
    const keysToDel = Object.keys(this.session.candidateColors).filter((k) => {
      const idx = Number(k.split(':')[0]);
      return targetSet.has(idx);
    });
    if (keysToDel.length === 0) return;
    this.pushUndo();
    for (const k of keysToDel) delete this.session.candidateColors[k];
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
  }

  // ==================== DIRECT-EDITABLE MARGIN NOTE CELLS ====================

  private focusMarginNote(axis: 'row' | 'col', index: number): void {
    if (this.paused) return;
    if (this.variantMenuOpen) this.toggleVariantMenu(false);
    this.activeDrawTool = null;
    this.activeMarginNote = { axis, index };
    soundEngine.tap();
    this.renderBoard();
    this.renderStatusBadge();
    this.renderMobileContextStrip();
  }

  private exitMarginNote(): void {
    if (!this.activeMarginNote) return;
    this.activeMarginNote = null;
    soundEngine.tap();
    this.renderBoard();
    this.renderStatusBadge();
    this.renderMobileContextStrip();
  }

  private appendToActiveMarginNote(ch: string): void {
    if (!this.activeMarginNote) return;
    const { axis, index } = this.activeMarginNote;
    const arr = axis === 'row' ? this.session.rowNotes : this.session.colNotes;
    const cur = arr[index] ?? '';
    if (cur.length >= MAX_MARGIN_NOTE_LEN) return;
    arr[index] = cur + ch;
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderStatusBadge();
    this.renderMobileContextStrip();
  }

  private backspaceActiveMarginNote(clearWhole: boolean = false): void {
    if (!this.activeMarginNote) return;
    const { axis, index } = this.activeMarginNote;
    const arr = axis === 'row' ? this.session.rowNotes : this.session.colNotes;
    const cur = arr[index] ?? '';
    if (cur.length === 0) return;
    arr[index] = clearWhole ? '' : cur.slice(0, -1);
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderStatusBadge();
    this.renderMobileContextStrip();
  }

  private writeValueToMarginNote(text: string): void {
    const n = this.session.puzzle.size;
    let axis: 'row' | 'col' = 'row';
    let index = 0;
    if (this.activeMarginNote) {
      axis = this.activeMarginNote.axis;
      index = this.activeMarginNote.index;
    } else if (this.selectedCell >= 0) {
      // If selection spans a single column, write to that column's margin note; else row's margin note
      const rows = new Set<number>();
      const cols = new Set<number>();
      for (const idx of this.getTargetCells()) {
        rows.add(Math.floor(idx / n));
        cols.add(idx % n);
      }
      if (cols.size === 1 && rows.size > 1) {
        axis = 'col';
        index = Array.from(cols)[0];
      } else {
        axis = 'row';
        index = Math.floor(this.selectedCell / n);
      }
    }
    const arr = axis === 'row' ? this.session.rowNotes : this.session.colNotes;
    arr[index] = text.slice(0, MAX_MARGIN_NOTE_LEN);
    soundEngine.chime();
    this.persist();
    this.renderBoard();
    const label = axis === 'row' ? `第 ${index + 1} 行边栏` : `第 ${COL_LABELS[index]} 列边栏`;
    this.modals.toast(`已写入「${text}」至${label}`, 'success', 1700);
  }

  private clearAllMarginNotes(): void {
    const hasAny =
      this.session.rowNotes.some((s) => s.length > 0) ||
      this.session.colNotes.some((s) => s.length > 0);
    if (!hasAny) return;
    this.session.rowNotes.fill('');
    this.session.colNotes.fill('');
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderStatusBadge();
    this.renderMobileContextStrip();
    this.modals.toast('已清空全部边栏数字', 'info', 1700);
  }

  // ==================== GAME LIFECYCLE ====================

  private loadOrStartVariant(
    variant: VariantId,
    difficulty: Difficulty,
    forceNew: boolean
  ): void {
    this.isDailyMode = false;
    this.activeHint = null;
    this.paused = false;
    this.multiSelectMode = false;
    this.activeMarginNote = null;
    this.activeDrawTool = null;
    this.highlightedDigits.clear();
    this.calc45Target = 'auto';
    this.calc45Eliminated.clear();

    const existing = this.store.sessions[variant];
    if (!forceNew && existing && !existing.completed) {
      this.session = normalizeSessionNotes(existing);
      this.store.preferences.lastVariant = variant;
      this.store.preferences.lastDifficulty = existing.puzzle.difficulty;
    } else {
      const puzzle = generatePuzzle(variant, difficulty);
      this.session = createFreshSession(puzzle);
      this.store.sessions[variant] = this.session;
      this.store.preferences.lastVariant = variant;
      this.store.preferences.lastDifficulty = difficulty;
    }

    this.setSingleSelection(this.findFirstEditableCell());
    if (this.lockedDigit > this.session.puzzle.size) this.lockedDigit = 1;
    this.persist();
    this.renderAll();
  }

  private startOrResumeDaily(): void {
    const spec = getDailyChallengeSpec(getTodayDateString());
    this.isDailyMode = true;
    this.activeHint = null;
    this.paused = false;
    this.multiSelectMode = false;
    this.activeMarginNote = null;
    this.activeDrawTool = null;
    this.highlightedDigits.clear();

    if (this.store.dailySession && this.store.dailySession.puzzle.dailyDate === spec.date) {
      this.session = normalizeSessionNotes(this.store.dailySession);
    } else {
      const puzzle = generatePuzzle(spec.variant, spec.difficulty, {
        seed: spec.seed,
        dailyDate: spec.date,
      });
      this.session = createFreshSession(puzzle);
      this.store.dailySession = this.session;
    }

    this.setSingleSelection(this.findFirstEditableCell());
    if (this.lockedDigit > this.session.puzzle.size) this.lockedDigit = 1;
    this.persist();
    this.renderAll();
    this.modals.toast(
      `已进入每日精选 ${spec.date} · ${VARIANT_MAP[spec.variant].name}（${safeDiffName(spec.difficulty)}）`,
      'info'
    );
  }

  private findFirstEditableCell(): number {
    const idx = this.session.values.findIndex((v) => v === 0);
    return idx >= 0 ? idx : 0;
  }

  private async promptNewGame(variant: VariantId, difficulty: Difficulty): Promise<void> {
    if (
      !this.isDailyMode &&
      this.session.puzzle.variant === variant &&
      hasSessionProgress(this.session)
    ) {
      const ok = await this.modals.askConfirm({
        title: '新开一局',
        message: `当前「${VARIANT_MAP[variant].name} · ${safeDiffName(this.session.puzzle.difficulty)}级」仍有未完成的残局进度，确定放弃本盘并生成全新唯一解题目吗？`,
        confirmText: '确认新开',
        cancelText: '继续本盘',
      });
      if (!ok) return;
    }
    this.loadOrStartVariant(variant, difficulty, true);
    soundEngine.chime();
    this.modals.toast(
      `已新开 ${VARIANT_MAP[variant].name} · ${safeDiffName(difficulty)}级`,
      'success',
      1800
    );
  }

  private async promptRestartCurrent(): Promise<void> {
    if (hasSessionProgress(this.session) || this.session.completed) {
      const ok = await this.modals.askConfirm({
        title: '重开本盘',
        message: '将清空本盘已填数字、草稿、涂色、画链/格边墙、符号标记及边栏数字，保留原题目从头再来。确定吗？',
        confirmText: '确认重开',
        cancelText: '取消',
        danger: true,
      });
      if (!ok) return;
    }
    this.session = createFreshSession(this.session.puzzle);
    this.activeHint = null;
    this.paused = false;
    this.multiSelectMode = false;
    this.activeMarginNote = null;
    this.activeDrawTool = null;
    this.highlightedDigits.clear();
    this.setSingleSelection(this.findFirstEditableCell());
    this.persist();
    this.renderAll();
    soundEngine.erase();
    this.modals.toast('已重置本盘至初始状态', 'info', 1800);
  }

  private switchVariant(variant: VariantId): void {
    this.toggleVariantMenu(false);
    if (!this.isDailyMode && this.session.puzzle.variant === variant) return;
    this.persist();
    const existing = this.store.sessions[variant];
    const diff =
      existing && !existing.completed
        ? existing.puzzle.difficulty
        : this.store.preferences.lastDifficulty;
    this.loadOrStartVariant(variant, diff, false);
    soundEngine.tap();
    if (existing && !existing.completed && hasSessionProgress(existing)) {
      this.modals.toast(`已自动续接「${VARIANT_MAP[variant].name}」上次残局`, 'info', 1700);
    }
  }

  private async selectDifficulty(diff: Difficulty): Promise<void> {
    this.toggleVariantMenu(false);
    this.store.preferences.lastDifficulty = diff;
    saveStore(this.store);
    if (this.isDailyMode || this.session.puzzle.difficulty !== diff) {
      await this.promptNewGame(this.session.puzzle.variant, diff);
    } else {
      this.renderHeaderAndMeta();
    }
  }

  private togglePause(force?: boolean): void {
    if (this.session.completed) return;
    this.paused = force !== undefined ? force : !this.paused;
    soundEngine.tap();
    this.renderBoard();
    this.updatePauseButtons();
  }

  private updatePauseButtons(): void {
    const icon = this.paused ? '▶' : '⏸';
    this.pauseBtnDesktopEl.textContent = icon;
    this.pauseBtnMobileEl.textContent = icon;
  }

  private startTimer(): void {
    if (this.timerHandle !== null) window.clearInterval(this.timerHandle);
    this.timerHandle = window.setInterval(() => {
      if (this.paused || this.session.completed || document.hidden) return;
      this.session.elapsedSeconds++;
      const text = formatDuration(this.session.elapsedSeconds);
      this.statusTimerEl.textContent = text;
      this.mobileTimerEl.textContent = text;
      if (this.session.elapsedSeconds % 5 === 0) {
        this.persist();
      }
    }, 1000);
  }

  private toggleInputDirection(): void {
    this.store.preferences.inputDirection =
      this.store.preferences.inputDirection === 'cell-first' ? 'digit-first' : 'cell-first';
    saveStore(this.store);
    soundEngine.tap();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderBoard();
    const isFast = this.store.preferences.inputDirection === 'digit-first';
    this.modals.toast(
      isFast
        ? '快填锁定：点数字锁定，连点格子直填数字或批量记候选'
        : '选格填数：支持单选、拖拽、Shift+点或开启「☑ 多选」批量记候选',
      'info',
      2100
    );
  }

  private setEntryMode(mode: EntryMode): void {
    this.entryMode = mode;
    if (mode !== 'color') {
      // Leaving draw mode smoothly when picking an entry mode
      this.activeDrawTool = null;
    }
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusBadge();
  }

  private pushUndo(): void {
    this.session.undoStack.push(captureSnapshot(this.session));
    if (this.session.undoStack.length > 200) {
      this.session.undoStack.shift();
    }
    this.session.redoStack = [];
  }

  // ==================== POINTER & STICKY MULTI-SELECTION ====================

  private handleCellPointerDown(cellIdx: number, ev: PointerEvent): void {
    if (this.paused) return;
    if (this.variantMenuOpen) this.toggleVariantMenu(false);
    this.activeMarginNote = null;

    if (this.multiSelectMode || ev.shiftKey || ev.ctrlKey || ev.metaKey) {
      if (this.selectedCells.has(cellIdx) && this.selectedCells.size > 1) {
        this.selectedCells.delete(cellIdx);
        if (this.selectedCell === cellIdx) {
          this.selectedCell = Array.from(this.selectedCells)[this.selectedCells.size - 1] ?? -1;
        }
        this.dragAddMulti = false;
      } else {
        this.selectedCells.add(cellIdx);
        this.selectedCell = cellIdx;
        this.dragAddMulti = true;
      }
      soundEngine.tap();
      this.renderBoard();
      this.renderWorkbench();
      this.renderStatusBadge();
      return;
    }

    if (this.entryMode === 'color') {
      this.setSingleSelection(cellIdx);
      const nextColor = this.session.colors[cellIdx] === this.activeCellColor ? 0 : this.activeCellColor;
      this.dragPaintValue = nextColor;
      this.pushUndo();
      this.session.colors[cellIdx] = nextColor;
      soundEngine.note();
      this.persist();
      this.renderBoard();
      this.renderWorkbench();
      this.renderMobileDock();
      this.renderStatusBadge();
      return;
    }

    if (this.store.preferences.inputDirection === 'digit-first' && !this.session.completed) {
      this.setSingleSelection(cellIdx);
      if (this.session.puzzle.givens[cellIdx] === 0) {
        if (this.entryMode === 'center' || this.entryMode === 'corner') {
          if (this.session.values[cellIdx] === 0) {
            const notesArr =
              this.entryMode === 'center' ? this.session.centerNotes : this.session.cornerNotes;
            const bit = 1 << this.lockedDigit;
            const willAdd = (notesArr[cellIdx] & bit) === 0;
            this.dragPaintValue = willAdd ? 1 : 0;
            this.applyDigitToCell(cellIdx, this.lockedDigit, this.entryMode);
            return;
          }
        } else if (this.entryMode === 'value') {
          this.applyDigitToCell(cellIdx, this.lockedDigit, 'value');
          return;
        }
      } else {
        const givenVal = this.session.values[cellIdx];
        if (givenVal > 0) this.lockedDigit = givenVal;
      }
      soundEngine.tap();
      this.renderBoard();
      this.renderWorkbench();
      this.renderMobileDock();
      this.renderStatusBadge();
      return;
    }

    this.setSingleSelection(cellIdx);
    this.dragAddMulti = true;
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusBadge();
  }

  private handleCellPointerEnter(cellIdx: number): void {
    if (this.paused) return;

    if (this.dragAddMulti && (this.multiSelectMode || this.store.preferences.inputDirection === 'cell-first')) {
      this.selectedCells.add(cellIdx);
      this.selectedCell = cellIdx;
      this.renderBoard();
      this.renderWorkbench();
      this.renderStatusBadge();
      return;
    }

    if (this.entryMode === 'color' && this.dragPaintValue !== null) {
      if (this.session.colors[cellIdx] !== this.dragPaintValue) {
        this.session.colors[cellIdx] = this.dragPaintValue;
        this.selectedCell = cellIdx;
        this.persist();
        this.renderBoard();
      }
      return;
    }

    if (
      this.store.preferences.inputDirection === 'digit-first' &&
      (this.entryMode === 'center' || this.entryMode === 'corner') &&
      this.dragPaintValue !== null &&
      !this.session.completed
    ) {
      if (this.session.puzzle.givens[cellIdx] === 0 && this.session.values[cellIdx] === 0) {
        const notesArr =
          this.entryMode === 'center' ? this.session.centerNotes : this.session.cornerNotes;
        const bit = 1 << this.lockedDigit;
        const has = (notesArr[cellIdx] & bit) !== 0;
        if (this.dragPaintValue === 1 && !has) {
          notesArr[cellIdx] |= bit;
          soundEngine.note();
          this.persist();
          this.renderBoard();
        } else if (this.dragPaintValue === 0 && has) {
          notesArr[cellIdx] &= ~bit;
          soundEngine.note();
          this.persist();
          this.renderBoard();
        }
      }
    }
  }

  // ==================== INPUT & BATCH LOGIC ====================

  private handleDigitAction(digit: number, forcedMode?: EntryMode): void {
    if (this.paused) return;

    if (this.activeMarginNote) {
      this.appendToActiveMarginNote(String(digit));
      return;
    }

    if (this.session.completed) return;
    if (digit < 1 || digit > this.session.puzzle.size) return;

    const mode = forcedMode ?? this.entryMode;
    const targets = this.getTargetCells();
    const isMultiActive = targets.length > 1 || this.multiSelectMode;

    if (mode === 'cand-color') {
      this.applyCandidateColorToSelection(digit, this.activeCandColor);
      return;
    }

    if (mode === 'color') {
      if (digit >= 1 && digit <= 9) {
        this.activeCellColor = digit;
        if (targets.length > 0) this.applyBatchColor(targets, digit);
        this.renderWorkbench();
      }
      return;
    }

    if (this.store.preferences.inputDirection === 'digit-first' && !forcedMode && !isMultiActive) {
      this.lockedDigit = digit;
      soundEngine.tap();
      this.renderBoard();
      this.renderWorkbench();
      this.renderMobileDock();
      return;
    }

    if (targets.length === 0) return;

    if (targets.length > 1) {
      const batchNoteMode: 'center' | 'corner' = mode === 'corner' ? 'corner' : 'center';
      this.applyBatchNote(targets, digit, batchNoteMode);
      return;
    }

    this.applyDigitToCell(targets[0], digit, mode);
  }

  private getTargetCells(): number[] {
    if (this.selectedCells.size > 0) return Array.from(this.selectedCells);
    return this.selectedCell >= 0 ? [this.selectedCell] : [];
  }

  private applyBatchColor(cells: number[], colorId: number): void {
    this.pushUndo();
    const allSame = cells.every((idx) => this.session.colors[idx] === colorId);
    const nextColor = allSame ? 0 : colorId;
    for (const idx of cells) this.session.colors[idx] = nextColor;
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
  }

  private clearCellColors(scope: 'selected' | 'all'): void {
    if (scope === 'all') {
      if (!this.session.colors.some((c) => c !== 0)) return;
      this.pushUndo();
      this.session.colors.fill(0);
      soundEngine.erase();
      this.persist();
      this.renderBoard();
      this.renderWorkbench();
      this.modals.toast('已清空全盘单元格涂色', 'info', 1500);
      return;
    }
    const targets = this.getTargetCells();
    if (!targets.some((i) => this.session.colors[i] !== 0)) return;
    this.pushUndo();
    for (const i of targets) this.session.colors[i] = 0;
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
  }

  private applyBatchNote(cells: number[], digit: number, noteKind: 'center' | 'corner'): void {
    const editableEmpties = cells.filter(
      (idx) => this.session.puzzle.givens[idx] === 0 && this.session.values[idx] === 0
    );
    if (editableEmpties.length === 0) return;

    const bit = 1 << digit;
    const notesArr =
      noteKind === 'center' ? this.session.centerNotes : this.session.cornerNotes;
    const allHave = editableEmpties.every((idx) => (notesArr[idx] & bit) !== 0);

    this.activeHint = null;
    this.pushUndo();
    for (const idx of editableEmpties) {
      if (allHave) {
        notesArr[idx] &= ~bit;
        if (((this.session.centerNotes[idx] | this.session.cornerNotes[idx]) & bit) === 0) {
          delete this.session.candidateColors[`${idx}:${digit}`];
        }
      } else {
        notesArr[idx] |= bit;
      }
    }
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
  }

  private applyDigitToCell(cellIdx: number, digit: number, mode: EntryMode): void {
    const { puzzle } = this.session;
    if (puzzle.givens[cellIdx] !== 0) {
      soundEngine.tap();
      return;
    }

    this.activeHint = null;

    if (mode === 'center' || mode === 'corner') {
      if (this.session.values[cellIdx] !== 0) {
        this.renderBoard();
        this.renderWorkbench();
        return;
      }
      this.pushUndo();
      const bit = 1 << digit;
      if (mode === 'center') this.session.centerNotes[cellIdx] ^= bit;
      else this.session.cornerNotes[cellIdx] ^= bit;
      if (((this.session.centerNotes[cellIdx] | this.session.cornerNotes[cellIdx]) & bit) === 0) {
        delete this.session.candidateColors[`${cellIdx}:${digit}`];
      }
      soundEngine.note();
      this.persist();
      this.renderBoard();
      this.renderWorkbench();
      this.renderMobileDock();
      return;
    }

    const prev = this.session.values[cellIdx];
    this.pushUndo();

    let placedFresh = false;
    if (prev === digit) {
      this.session.values[cellIdx] = 0;
      soundEngine.erase();
    } else {
      placedFresh = true;
      this.session.values[cellIdx] = digit;
      this.session.centerNotes[cellIdx] = 0;
      this.session.cornerNotes[cellIdx] = 0;
      for (let d = 1; d <= puzzle.size; d++) {
        delete this.session.candidateColors[`${cellIdx}:${d}`];
      }

      const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
      if (this.store.preferences.autoCleanNotes) {
        const bit = ~(1 << digit);
        for (const p of ctx.peers[cellIdx]) {
          this.session.centerNotes[p] &= bit;
          this.session.cornerNotes[p] &= bit;
          delete this.session.candidateColors[`${p}:${digit}`];
        }
      }

      const errMode = this.store.preferences.errorCheckMode;
      let isErr = false;
      if (errMode === 'solution') {
        isErr = digit !== puzzle.solution[cellIdx];
      } else if (errMode === 'conflict') {
        isErr = findRuleConflicts(ctx, this.session.values).has(cellIdx);
      }

      if (isErr) {
        this.session.mistakes++;
        soundEngine.conflict();
      } else {
        const completedCells = this.detectNewlyCompletedUnitCells(cellIdx);
        if (completedCells.length > 0) {
          soundEngine.unitComplete();
          this.boardRenderer.triggerUnitCompletionRipple(completedCells);
        } else {
          soundEngine.place();
        }
      }
    }

    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    if (placedFresh) this.checkVictory();
  }

  private detectNewlyCompletedUnitCells(cellIdx: number): number[] {
    const { puzzle, values } = this.session;
    const n = puzzle.size;
    const ctx = compileContext(puzzle.variant, n, puzzle.constraints);
    const conflicts = findRuleConflicts(ctx, values);

    const r = Math.floor(cellIdx / n);
    const c = cellIdx % n;
    const rowCells = Array.from({ length: n }, (_, k) => r * n + k);
    const colCells = Array.from({ length: n }, (_, k) => k * n + c);
    const regCells = ctx.regions[ctx.regionOf[cellIdx]];

    const isUnitComplete = (unit: number[]): boolean => {
      let seen = 0;
      for (const idx of unit) {
        const v = values[idx];
        if (v < 1 || v > n || conflicts.has(idx)) return false;
        const bit = 1 << v;
        if (seen & bit) return false;
        seen |= bit;
      }
      return seen === ctx.fullMask;
    };

    const flash: number[] = [];
    if (isUnitComplete(rowCells)) flash.push(...rowCells);
    if (isUnitComplete(colCells)) flash.push(...colCells);
    if (isUnitComplete(regCells)) flash.push(...regCells);
    return flash;
  }

  private eraseSelected(): void {
    if (this.paused) return;
    if (this.activeMarginNote) {
      this.backspaceActiveMarginNote(false);
      return;
    }
    if (this.session.completed) return;
    const targets = this.getTargetCells();
    if (targets.length === 0) return;

    const editable = targets.filter((idx) => {
      if (this.session.puzzle.givens[idx] !== 0) {
        return this.session.colors[idx] !== 0 || Boolean(this.session.cellMarks[idx]);
      }
      return (
        this.session.values[idx] !== 0 ||
        this.session.centerNotes[idx] !== 0 ||
        this.session.cornerNotes[idx] !== 0 ||
        this.session.colors[idx] !== 0 ||
        Boolean(this.session.cellMarks[idx])
      );
    });
    if (editable.length === 0) return;

    this.activeHint = null;
    this.pushUndo();
    for (const idx of editable) {
      if (this.session.puzzle.givens[idx] !== 0) {
        if (this.session.cellMarks[idx]) delete this.session.cellMarks[idx];
        else this.session.colors[idx] = 0;
      } else if (this.session.values[idx] !== 0) {
        this.session.values[idx] = 0;
      } else if (this.session.centerNotes[idx] !== 0 || this.session.cornerNotes[idx] !== 0) {
        this.session.centerNotes[idx] = 0;
        this.session.cornerNotes[idx] = 0;
        for (let d = 1; d <= this.session.puzzle.size; d++) {
          delete this.session.candidateColors[`${idx}:${d}`];
        }
      } else if (this.session.cellMarks[idx]) {
        delete this.session.cellMarks[idx];
      } else {
        this.session.colors[idx] = 0;
      }
    }

    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
  }

  private undo(): void {
    if (this.paused || this.session.undoStack.length === 0) return;
    this.activeHint = null;
    this.session.redoStack.push(captureSnapshot(this.session));
    const prev = this.session.undoStack.pop()!;
    applySnapshot(this.session, prev);
    soundEngine.tap();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
  }

  private redo(): void {
    if (this.paused || this.session.redoStack.length === 0) return;
    this.activeHint = null;
    this.session.undoStack.push(captureSnapshot(this.session));
    const next = this.session.redoStack.pop()!;
    applySnapshot(this.session, next);
    soundEngine.tap();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
  }

  private fillAutoCandidates(): void {
    if (this.paused || this.session.completed) return;
    const { puzzle } = this.session;
    const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
    this.pushUndo();
    let filledCount = 0;
    for (let i = 0; i < ctx.cellCount; i++) {
      if (this.session.values[i] === 0) {
        this.session.centerNotes[i] = getLegalMask(ctx, this.session.values, i);
        filledCount++;
      }
    }
    this.session.autoCandidatesUsed = true;
    soundEngine.chime();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.modals.toast(
      `已按「${VARIANT_MAP[puzzle.variant].name}」全规则为 ${filledCount} 个空格生成候选数`,
      'success',
      2200
    );
  }

  private handleBookmarkSet(): void {
    if (this.paused || this.session.completed) return;
    this.session.bookmark = {
      snapshot: captureSnapshot(this.session),
      savedAt: Date.now(),
      stepCount: this.session.undoStack.length,
    };
    soundEngine.chime();
    this.persist();
    this.renderWorkbench();
    this.renderMobileDock();
    this.modals.toast('已立下分支假设标记点，可随时一键回溯至此快照', 'success', 2000);
  }

  private handleBookmarkRestore(): void {
    if (this.paused || !this.session.bookmark) return;
    this.activeHint = null;
    this.pushUndo();
    applySnapshot(this.session, this.session.bookmark.snapshot);
    soundEngine.chime();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.modals.toast('已回到分支标记点快照（支持撤回）', 'info', 2000);
  }

  private handleBookmarkClear(): void {
    if (!this.session.bookmark) return;
    this.session.bookmark = null;
    soundEngine.erase();
    this.persist();
    this.renderWorkbench();
    this.renderMobileDock();
    this.modals.toast('已清除当前分支标记点', 'info', 1600);
  }

  private handleHintAction(): void {
    if (this.paused || this.session.completed) return;
    this.activeMarginNote = null;
    this.activeDrawTool = null;

    if (this.activeHint) {
      const { cell, digit } = this.activeHint;
      this.multiSelectMode = false;
      this.setSingleSelection(cell);
      this.entryMode = 'value';
      this.pushUndo();
      this.session.values[cell] = digit;
      this.session.centerNotes[cell] = 0;
      this.session.cornerNotes[cell] = 0;
      if (this.store.preferences.autoCleanNotes) {
        const ctx = compileContext(
          this.session.puzzle.variant,
          this.session.puzzle.size,
          this.session.puzzle.constraints
        );
        const bit = ~(1 << digit);
        for (const p of ctx.peers[cell]) {
          this.session.centerNotes[p] &= bit;
          this.session.cornerNotes[p] &= bit;
        }
      }
      this.session.hintsUsed++;
      this.activeHint = null;
      const completedCells = this.detectNewlyCompletedUnitCells(cell);
      if (completedCells.length > 0) {
        soundEngine.unitComplete();
        this.boardRenderer.triggerUnitCompletionRipple(completedCells);
      } else {
        soundEngine.place();
      }
      this.persist();
      this.renderBoard();
      this.renderWorkbench();
      this.renderMobileDock();
      this.renderMobileContextStrip();
      this.checkVictory();
      return;
    }

    const hint = findTeachingHint(this.session.puzzle, this.session.values);
    if (!hint) {
      this.modals.toast('盘面已全部填满', 'info', 1600);
      return;
    }
    this.activeHint = hint;
    this.setSingleSelection(hint.cell);
    soundEngine.chime();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderMobileContextStrip();
  }

  private checkVictory(): void {
    if (this.session.completed) return;
    if (this.session.values.some((v) => v === 0)) return;

    const { puzzle } = this.session;
    const validation = validateCompletedBoard(
      this.session.values,
      puzzle.variant,
      puzzle.size,
      puzzle.constraints
    );
    if (!validation.valid) {
      if (this.store.preferences.errorCheckMode === 'off') {
        this.modals.toast('全盘已填满，但存在未满足规则的冲突格，请再复查！', 'warn', 3200);
      }
      return;
    }

    this.session.completed = true;
    this.session.completedAt = Date.now();
    this.activeHint = null;
    this.multiSelectMode = false;
    this.activeMarginNote = null;
    this.activeDrawTool = null;

    addCompletionRecord(this.store, {
      id: `${puzzle.id}-${this.session.completedAt}`,
      variant: puzzle.variant,
      difficulty: puzzle.difficulty,
      elapsedSeconds: this.session.elapsedSeconds,
      mistakes: this.session.mistakes,
      hintsUsed: this.session.hintsUsed,
      errorCheckMode: this.store.preferences.errorCheckMode,
      dailyDate: puzzle.dailyDate,
      completedAt: this.session.completedAt,
      boardSnap: {
        size: puzzle.size,
        givens: puzzle.givens.join(''),
        solution: this.session.values.join(''),
      },
    });

    if (puzzle.dailyDate) {
      this.store.dailyCompleted[puzzle.dailyDate] = {
        date: puzzle.dailyDate,
        variant: puzzle.variant,
        difficulty: puzzle.difficulty,
        elapsedSeconds: this.session.elapsedSeconds,
        mistakes: this.session.mistakes,
        hintsUsed: this.session.hintsUsed,
        completedAt: this.session.completedAt,
      };
    }

    this.persist();
    soundEngine.victory();
    this.renderAll();
    this.openVictoryModal();
  }

  private cycleTheme(): void {
    const order: ThemeId[] = ['paper', 'bamboo', 'night'];
    const idx = order.indexOf(this.store.preferences.theme);
    this.store.preferences.theme = order[(idx + 1) % order.length];
    saveStore(this.store);
    this.applyAppearance();
    soundEngine.tap();
    const names: Record<ThemeId, string> = {
      paper: '温润宣纸',
      bamboo: '静谧青竹',
      night: '深色护眼夜览',
    };
    this.modals.toast(`已切换至「${names[this.store.preferences.theme]}」护眼主题`, 'info', 1600);
  }

  // ==================== KEYBOARD HANDLING ====================

  private handleMarginNoteKeydown(e: KeyboardEvent): void {
    const note = this.activeMarginNote;
    if (!note) return;
    const n = this.session.puzzle.size;

    if (e.key === 'Escape') {
      e.preventDefault();
      this.exitMarginNote();
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      this.backspaceActiveMarginNote(e.ctrlKey || e.metaKey);
      return;
    }

    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (note.axis === 'row') {
        const nextIdx = (note.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        this.focusMarginNote('row', nextIdx);
      } else if (e.key === 'ArrowUp') {
        this.setSingleSelection((n - 1) * n + note.index);
        soundEngine.tap();
        this.renderBoard();
        this.renderStatusBadge();
      }
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (note.axis === 'col') {
        const nextIdx = (note.index + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
        this.focusMarginNote('col', nextIdx);
      } else if (e.key === 'ArrowLeft') {
        this.setSingleSelection(note.index * n + (n - 1));
        soundEngine.tap();
        this.renderBoard();
        this.renderStatusBadge();
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const total = n * 2;
      const flat = (note.axis === 'row' ? note.index : n + note.index) + (e.shiftKey ? -1 : 1);
      const wrapped = (flat + total) % total;
      if (wrapped < n) this.focusMarginNote('row', wrapped);
      else this.focusMarginNote('col', wrapped - n);
      return;
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (/^[0-9,+\-=/ ]$/.test(e.key)) {
        e.preventDefault();
        this.appendToActiveMarginNote(e.key);
        return;
      }
      const numpadMatch = /^Numpad([0-9])$/.exec(e.code || '');
      if (numpadMatch) {
        e.preventDefault();
        this.appendToActiveMarginNote(numpadMatch[1]);
        return;
      }
      if (e.code === 'NumpadAdd') {
        e.preventDefault();
        this.appendToActiveMarginNote('+');
        return;
      }
      if (e.code === 'NumpadSubtract') {
        e.preventDefault();
        this.appendToActiveMarginNote('-');
        return;
      }
      if (e.code === 'NumpadDivide') {
        e.preventDefault();
        this.appendToActiveMarginNote('/');
        return;
      }
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      e.preventDefault();
    }
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') target.blur();
        return;
      }
      if (document.querySelector('.omni-modal-backdrop.open')) return;

      if (this.activeMarginNote) {
        this.handleMarginNoteKeydown(e);
        return;
      }

      if (e.key === 'Escape') {
        if (this.variantMenuOpen) {
          this.toggleVariantMenu(false);
          return;
        }
        if (this.activeDrawTool) {
          this.setDrawTool(null);
          return;
        }
        if (this.multiSelectMode || this.selectedCells.size > 1) {
          this.clearMultiSelection(true);
          return;
        }
        if (this.activeHint) {
          this.activeHint = null;
          this.renderBoard();
          this.renderWorkbench();
          this.renderMobileContextStrip();
          return;
        }
      }

      const code = e.code || '';
      const lowerKey = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && (code === 'KeyZ' || lowerKey === 'z')) {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (code === 'KeyY' || lowerKey === 'y')) {
        e.preventDefault();
        this.redo();
        return;
      }

      const digit = parseDigitFromKeyboardEvent(e);
      const n = this.session.puzzle.size;
      if (digit >= 1 && digit <= n) {
        e.preventDefault();
        if (e.shiftKey || e.altKey) {
          this.handleDigitAction(digit, 'center');
        } else if (e.ctrlKey || e.metaKey) {
          this.handleDigitAction(digit, 'corner');
        } else {
          this.handleDigitAction(digit);
        }
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete' || isZeroKey(e)) {
        e.preventDefault();
        this.eraseSelected();
        return;
      }

      if ((code === 'Space' || code === 'KeyN') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        this.setEntryMode(this.entryMode === 'center' ? 'value' : 'center');
        return;
      }

      let dr = 0;
      let dc = 0;
      if (e.key === 'ArrowUp' || (!e.ctrlKey && !e.metaKey && !e.altKey && code === 'KeyW')) dr = -1;
      else if (e.key === 'ArrowDown' || (!e.ctrlKey && !e.metaKey && !e.altKey && code === 'KeyS')) dr = 1;
      else if (e.key === 'ArrowLeft' || (!e.ctrlKey && !e.metaKey && !e.altKey && code === 'KeyA')) dc = -1;
      else if (e.key === 'ArrowRight' || (!e.ctrlKey && !e.metaKey && !e.altKey && code === 'KeyD')) dc = 1;

      if (dr !== 0 || dc !== 0) {
        e.preventDefault();
        if (this.selectedCell < 0) this.setSingleSelection(0);
        const r = (Math.floor(this.selectedCell / n) + dr + n) % n;
        const c = ((this.selectedCell % n) + dc + n) % n;
        const nextIdx = r * n + c;
        if (e.shiftKey || this.multiSelectMode) {
          this.selectedCells.add(nextIdx);
          this.selectedCell = nextIdx;
        } else {
          this.setSingleSelection(nextIdx);
        }
        soundEngine.tap();
        this.renderBoard();
        this.renderWorkbench();
        this.renderStatusBadge();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (code === 'KeyM') this.toggleMultiSelectMode();
        else if (code === 'KeyQ') this.setEntryMode(this.entryMode === 'corner' ? 'value' : 'corner');
        else if (code === 'KeyC') this.setEntryMode(this.entryMode === 'color' ? 'value' : 'color');
        else if (code === 'KeyV') this.setEntryMode('value');
        else if (code === 'KeyZ') this.undo();
        else if (code === 'KeyY') this.redo();
        else if (code === 'KeyH') this.handleHintAction();
        else if (code === 'KeyP') this.togglePause();
      }
    });
  }

  // ==================== RENDERING ====================

  private renderAll(): void {
    this.renderHeaderAndMeta();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderMobileContextStrip();
    this.renderStatusBadge();
    this.updatePauseButtons();
  }

  private renderHeaderAndMeta(): void {
    const { puzzle } = this.session;
    const vMeta = VARIANT_MAP[puzzle.variant];
    const diffLabel = safeDiffName(puzzle.difficulty);
    const timeText = formatDuration(this.session.elapsedSeconds);

    const iconEl = this.dropdownTriggerEl.querySelector('.vdt-icon');
    const nameEl = this.dropdownTriggerEl.querySelector('.vdt-name');
    const diffEl = this.dropdownTriggerEl.querySelector('.vdt-diff');
    if (iconEl) iconEl.textContent = this.isDailyMode ? '✦' : vMeta.accentIcon;
    if (nameEl) nameEl.textContent = this.isDailyMode ? `每日精选 · ${vMeta.name}` : vMeta.name;
    if (diffEl) diffEl.textContent = `${diffLabel}级`;

    const mName = this.mobileVariantBtnEl.querySelector('.mvt-name');
    const mDiff = this.mobileVariantBtnEl.querySelector('.mvt-diff');
    if (mName) mName.textContent = this.isDailyMode ? `每日·${vMeta.shortName}` : vMeta.name;
    if (mDiff) mDiff.textContent = diffLabel;

    this.statusTimerEl.textContent = timeText;
    this.mobileTimerEl.textContent = timeText;

    this.ruleStripEl.innerHTML = `
      <span class="rule-badge">${vMeta.tag}</span>
      <span class="rule-text">${vMeta.ruleSummary}</span>
    `;

    if (this.variantMenuOpen) this.renderVariantDropdownPanel();
  }

  private renderVariantDropdownPanel(): void {
    const today = getTodayDateString();
    const spec = getDailyChallengeSpec(today);
    const dailyDone = Boolean(this.store.dailyCompleted[today]);
    const dailyInProg = Boolean(
      this.store.dailySession &&
        this.store.dailySession.puzzle.dailyDate === today &&
        !this.store.dailySession.completed &&
        hasSessionProgress(this.store.dailySession)
    );
    const curDiff = this.session.puzzle.difficulty;

    this.dropdownPanelEl.innerHTML = `
      <button type="button" class="daily-card dropdown-daily${this.isDailyMode ? ' active' : ''}" id="dd-daily">
        <div class="daily-card-top">
          <span class="daily-pill">✦ 每日精选</span>
          <span class="daily-date">${today}</span>
        </div>
        <div class="daily-card-main">
          <span class="daily-vname">${VARIANT_MAP[spec.variant].name} · ${safeDiffName(spec.difficulty)}级</span>
          <span class="daily-status ${dailyDone ? 'done' : ''}">
            ${dailyDone ? '✓ 已打卡' : dailyInProg ? '续战残局' : '立即挑战'}
          </span>
        </div>
      </button>

      <div class="dd-section-label">
        <span>选择数独变体（共 ${VARIANTS.length} 种）</span>
        <span class="rail-hint">带圆点 = 有未完残局，切回秒续</span>
      </div>
      <div class="dd-variant-grid" id="dd-variant-grid"></div>

      <div class="dd-section-label">
        <span>选择难度</span>
        <span class="rail-hint">当前：${safeDiffName(curDiff)}级</span>
      </div>
      <div class="diff-row" id="dd-diff-row"></div>
    `;

    this.dropdownPanelEl.querySelector('#dd-daily')?.addEventListener('click', () => {
      this.toggleVariantMenu(false);
      this.startOrResumeDaily();
    });

    const grid = this.dropdownPanelEl.querySelector('#dd-variant-grid')!;
    for (const v of VARIANTS) {
      const active = !this.isDailyMode && this.session.puzzle.variant === v.id;
      const saved = this.store.sessions[v.id];
      const hasSaved = Boolean(saved && !saved.completed && hasSessionProgress(saved));

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `variant-chip${active ? ' active' : ''}`;
      btn.innerHTML = `
        <span class="vc-icon">${v.accentIcon}</span>
        <div class="vc-info">
          <span class="vc-name">${v.name}</span>
          <span class="vc-tag">${v.tag}</span>
        </div>
        ${hasSaved ? '<span class="vc-dot" aria-label="有未完残局"></span>' : ''}
      `;
      btn.addEventListener('click', () => this.switchVariant(v.id));
      grid.appendChild(btn);
    }

    const diffRow = this.dropdownPanelEl.querySelector('#dd-diff-row')!;
    for (const d of DIFFICULTIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `diff-chip${!this.isDailyMode && curDiff === d.id ? ' active' : ''}`;
      btn.textContent = d.name;
      btn.addEventListener('click', () => void this.selectDifficulty(d.id));
      diffRow.appendChild(btn);
    }
  }

  private renderStatusBadge(): void {
    if (this.activeMarginNote) {
      const { axis, index } = this.activeMarginNote;
      const label = axis === 'row' ? `第 ${index + 1} 行边栏` : `第 ${COL_LABELS[index]} 列边栏`;
      this.statusBadgeEl.className = 'multi-select-badge visible is-margin-badge';
      this.statusBadgeEl.innerHTML = `
        <span>✎ <strong>${label}</strong> · 支持 45-17-14 自动算和</span>
        <button type="button" class="msb-clear" id="msb-clear-btn">清空</button>
        <button type="button" class="msb-clear" id="msb-exit-btn">回盘面</button>
      `;
      this.statusBadgeEl
        .querySelector('#msb-clear-btn')
        ?.addEventListener('click', () => this.backspaceActiveMarginNote(true));
      this.statusBadgeEl
        .querySelector('#msb-exit-btn')
        ?.addEventListener('click', () => this.exitMarginNote());
      return;
    }

    if (this.activeDrawTool) {
      const meta = DRAW_TOOLS.find((t) => t.id === this.activeDrawTool);
      const hint =
        this.activeDrawTool === 'edge-wall'
          ? '点击或沿格边拖拽画墙，重复即擦除'
          : '拖拽或点两格画链，重复即擦除';
      this.statusBadgeEl.className = 'multi-select-badge visible is-draw-badge';
      this.statusBadgeEl.innerHTML = `
        <span>✏ <strong>${meta?.label ?? '绘制'}</strong> · ${hint}</span>
        <button type="button" class="msb-clear" id="msb-exit-draw">退出绘制</button>
      `;
      this.statusBadgeEl
        .querySelector('#msb-exit-draw')
        ?.addEventListener('click', () => this.setDrawTool(null));
      return;
    }

    const cnt = this.selectedCells.size;
    if (this.multiSelectMode || cnt > 1) {
      this.statusBadgeEl.className = 'multi-select-badge visible';
      this.statusBadgeEl.innerHTML = `
        <span>${this.multiSelectMode ? '☑ 多选中 · ' : ''}已选 <strong>${cnt}</strong> 格 · 连按数字不清空</span>
        <button type="button" class="msb-clear" id="msb-clear-btn">清空多选</button>
      `;
      this.statusBadgeEl
        .querySelector('#msb-clear-btn')
        ?.addEventListener('click', () => this.clearMultiSelection(true));
    } else {
      this.statusBadgeEl.className = 'multi-select-badge';
      this.statusBadgeEl.innerHTML = '';
    }
  }

  private renderBoard(): void {
    const isFast = this.store.preferences.inputDirection === 'digit-first' && !this.multiSelectMode;
    this.boardRenderer.render({
      session: this.session,
      selectedCell: this.selectedCell,
      selectedCells: this.selectedCells,
      activeMarginNote: this.activeMarginNote,
      highlightDigit: isFast ? this.lockedDigit : 0,
      highlightedDigits: this.highlightedDigits,
      highlightBivalue: this.highlightBivalue,
      highlightPeers: this.store.preferences.highlightPeers,
      highlightSameDigit: this.store.preferences.highlightSameDigit,
      errorCheckMode: this.store.preferences.errorCheckMode,
      activeHint: this.activeHint,
      activeDrawTool: this.activeDrawTool,
      activeDrawColor: this.activeDrawColor,
      paused: this.paused,
    });
  }

  // ==================== MODULAR 7-PANEL COLLAPSIBLE PRO WORKBENCH ====================

  private buildWorkbenchPanels(container: HTMLElement, isMobileModal: boolean): void {
    const scrollTop = container.scrollTop;
    const panels = this.store.preferences.toolPanels;
    const allExpanded = ALL_TOOL_PANEL_IDS.every((id) => panels[id]);
    const isMinimal =
      panels.input &&
      ALL_TOOL_PANEL_IDS.filter((id) => id !== 'input').every((id) => !panels[id]);

    container.innerHTML = '';

    // Preset Toggle Bar: 简洁模式 ⇄ 全部展开
    const presetBar = document.createElement('div');
    presetBar.className = 'wb-preset-bar';
    presetBar.innerHTML = `
      <span class="wb-preset-title">专业工作台</span>
      <div class="wb-preset-seg">
        <button type="button" class="wb-preset-btn${isMinimal ? ' active' : ''}" data-preset="minimal">简洁模式</button>
        <button type="button" class="wb-preset-btn${allExpanded ? ' active' : ''}" data-preset="expanded">全部展开</button>
      </div>
    `;
    presetBar.querySelector('[data-preset="minimal"]')?.addEventListener('click', () => {
      this.setPanelPreset('minimal');
      if (isMobileModal) this.buildWorkbenchPanels(container, true);
    });
    presetBar.querySelector('[data-preset="expanded"]')?.addEventListener('click', () => {
      this.setPanelPreset('expanded');
      if (isMobileModal) this.buildWorkbenchPanels(container, true);
    });
    container.appendChild(presetBar);

    // Priority Banner: Active Teaching Hint (always visible when triggered!)
    if (this.activeHint && !isMobileModal) {
      const h = this.activeHint;
      const hintWrap = document.createElement('div');
      hintWrap.className = 'panel-card hint-banner-card';
      hintWrap.innerHTML = `
        <div class="hint-card">
          <div class="hint-header">
            <span class="hint-tag">💡 ${h.title}</span>
            <button type="button" class="omni-icon-btn xs" id="hint-dismiss-d" aria-label="关闭提示">✕</button>
          </div>
          <p class="hint-body">${h.explanation}</p>
          <div class="hint-actions">
            <button type="button" class="omni-btn primary sm" id="hint-apply-d">确认填入 ${h.digit}</button>
            <button type="button" class="omni-btn ghost sm" id="hint-cancel-d">我自己来</button>
          </div>
        </div>
      `;
      hintWrap.querySelector('#hint-apply-d')?.addEventListener('click', () => this.handleHintAction());
      const dismiss = () => {
        this.activeHint = null;
        this.renderBoard();
        this.renderWorkbench();
        this.renderMobileDock();
        this.renderMobileContextStrip();
      };
      hintWrap.querySelector('#hint-dismiss-d')?.addEventListener('click', dismiss);
      hintWrap.querySelector('#hint-cancel-d')?.addEventListener('click', dismiss);
      container.appendChild(hintWrap);
    }

    const rerenderHost = (): void => {
      if (isMobileModal) this.buildWorkbenchPanels(container, true);
      else this.renderWorkbench();
    };

    const addSection = (
      id: ToolPanelId,
      icon: string,
      title: string,
      statusTag: string,
      buildBody: (bodyEl: HTMLElement) => void
    ): void => {
      const open = Boolean(panels[id]);
      const card = document.createElement('div');
      card.className = `panel-card wb-section${open ? ' open' : ''}`;

      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'wb-sec-head';
      head.setAttribute('aria-expanded', String(open));
      head.innerHTML = `
        <span class="wb-sec-title"><span class="wb-sec-icon">${icon}</span>${title}</span>
        <span class="wb-sec-right">
          ${statusTag ? `<span class="wb-sec-tag">${statusTag}</span>` : ''}
          <span class="wb-sec-caret">${open ? '▾' : '▸'}</span>
        </span>
      `;
      head.addEventListener('click', () => {
        this.toggleToolPanel(id);
        if (isMobileModal) this.buildWorkbenchPanels(container, true);
      });

      card.appendChild(head);
      if (open) {
        const body = document.createElement('div');
        body.className = 'wb-sec-body';
        buildBody(body);
        card.appendChild(body);
      }
      container.appendChild(card);
    };

    const n = this.session.puzzle.size;

    // 1. 核心输入（出数 / 候选）
    if (!isMobileModal) {
      const modeName =
        this.entryMode === 'center'
          ? '候选中'
          : this.entryMode === 'corner'
            ? '角落中'
            : this.entryMode === 'color'
              ? '涂色中'
              : this.entryMode === 'cand-color'
                ? '候选涂色'
                : '填数中';
      addSection('input', '⌨', '核心输入（出数 / 候选）', modeName, (body) => {
        this.buildCoreInputPanel(body);
      });
    }

    // 2. 数字高亮 & 双值格 XY
    const bivalueCount = this.countBivalueCells();
    const hlTagParts: string[] = [];
    if (this.highlightedDigits.size > 0) hlTagParts.push(`亮${this.highlightedDigits.size}`);
    if (this.highlightBivalue) hlTagParts.push(`XY:${bivalueCount}`);
    addSection('highlight', '✦', '数字高亮 & 双值格 XY', hlTagParts.join(' · '), (body) => {
      this.buildHighlightPanel(body, n, bivalueCount, rerenderHost);
    });

    // 3. 整格涂色 & 候选数涂色
    const colorTag =
      this.entryMode === 'color'
        ? '格笔中'
        : this.entryMode === 'cand-color'
          ? '候选笔'
          : '';
    addSection('coloring', '🎨', '整格涂色 & 候选数涂色', colorTag, (body) => {
      this.buildColoringPanel(body, n, rerenderHost);
    });

    // 4. 画链 / 箭头 / 格边画墙
    const drawCount = this.session.links.length + this.session.edgeWalls.length;
    const activeDrawMeta = DRAW_TOOLS.find((t) => t.id === this.activeDrawTool);
    const drawTag = activeDrawMeta
      ? `${activeDrawMeta.label}中`
      : drawCount > 0
        ? `${drawCount}笔`
        : '';
    addSection('drawing', '⤢', '画链 / 箭头 / 格边画墙', drawTag, (body) => {
      this.buildDrawingPanel(body, rerenderHost);
    });

    // 5. 快速绘画符号
    const markCount = Object.keys(this.session.cellMarks).length;
    addSection('marks', '◇', '快速绘画符号', markCount > 0 ? `${markCount}格` : '', (body) => {
      this.buildQuickMarksPanel(body, rerenderHost);
    });

    // 6. 45 法则 & 选区求和计算器
    const selCount = this.getTargetCells().length;
    addSection(
      'calc45',
      '∑',
      '45 法则 & 选区求和计算器',
      selCount > 0 ? `已选${selCount}格` : '',
      (body) => {
        this.buildCalc45Panel(body, rerenderHost);
      }
    );

    // 7. 辅助工具（默认收起）
    const assistTag = this.activeHint
      ? '提示中'
      : this.session.bookmark
        ? '已立标'
        : '';
    addSection('assist', '🧰', '辅助工具', assistTag, (body) => {
      this.buildAssistPanel(body, rerenderHost);
    });

    // Compact shortcut tip footer in minimalist desktop mode
    if (!isMobileModal && isMinimal) {
      const tip = document.createElement('div');
      tip.className = 'wb-minimal-tip';
      tip.innerHTML = `
        <span><kbd>1-9</kbd>填数 · <kbd>Shift+1-9</kbd>候选 · <kbd>Space</kbd>切模式 · <kbd>M</kbd>多选</span>
        <span>棋盘右侧/底边格可直接敲数字或 <strong>45-17</strong> 自动算和</span>
      `;
      container.appendChild(tip);
    }

    container.scrollTop = scrollTop;
  }

  private buildCoreInputPanel(body: HTMLElement): void {
    const isFast = this.store.preferences.inputDirection === 'digit-first';
    const multiCount = this.selectedCells.size;
    const multiLabel = this.multiSelectMode
      ? multiCount > 1
        ? `☑ 多选(${multiCount})`
        : '☑ 多选中'
      : '☐ 多选';

    const topSplit = document.createElement('div');
    topSplit.className = 'input-top-split';
    topSplit.innerHTML = `
      <button type="button" class="direction-toggle${isFast ? ' is-fast' : ''}" id="wb-dir-btn">
        ${isFast ? '⚡ 快填锁定' : '👆 选格填数'}
      </button>
      <button type="button" class="multi-toggle-btn${this.multiSelectMode ? ' active' : ''}" id="wb-multi-btn" aria-pressed="${this.multiSelectMode}">
        ${multiLabel}
      </button>
    `;
    topSplit.querySelector('#wb-dir-btn')?.addEventListener('click', () => this.toggleInputDirection());
    topSplit.querySelector('#wb-multi-btn')?.addEventListener('click', () => this.toggleMultiSelectMode());
    body.appendChild(topSplit);

    // Primary Entry Tabs: 填数 / 候选 / 角落
    const tabs = document.createElement('div');
    tabs.className = 'entry-mode-tabs cols-3';
    const modes: Array<{ id: EntryMode; label: string }> = [
      { id: 'value', label: '填数' },
      { id: 'center', label: '候选 (3×3)' },
      { id: 'corner', label: '角落记号' },
    ];
    for (const m of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mode-tab${this.entryMode === m.id ? ' active' : ''}`;
      btn.textContent = m.label;
      btn.addEventListener('click', () => this.setEntryMode(m.id));
      tabs.appendChild(btn);
    }
    body.appendChild(tabs);

    // Numpad 1..9 or 1..6
    const n = this.session.puzzle.size;
    const placed = new Array<number>(n + 1).fill(0);
    for (const v of this.session.values) {
      if (v >= 1 && v <= n) placed[v]++;
    }
    const pad = document.createElement('div');
    pad.className = 'numpad-grid';
    pad.dataset.size = String(n);
    for (let d = 1; d <= n; d++) {
      const rem = Math.max(0, n - placed[d]);
      const isDone = placed[d] >= n;
      const isLocked =
        isFast &&
        !this.multiSelectMode &&
        this.lockedDigit === d &&
        this.entryMode !== 'color' &&
        this.entryMode !== 'cand-color';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `num-key${isDone ? ' exhausted' : ''}${isLocked ? ' locked' : ''}`;
      btn.innerHTML = `
        <span class="nk-digit">${d}</span>
        <span class="nk-rem">${isDone ? '✓' : `剩 ${rem}`}</span>
      `;
      btn.addEventListener('click', () => this.handleDigitAction(d));
      pad.appendChild(btn);
    }
    body.appendChild(pad);

    // Pure Manual Tools: Undo / Redo / Erase
    const canUndo = this.session.undoStack.length > 0;
    const canRedo = this.session.redoStack.length > 0;
    const manualRow = document.createElement('div');
    manualRow.className = 'manual-tool-row';
    manualRow.innerHTML = `
      <button type="button" class="manual-tool-btn" id="wb-undo" ${canUndo ? '' : 'disabled'}><span class="mtb-icon">↶</span><span>撤回</span></button>
      <button type="button" class="manual-tool-btn" id="wb-redo" ${canRedo ? '' : 'disabled'}><span class="mtb-icon">↷</span><span>重做</span></button>
      <button type="button" class="manual-tool-btn" id="wb-erase"><span class="mtb-icon">⌫</span><span>擦除</span></button>
    `;
    manualRow.querySelector('#wb-undo')?.addEventListener('click', () => this.undo());
    manualRow.querySelector('#wb-redo')?.addEventListener('click', () => this.redo());
    manualRow.querySelector('#wb-erase')?.addEventListener('click', () => this.eraseSelected());
    body.appendChild(manualRow);
  }

  private countBivalueCells(): number {
    let cnt = 0;
    for (let i = 0; i < this.session.values.length; i++) {
      if (this.session.values[i] === 0 && popcount(this.session.centerNotes[i]) === 2) {
        cnt++;
      }
    }
    return cnt;
  }

  private buildHighlightPanel(
    body: HTMLElement,
    n: number,
    bivalueCount: number,
    rerender: () => void
  ): void {
    const grid = document.createElement('div');
    grid.className = `hl-digit-grid size-${n}`;
    for (let d = 1; d <= n; d++) {
      const on = this.highlightedDigits.has(d);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hl-digit-btn${on ? ' active' : ''}`;
      btn.textContent = String(d);
      btn.addEventListener('click', () => {
        if (this.highlightedDigits.has(d)) this.highlightedDigits.delete(d);
        else this.highlightedDigits.add(d);
        soundEngine.tap();
        this.renderBoard();
        rerender();
      });
      grid.appendChild(btn);
    }
    body.appendChild(grid);

    const actions = document.createElement('div');
    actions.className = 'hl-bottom-row';
    actions.innerHTML = `
      <button type="button" class="xy-toggle-btn${this.highlightBivalue ? ' active' : ''}" id="hl-xy-btn">
        <span>XY 双值格</span>
        <span class="xy-badge">${bivalueCount}</span>
      </button>
      <button type="button" class="wb-mini-btn" id="hl-clear-btn" ${
        this.highlightedDigits.size === 0 && !this.highlightBivalue ? 'disabled' : ''
      }>✕ 清除高亮</button>
    `;
    actions.querySelector('#hl-xy-btn')?.addEventListener('click', () => {
      this.highlightBivalue = !this.highlightBivalue;
      soundEngine.tap();
      this.renderBoard();
      rerender();
    });
    actions.querySelector('#hl-clear-btn')?.addEventListener('click', () => {
      this.highlightedDigits.clear();
      this.highlightBivalue = false;
      soundEngine.erase();
      this.renderBoard();
      rerender();
    });
    body.appendChild(actions);
  }

  private buildColoringPanel(body: HTMLElement, n: number, rerender: () => void): void {
    // Sub-section A: 9 Cell Surface Pastel Colors
    const subA = document.createElement('div');
    subA.className = 'wb-sub-group';
    subA.innerHTML = `
      <div class="wb-sub-head">
        <span>整格背景涂色（9色）</span>
        <div class="wb-sub-actions">
          <button type="button" class="wb-chip-toggle${this.entryMode === 'color' ? ' active' : ''}" id="col-brush-btn">画笔</button>
          <button type="button" class="wb-mini-btn" id="col-clear-sel">清选格</button>
          <button type="button" class="wb-mini-btn" id="col-clear-all">清全盘</button>
        </div>
      </div>
      <div class="swatch-grid-9" id="col-cell-swatches"></div>
    `;
    subA.querySelector('#col-brush-btn')?.addEventListener('click', () => {
      this.setEntryMode(this.entryMode === 'color' ? 'value' : 'color');
      rerender();
    });
    subA.querySelector('#col-clear-sel')?.addEventListener('click', () => {
      this.clearCellColors('selected');
      rerender();
    });
    subA.querySelector('#col-clear-all')?.addEventListener('click', () => {
      this.clearCellColors('all');
      rerender();
    });

    const swGrid = subA.querySelector('#col-cell-swatches')!;
    for (const sw of CELL_SWATCHES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cell-swatch swatch-${sw.id}${this.activeCellColor === sw.id ? ' active' : ''}`;
      btn.setAttribute('aria-label', sw.name);
      btn.addEventListener('click', () => {
        this.activeCellColor = sw.id;
        const targets = this.getTargetCells();
        if (targets.length > 0) this.applyBatchColor(targets, sw.id);
        rerender();
      });
      swGrid.appendChild(btn);
    }
    body.appendChild(subA);

    // Sub-section B: 8 Individual Candidate Colors
    const subB = document.createElement('div');
    subB.className = 'wb-sub-group';
    subB.innerHTML = `
      <div class="wb-sub-head">
        <span>单个候选数涂色（8色）</span>
        <div class="wb-sub-actions">
          <button type="button" class="wb-chip-toggle${this.entryMode === 'cand-color' ? ' active' : ''}" id="cand-key-btn">键入涂色</button>
          <button type="button" class="wb-mini-btn" id="cand-clear-sel">清选格</button>
          <button type="button" class="wb-mini-btn" id="cand-clear-all">清全盘</button>
        </div>
      </div>
      <div class="swatch-grid-8" id="col-cand-swatches"></div>
      <div class="cand-digit-row size-${n}" id="col-cand-digits"></div>
    `;
    subB.querySelector('#cand-key-btn')?.addEventListener('click', () => {
      this.setEntryMode(this.entryMode === 'cand-color' ? 'value' : 'cand-color');
      rerender();
    });
    subB.querySelector('#cand-clear-sel')?.addEventListener('click', () => {
      this.clearCandidateColors('selected');
      rerender();
    });
    subB.querySelector('#cand-clear-all')?.addEventListener('click', () => {
      this.clearCandidateColors('all');
      rerender();
    });

    const cSwGrid = subB.querySelector('#col-cand-swatches')!;
    for (const sw of CAND_SWATCHES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cand-swatch csw-${sw.id}${this.activeCandColor === sw.id ? ' active' : ''}`;
      btn.setAttribute('aria-label', sw.name);
      btn.addEventListener('click', () => {
        this.activeCandColor = sw.id;
        soundEngine.tap();
        rerender();
      });
      cSwGrid.appendChild(btn);
    }

    const cDigits = subB.querySelector('#col-cand-digits')!;
    for (let d = 1; d <= n; d++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cand-apply-btn csw-${this.activeCandColor}`;
      btn.textContent = String(d);
      btn.addEventListener('click', () => {
        this.applyCandidateColorToSelection(d, this.activeCandColor);
        rerender();
      });
      cDigits.appendChild(btn);
    }
    body.appendChild(subB);
  }

  private buildDrawingPanel(body: HTMLElement, rerender: () => void): void {
    const toolsRow = document.createElement('div');
    toolsRow.className = 'draw-tool-grid';
    for (const t of DRAW_TOOLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `draw-tool-btn${this.activeDrawTool === t.id ? ' active' : ''}`;
      btn.innerHTML = `<span class="dt-ico">${t.icon}</span><span class="dt-lbl">${t.label}</span>`;
      btn.addEventListener('click', () => {
        this.setDrawTool(t.id);
        rerender();
      });
      toolsRow.appendChild(btn);
    }
    body.appendChild(toolsRow);

    const inkRow = document.createElement('div');
    inkRow.className = 'ink-bar';
    const inkDots = document.createElement('div');
    inkDots.className = 'ink-dots';
    for (const c of INK_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ink-dot ink-${c.id}${this.activeDrawColor === c.id ? ' active' : ''}`;
      btn.setAttribute('aria-label', c.name);
      btn.addEventListener('click', () => {
        this.activeDrawColor = c.id;
        soundEngine.tap();
        this.renderBoard();
        rerender();
      });
      inkDots.appendChild(btn);
    }
    inkRow.appendChild(inkDots);

    const actions = document.createElement('div');
    actions.className = 'wb-sub-actions';
    if (this.activeDrawTool) {
      const exitBtn = document.createElement('button');
      exitBtn.type = 'button';
      exitBtn.className = 'wb-mini-btn active';
      exitBtn.textContent = '退出绘制';
      exitBtn.addEventListener('click', () => {
        this.setDrawTool(null);
        rerender();
      });
      actions.appendChild(exitBtn);
    }
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'wb-mini-btn';
    clearBtn.textContent = '清空链/墙';
    clearBtn.disabled = this.session.links.length === 0 && this.session.edgeWalls.length === 0;
    clearBtn.addEventListener('click', () => {
      this.clearAllDrawingAnnotations();
      rerender();
    });
    actions.appendChild(clearBtn);
    inkRow.appendChild(actions);
    body.appendChild(inkRow);

    const tip = document.createElement('div');
    tip.className = 'wb-tip';
    tip.textContent =
      this.activeDrawTool === 'edge-wall'
        ? '格边画墙已激活：点击或沿格边拖拽画粗墙，重复即擦除（Esc 退出）'
        : this.activeDrawTool
          ? '画链模式已激活：拖拽或先后点两格连线，重复同一条即擦除（Esc 退出）'
          : '点选上方画链工具或「格边墙」开始绘制，支持撤回与跨端存档';
    body.appendChild(tip);
  }

  private buildQuickMarksPanel(body: HTMLElement, rerender: () => void): void {
    const grid = document.createElement('div');
    grid.className = 'marks-grid';
    for (const m of QUICK_MARKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mark-btn ink-text-${this.activeMarkColor}`;
      btn.innerHTML = `<span class="mk-sym">${m.icon}</span><span class="mk-lbl">${m.label}</span>`;
      btn.addEventListener('click', () => {
        this.stampQuickMark(m.id);
        rerender();
      });
      grid.appendChild(btn);
    }
    body.appendChild(grid);

    const inkRow = document.createElement('div');
    inkRow.className = 'ink-bar';
    const dots = document.createElement('div');
    dots.className = 'ink-dots';
    for (const c of INK_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ink-dot ink-${c.id}${this.activeMarkColor === c.id ? ' active' : ''}`;
      btn.setAttribute('aria-label', c.name);
      btn.addEventListener('click', () => {
        this.activeMarkColor = c.id;
        soundEngine.tap();
        rerender();
      });
      dots.appendChild(btn);
    }
    inkRow.appendChild(dots);

    const actions = document.createElement('div');
    actions.className = 'wb-sub-actions';
    const clrSel = document.createElement('button');
    clrSel.type = 'button';
    clrSel.className = 'wb-mini-btn';
    clrSel.textContent = '清选格';
    clrSel.addEventListener('click', () => {
      this.clearSelectedQuickMarks();
      rerender();
    });
    const clrAll = document.createElement('button');
    clrAll.type = 'button';
    clrAll.className = 'wb-mini-btn';
    clrAll.textContent = '清全盘';
    clrAll.disabled = Object.keys(this.session.cellMarks).length === 0;
    clrAll.addEventListener('click', () => {
      this.clearAllQuickMarks();
      rerender();
    });
    actions.appendChild(clrSel);
    actions.appendChild(clrAll);
    inkRow.appendChild(actions);
    body.appendChild(inkRow);
  }

  private buildCalc45Panel(body: HTMLElement, rerender: () => void): void {
    const { puzzle, values } = this.session;
    const n = puzzle.size;
    const unitFullSum = (n * (n + 1)) / 2; // 45 or 21
    const selected = this.getTargetCells();
    const selSet = new Set(selected);

    // Check if Killer cages are present
    const killerCages = puzzle.variant === 'killer' ? puzzle.constraints.killerCages ?? [] : [];
    const activeSingleCage =
      killerCages.length > 0 && this.selectedCell >= 0
        ? killerCages.find((c) => c.cells.includes(this.selectedCell)) ?? null
        : null;

    // Detect Killer cages fully covered by current multi-selection
    let coveredCagesSum = 0;
    let coveredCagesCount = 0;
    const coveredCells = new Set<number>();
    if (killerCages.length > 0 && selected.length > 1) {
      for (const cage of killerCages) {
        if (cage.cells.every((c) => selSet.has(c))) {
          coveredCagesSum += cage.sum;
          coveredCagesCount++;
          for (const c of cage.cells) coveredCells.add(c);
        }
      }
    }

    // Decide effective working cells & default target
    let workingCells = selected;
    let autoTarget = unitFullSum;
    let modeDesc = `已选 ${selected.length} 格`;

    if (selected.length <= 1 && activeSingleCage) {
      // Single cell in Killer Sudoku: inspect that Killer cage directly!
      workingCells = activeSingleCage.cells;
      autoTarget = activeSingleCage.sum;
      modeDesc = `当前杀手笼（${activeSingleCage.cells.length}格 = ${activeSingleCage.sum}）`;
    } else if (selected.length > 1) {
      // Auto-pick nearest multiple of 45 (or 21 for 6x6)
      const units = Math.max(1, Math.round(selected.length / n));
      autoTarget = units * unitFullSum;
      modeDesc = `选区 ${selected.length} 格`;
    }

    const activeTarget = this.calc45Target === 'auto' ? autoTarget : this.calc45Target;

    let filledSum = 0;
    const filledDigits: number[] = [];
    let uncoveredEmptyCount = 0;
    let uncoveredFilledSum = 0;

    for (const c of workingCells) {
      const v = values[c];
      if (v > 0) {
        filledSum += v;
        filledDigits.push(v);
      }
      if (!coveredCells.has(c)) {
        if (v > 0) uncoveredFilledSum += v;
        else uncoveredEmptyCount++;
      }
    }

    const accountedSum = coveredCagesCount > 0 ? coveredCagesSum + uncoveredFilledSum : filledSum;
    const remEmpty =
      coveredCagesCount > 0
        ? uncoveredEmptyCount
        : workingCells.filter((c) => values[c] === 0).length;
    const remSum = activeTarget - accountedSum;

    // Summary stats bar
    const statsHtml = `
      <div class="c45-stats">
        <div><span>${modeDesc}</span> · 已填和 <strong>${filledSum}</strong></div>
        ${
          coveredCagesCount > 0
            ? `<div class="c45-killer-line">含 ${coveredCagesCount} 个完整笼（笼和 <strong>${coveredCagesSum}</strong>），余 <strong>${remEmpty}</strong> 格</div>`
            : ''
        }
        <div class="c45-rem-row">
          <span>目标 <strong>${activeTarget}</strong> − 已计 <strong>${accountedSum}</strong> = </span>
          <strong class="c45-rem-val${remSum < 0 ? ' warn' : remSum === 0 && remEmpty === 0 ? ' ok' : ''}">
            ${remSum === 0 && remEmpty === 0 ? '✓ 0' : remSum}
          </strong>
          <span class="c45-empty-tag">（${remEmpty} 空格）</span>
        </div>
      </div>
    `;
    body.innerHTML = statsHtml;

    // Quick target presets: 45 / 90 / 135 / 笼和 + custom input + Copy to Margin button
    const targetRow = document.createElement('div');
    targetRow.className = 'c45-target-row';
    const presets: Array<{ label: string; val: number | 'auto' }> = [
      { label: '自动', val: 'auto' },
      { label: String(unitFullSum), val: unitFullSum },
      { label: String(unitFullSum * 2), val: unitFullSum * 2 },
      { label: String(unitFullSum * 3), val: unitFullSum * 3 },
    ];
    for (const p of presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `c45-preset-btn${this.calc45Target === p.val ? ' active' : ''}`;
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        this.calc45Target = p.val;
        this.calc45Custom = '';
        soundEngine.tap();
        rerender();
      });
      targetRow.appendChild(btn);
    }

    const customInput = document.createElement('input');
    customInput.type = 'text';
    customInput.inputMode = 'numeric';
    customInput.className = 'c45-custom-input';
    customInput.placeholder = '自定';
    customInput.maxLength = 3;
    customInput.value = this.calc45Custom;
    customInput.addEventListener('change', () => {
      const num = parseInt(customInput.value.trim(), 10);
      if (Number.isFinite(num) && num > 0 && num <= 405) {
        this.calc45Custom = String(num);
        this.calc45Target = num;
      } else {
        this.calc45Custom = '';
        this.calc45Target = 'auto';
      }
      rerender();
    });
    targetRow.appendChild(customInput);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'wb-mini-btn';
    copyBtn.textContent = '填入边栏';
    copyBtn.addEventListener('click', () => {
      const expr = accountedSum > 0 ? `${activeTarget}-${accountedSum}` : String(activeTarget);
      this.writeValueToMarginNote(expr);
    });
    targetRow.appendChild(copyBtn);
    body.appendChild(targetRow);

    // Valid combinations list for remEmpty empty cells summing to remSum (1 <= remEmpty <= n)
    if (remEmpty >= 1 && remEmpty <= n && remSum >= 1) {
      const allCombos = getKillerCombinations(remEmpty, remSum, n);
      // For single Killer cage, exclude digits already filled inside that cage
      const blockedDigits = new Set<number>(
        selected.length <= 1 && activeSingleCage ? filledDigits : []
      );
      const validCombos = allCombos.filter((arr) => !arr.some((d) => blockedDigits.has(d)));

      const comboHead = document.createElement('div');
      comboHead.className = 'c45-combo-head';
      comboHead.innerHTML = `
        <span>${remEmpty} 格和为 ${remSum} 的不重复组合（共 ${validCombos.length} 组）</span>
        ${validCombos.length === 1 ? '<span class="c45-unique-badge">✦ 唯一组合</span>' : ''}
      `;
      body.appendChild(comboHead);

      if (validCombos.length === 0) {
        const emptyMsg = document.createElement('div');
        emptyMsg.className = 'wb-tip';
        emptyMsg.textContent = '无符合条件的不重复数字组合';
        body.appendChild(emptyMsg);
      } else {
        const listEl = document.createElement('div');
        listEl.className = 'kh-combos';
        const elimSet =
          selected.length <= 1 && activeSingleCage
            ? new Set(this.session.killerEliminated[activeSingleCage.id] ?? [])
            : this.calc45Eliminated;

        for (const digits of validCombos.slice(0, 28)) {
          const key = digits.join('+');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `combo-pill${elimSet.has(key) ? ' eliminated' : ''}${
            validCombos.length === 1 ? ' is-unique' : ''
          }`;
          btn.textContent = key;
          btn.addEventListener('click', () => {
            if (selected.length <= 1 && activeSingleCage) {
              this.toggleKillerComboElim(activeSingleCage.id, key);
            } else {
              if (this.calc45Eliminated.has(key)) this.calc45Eliminated.delete(key);
              else this.calc45Eliminated.add(key);
              soundEngine.note();
            }
            rerender();
          });
          listEl.appendChild(btn);
        }
        body.appendChild(listEl);
      }
    }
  }

  private buildAssistPanel(body: HTMLElement, rerender: () => void): void {
    const hasBm = this.session.bookmark !== null;
    const hintPending = this.activeHint !== null;
    const prefs = this.store.preferences;

    body.innerHTML = `
      <div class="assist-btn-grid">
        <button type="button" class="tool-btn" id="as-auto-cand">
          <span class="tb-icon">✦</span>
          <span class="tb-label">自动候选</span>
        </button>
        <button type="button" class="tool-btn${hintPending ? ' active' : ''}" id="as-hint">
          <span class="tb-icon">${hintPending ? '✓' : '💡'}</span>
          <span class="tb-label">${hintPending ? '确认填入' : '教学提示'}</span>
        </button>
        <button type="button" class="tool-btn${hasBm ? ' active' : ''}" id="as-bm">
          <span class="tb-icon">${hasBm ? '⚑' : '⚐'}</span>
          <span class="tb-label">${hasBm ? '回到标记' : '立标快照'}</span>
        </button>
      </div>
      ${
        hasBm
          ? `<div class="bookmark-subbar">
              <span>⚑ 已保存分支快照</span>
              <div class="bm-actions">
                <button type="button" class="bm-mini-btn" id="as-bm-reset">重立</button>
                <button type="button" class="bm-mini-btn danger" id="as-bm-clear">清除</button>
              </div>
            </div>`
          : ''
      }
      <div class="assist-sub-label">实时查错档位</div>
      <div class="qp-seg" id="as-err-seg">
        <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'off' ? ' active' : ''}" data-mode="off">关闭</button>
        <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'conflict' ? ' active' : ''}" data-mode="conflict">规则冲突</button>
        <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'solution' ? ' active' : ''}" data-mode="solution">答案校对</button>
      </div>
      <div class="qp-toggles">
        <button type="button" class="qp-toggle-chip${prefs.largeFont ? ' active' : ''}" id="as-large-font">
          <span>大字护眼</span>
          <strong>${prefs.largeFont ? '开' : '关'}</strong>
        </button>
        <button type="button" class="qp-toggle-chip${prefs.soundEnabled ? ' active' : ''}" id="as-sound">
          <span>木石音效</span>
          <strong>${prefs.soundEnabled ? '开' : '关'}</strong>
        </button>
      </div>
    `;

    body.querySelector('#as-auto-cand')?.addEventListener('click', () => {
      this.fillAutoCandidates();
      rerender();
    });
    body.querySelector('#as-hint')?.addEventListener('click', () => {
      this.handleHintAction();
      rerender();
    });
    body.querySelector('#as-bm')?.addEventListener('click', () => {
      if (hasBm) this.handleBookmarkRestore();
      else this.handleBookmarkSet();
      rerender();
    });
    body.querySelector('#as-bm-reset')?.addEventListener('click', () => {
      this.handleBookmarkSet();
      rerender();
    });
    body.querySelector('#as-bm-clear')?.addEventListener('click', () => {
      this.handleBookmarkClear();
      rerender();
    });
    body.querySelectorAll('#as-err-seg .qp-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.preferences.errorCheckMode = (btn as HTMLElement).dataset.mode as ErrorCheckMode;
        saveStore(this.store);
        soundEngine.tap();
        this.renderBoard();
        rerender();
      });
    });
    body.querySelector('#as-large-font')?.addEventListener('click', () => {
      this.store.preferences.largeFont = !this.store.preferences.largeFont;
      saveStore(this.store);
      this.applyAppearance();
      soundEngine.tap();
      rerender();
    });
    body.querySelector('#as-sound')?.addEventListener('click', () => {
      this.store.preferences.soundEnabled = !this.store.preferences.soundEnabled;
      soundEngine.setEnabled(this.store.preferences.soundEnabled);
      saveStore(this.store);
      if (this.store.preferences.soundEnabled) soundEngine.tap();
      rerender();
    });
  }

  private renderWorkbench(): void {
    this.buildWorkbenchPanels(this.rightWorkbenchEl, false);
  }

  private renderMobileDock(): void {
    const isFast = this.store.preferences.inputDirection === 'digit-first';
    this.directionBtnMobileEl.textContent = isFast ? '⚡ 快填' : '👆 选格';
    this.directionBtnMobileEl.classList.toggle('is-fast', isFast);

    const multiCount = this.selectedCells.size;
    this.multiBtnMobileEl.textContent = this.multiSelectMode
      ? multiCount > 1
        ? `☑${multiCount}`
        : '☑多选'
      : '☐多选';
    this.multiBtnMobileEl.classList.toggle('active', this.multiSelectMode);
    this.multiBtnMobileEl.setAttribute('aria-pressed', String(this.multiSelectMode));

    const modes: Array<{ id: EntryMode; label: string }> = [
      { id: 'value', label: '填数' },
      { id: 'center', label: '候选' },
      { id: 'corner', label: '角落' },
      { id: 'color', label: '涂色' },
    ];
    this.modeSwitchMobileEl.innerHTML = '';
    for (const m of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mode-tab${this.entryMode === m.id ? ' active' : ''}`;
      btn.textContent = m.label;
      btn.addEventListener('click', () => this.setEntryMode(m.id));
      this.modeSwitchMobileEl.appendChild(btn);
    }

    const canUndo = this.session.undoStack.length > 0;
    const canRedo = this.session.redoStack.length > 0;
    const hintPending = this.activeHint !== null;
    const anyProActive =
      this.activeDrawTool !== null ||
      this.highlightedDigits.size > 0 ||
      this.highlightBivalue ||
      this.session.bookmark !== null;

    this.toolRowMobileEl.innerHTML = '';
    const mobileTools: Array<{
      label: string;
      icon: string;
      disabled?: boolean;
      highlight?: boolean;
      onClick: () => void;
    }> = [
      { label: '撤回', icon: '↶', disabled: !canUndo, onClick: () => this.undo() },
      { label: '重做', icon: '↷', disabled: !canRedo, onClick: () => this.redo() },
      { label: '擦除', icon: '⌫', onClick: () => this.eraseSelected() },
      {
        label: hintPending ? '填入提示' : '工具箱',
        icon: hintPending ? '✓' : '🧰',
        highlight: hintPending || anyProActive,
        onClick: () => (hintPending ? this.handleHintAction() : this.openMobileToolboxModal()),
      },
    ];
    for (const t of mobileTools) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mobile-tool-btn${t.highlight ? ' active' : ''}`;
      if (t.disabled) btn.disabled = true;
      btn.innerHTML = `<span>${t.icon}</span><small>${t.label}</small>`;
      btn.addEventListener('click', t.onClick);
      this.toolRowMobileEl.appendChild(btn);
    }

    const n = this.session.puzzle.size;
    const placed = new Array<number>(n + 1).fill(0);
    for (const v of this.session.values) {
      if (v >= 1 && v <= n) placed[v]++;
    }
    this.numpadMobileEl.innerHTML = '';
    this.numpadMobileEl.dataset.size = String(n);
    for (let d = 1; d <= n; d++) {
      const rem = Math.max(0, n - placed[d]);
      const isDone = placed[d] >= n;
      const isLocked =
        isFast && !this.multiSelectMode && this.lockedDigit === d && this.entryMode !== 'color';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `num-key${isDone ? ' exhausted' : ''}${isLocked ? ' locked' : ''}`;
      btn.innerHTML = `
        <span class="nk-digit">${d}</span>
        <span class="nk-rem">${isDone ? '✓' : rem}</span>
      `;
      btn.addEventListener('click', () => this.handleDigitAction(d));
      this.numpadMobileEl.appendChild(btn);
    }
  }

  private renderMobileContextStrip(): void {
    const el = this.contextStripMobileEl;
    el.innerHTML = '';

    if (this.activeMarginNote) {
      const { axis, index } = this.activeMarginNote;
      const label = axis === 'row' ? `第 ${index + 1} 行边栏` : `第 ${COL_LABELS[index]} 列边栏`;
      el.classList.add('visible');
      el.innerHTML = `
        <div class="mobile-margin-banner">
          <span>✎ <strong>${label}</strong>（点数字键追加）</span>
          <div class="mhb-actions">
            <button type="button" class="omni-btn ghost xs" id="mm-clear">清空</button>
            <button type="button" class="omni-btn primary xs" id="mm-done">完成</button>
          </div>
        </div>
      `;
      el.querySelector('#mm-clear')?.addEventListener('click', () => this.backspaceActiveMarginNote(true));
      el.querySelector('#mm-done')?.addEventListener('click', () => this.exitMarginNote());
      return;
    }

    if (this.activeDrawTool) {
      const meta = DRAW_TOOLS.find((t) => t.id === this.activeDrawTool);
      el.classList.add('visible');
      el.innerHTML = `
        <div class="mobile-margin-banner">
          <span>✏ <strong>${meta?.label ?? '绘制'}</strong>中 · 拖动或点击绘制</span>
          <button type="button" class="omni-btn primary xs" id="mm-exit-draw">退出</button>
        </div>
      `;
      el.querySelector('#mm-exit-draw')?.addEventListener('click', () => this.setDrawTool(null));
      return;
    }

    if (this.activeHint) {
      const h = this.activeHint;
      el.classList.add('visible');
      el.innerHTML = `
        <div class="mobile-hint-banner">
          <div class="mhb-text"><strong>💡 ${h.title}：</strong>${h.explanation}</div>
          <div class="mhb-actions">
            <button type="button" class="omni-btn primary xs" id="m-hint-apply">填入 ${h.digit}</button>
            <button type="button" class="omni-btn ghost xs" id="m-hint-close">✕</button>
          </div>
        </div>
      `;
      el.querySelector('#m-hint-apply')?.addEventListener('click', () => this.handleHintAction());
      el.querySelector('#m-hint-close')?.addEventListener('click', () => {
        this.activeHint = null;
        this.renderBoard();
        this.renderMobileDock();
        this.renderMobileContextStrip();
      });
      return;
    }

    el.classList.remove('visible');
  }

  private toggleKillerComboElim(cageId: number, comboKey: string): void {
    this.pushUndo();
    const list = this.session.killerEliminated[cageId] ?? [];
    const idx = list.indexOf(comboKey);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(comboKey);
    this.session.killerEliminated[cageId] = list;
    soundEngine.note();
    this.persist();
    this.renderWorkbench();
  }

  // ==================== MODALS ====================

  private openMobileToolboxModal(): void {
    const body = document.createElement('div');
    body.className = 'mobile-toolbox-body';
    this.buildWorkbenchPanels(body, true);
    this.modals.openCustom({
      title: '🧰 专业数独工具箱',
      subtitle: '所有模块均可单独展开或收起，状态自动记忆',
      body,
    });
  }

  private openRuleModal(): void {
    const v = VARIANT_MAP[this.session.puzzle.variant];
    const body = document.createElement('div');
    body.className = 'rule-modal-body';
    body.innerHTML = `
      <div class="rule-hero">
        <span class="rule-hero-icon">${v.accentIcon}</span>
        <div>
          <div class="rule-hero-name">${v.name} <small>${v.enName}</small></div>
          <div class="rule-hero-tag">${v.tag}</div>
        </div>
      </div>
      <p class="rule-detail-p">${v.ruleDetail}</p>
      <div class="rule-tips-box">
        <div><strong>专业工作台操控说明：</strong></div>
        <ul>
          <li>右侧工作台支持 <strong>简洁模式 ⇄ 全部展开</strong> 一键切换，每个模块均可独立折叠，偏好自动保存。</li>
          <li><strong>数字高亮 & XY 双值格</strong>、<strong>9色整格 + 8色单个候选涂色</strong>、<strong>画链/箭头/格边画墙</strong>、<strong>快速符号</strong> 与 <strong>45法则选区计算器</strong> 全部支持撤回与跨端存档。</li>
          <li>棋盘右侧与底边栏格可直接输入数字或 <code>45-17-14</code> 自动显示 <code>=14</code>。</li>
          <li>键盘 <strong>1~9</strong> 填数、<strong>Shift+1~9</strong> 瞬时候选、<strong>Ctrl+1~9</strong> 角落、<strong>Space</strong> 切模式、<strong>M</strong> 多选。</li>
        </ul>
      </div>
    `;
    this.modals.openCustom({ title: '规则与工作台说明', body });
  }

  private openVariantDrawerModal(): void {
    const body = document.createElement('div');
    body.className = 'drawer-modal-body';

    const today = getTodayDateString();
    const spec = getDailyChallengeSpec(today);
    const dailyDone = Boolean(this.store.dailyCompleted[today]);

    let selectedVariant = this.session.puzzle.variant;
    let selectedDiff = this.session.puzzle.difficulty;

    const renderDrawer = (): void => {
      body.innerHTML = `
        <button type="button" class="daily-card drawer-daily${this.isDailyMode ? ' active' : ''}" id="dr-daily">
          <div class="daily-card-top">
            <span class="daily-pill">✦ 每日精选</span>
            <span class="daily-date">${today}</span>
          </div>
          <div class="daily-card-main">
            <span class="daily-vname">${VARIANT_MAP[spec.variant].name} · ${safeDiffName(spec.difficulty)}级</span>
            <span class="daily-status ${dailyDone ? 'done' : ''}">${dailyDone ? '✓ 已打卡' : '立即挑战'}</span>
          </div>
        </button>

        <div class="drawer-label">选择变体（共 ${VARIANTS.length} 种，圆点 = 有未完残局）</div>
        <div class="drawer-variant-grid" id="dr-variants"></div>

        <div class="drawer-label">选择难度并开新局（当前：${safeDiffName(selectedDiff)}级）</div>
        <div class="diff-row drawer-diff" id="dr-diffs"></div>

        <div class="drawer-actions">
          <button type="button" class="omni-btn primary flex-1" id="dr-new">新开一局</button>
          <button type="button" class="omni-btn ghost flex-1" id="dr-restart">重开本盘</button>
        </div>
      `;

      body.querySelector('#dr-daily')?.addEventListener('click', () => {
        close();
        this.startOrResumeDaily();
      });

      const vGrid = body.querySelector('#dr-variants')!;
      for (const v of VARIANTS) {
        const saved = this.store.sessions[v.id];
        const hasSaved = Boolean(saved && !saved.completed && hasSessionProgress(saved));
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `variant-chip${selectedVariant === v.id && !this.isDailyMode ? ' active' : ''}`;
        btn.innerHTML = `
          <span class="vc-icon">${v.accentIcon}</span>
          <span class="vc-name">${v.shortName}</span>
          ${hasSaved ? '<span class="vc-dot"></span>' : ''}
        `;
        btn.addEventListener('click', () => {
          close();
          this.switchVariant(v.id);
        });
        vGrid.appendChild(btn);
      }

      const dRow = body.querySelector('#dr-diffs')!;
      for (const d of DIFFICULTIES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `diff-chip${selectedDiff === d.id ? ' active' : ''}`;
        btn.textContent = d.name;
        btn.addEventListener('click', () => {
          selectedDiff = d.id;
          renderDrawer();
        });
        dRow.appendChild(btn);
      }

      body.querySelector('#dr-new')?.addEventListener('click', () => {
        close();
        void this.promptNewGame(selectedVariant, selectedDiff);
      });
      body.querySelector('#dr-restart')?.addEventListener('click', () => {
        close();
        void this.promptRestartCurrent();
      });
    };

    const close = this.modals.openCustom({
      title: '切换数独变体与难度',
      subtitle: `${VARIANTS.length} 种变体各自独立保留残局进度`,
      body,
    });
    renderDrawer();
  }

  private openSettingsModal(): void {
    const body = document.createElement('div');
    body.className = 'settings-modal-body';

    const renderSettings = (): void => {
      const p = this.store.preferences;
      body.innerHTML = `
        <div class="setting-group">
          <div class="setting-label">护眼视觉主题</div>
          <div class="theme-cards">
            <button type="button" class="theme-card t-paper${p.theme === 'paper' ? ' active' : ''}" data-theme="paper">
              <span class="tc-dot"></span><span>温润宣纸</span>
            </button>
            <button type="button" class="theme-card t-bamboo${p.theme === 'bamboo' ? ' active' : ''}" data-theme="bamboo">
              <span class="tc-dot"></span><span>静谧青竹</span>
            </button>
            <button type="button" class="theme-card t-night${p.theme === 'night' ? ' active' : ''}" data-theme="night">
              <span class="tc-dot"></span><span>深色夜览</span>
            </button>
          </div>
        </div>

        <div class="setting-group">
          <div class="setting-label">实时查错档位</div>
          <div class="qp-seg" id="st-err-seg">
            <button type="button" class="qp-seg-btn${p.errorCheckMode === 'off' ? ' active' : ''}" data-mode="off">关闭（纯硬核）</button>
            <button type="button" class="qp-seg-btn${p.errorCheckMode === 'conflict' ? ' active' : ''}" data-mode="conflict">仅标规则冲突</button>
            <button type="button" class="qp-seg-btn${p.errorCheckMode === 'solution' ? ' active' : ''}" data-mode="solution">比对终盘标错</button>
          </div>
        </div>

        <div class="setting-switches">
          <label class="switch-row">
            <span>大字护眼模式（放大盘面与键盘字号）</span>
            <input type="checkbox" id="st-large" ${p.largeFont ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>温润木石 WebAudio 音效</span>
            <input type="checkbox" id="st-sound" ${p.soundEnabled ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>填入正式数字后自动清理关联冲突草稿</span>
            <input type="checkbox" id="st-autoclean" ${p.autoCleanNotes ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>横竖行列定位框架与变体关联高亮</span>
            <input type="checkbox" id="st-peers" ${p.highlightPeers ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>全局高亮相同数字及对应草稿候选</span>
            <input type="checkbox" id="st-same" ${p.highlightSameDigit ? 'checked' : ''} />
          </label>
        </div>

        <div class="setting-footer-note">
          万象数独 · Omni Sudoku ${APP_VERSION} · ${APP_AUTHOR}
        </div>
      `;

      body.querySelectorAll('.theme-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.store.preferences.theme = (btn as HTMLElement).dataset.theme as ThemeId;
          saveStore(this.store);
          this.applyAppearance();
          soundEngine.tap();
          renderSettings();
        });
      });

      body.querySelectorAll('#st-err-seg .qp-seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.store.preferences.errorCheckMode = (btn as HTMLElement).dataset.mode as ErrorCheckMode;
          saveStore(this.store);
          soundEngine.tap();
          this.renderBoard();
          this.renderWorkbench();
          renderSettings();
        });
      });

      const bindChk = (id: string, key: keyof typeof p, extra?: () => void) => {
        const input = body.querySelector(id) as HTMLInputElement | null;
        input?.addEventListener('change', () => {
          (this.store.preferences[key] as boolean) = input.checked;
          saveStore(this.store);
          extra?.();
          this.renderBoard();
          this.renderWorkbench();
        });
      };

      bindChk('#st-large', 'largeFont', () => this.applyAppearance());
      bindChk('#st-sound', 'soundEnabled', () => soundEngine.setEnabled(this.store.preferences.soundEnabled));
      bindChk('#st-autoclean', 'autoCleanNotes');
      bindChk('#st-peers', 'highlightPeers');
      bindChk('#st-same', 'highlightSameDigit');
    };

    renderSettings();
    this.modals.openCustom({ title: '工作台偏好设置', body });
  }

  private openLeaderboardModal(): void {
    let variantFilter: VariantId | 'all' = 'all';
    let diffFilter: Difficulty | 'all' = 'all';

    const body = document.createElement('div');
    body.className = 'rank-modal-body';

    const renderRank = (): void => {
      const list = getTopRecords(this.store, variantFilter, diffFilter, 50);
      const dailyDates = Object.keys(this.store.dailyCompleted).sort().reverse();

      body.innerHTML = `
        <div class="rank-summary-bar">
          <span>累计通关 <strong>${this.store.records.length}</strong> 局</span>
          <span>每日精选打卡 <strong>${dailyDates.length}</strong> 天</span>
        </div>

        <div class="rank-filter-section">
          <div class="rf-pills" id="rk-diff-pills">
            <button type="button" class="rf-pill${diffFilter === 'all' ? ' active' : ''}" data-diff="all">全部难度</button>
            ${DIFFICULTIES.map(
              (d) =>
                `<button type="button" class="rf-pill${diffFilter === d.id ? ' active' : ''}" data-diff="${d.id}">${d.name}级</button>`
            ).join('')}
          </div>
          <div class="rf-pills variant-scroll" id="rk-var-pills">
            <button type="button" class="rf-pill${variantFilter === 'all' ? ' active' : ''}" data-var="all">全部变体</button>
            ${VARIANTS.map(
              (v) =>
                `<button type="button" class="rf-pill${variantFilter === v.id ? ' active' : ''}" data-var="${v.id}">${v.shortName}</button>`
            ).join('')}
          </div>
        </div>

        <div class="rank-table-wrap">
          ${
            list.length === 0
              ? '<div class="rank-empty">当前筛选条件下暂无通关记录，完成一局即可上榜！</div>'
              : `<table class="rank-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>变体</th>
                      <th>难度</th>
                      <th>用时</th>
                      <th>辅助 / 错</th>
                      <th>日期</th>
                      <th class="rk-act-col">战报</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${list
                      .map((r, i) => {
                        const dt = new Date(r.completedAt);
                        const ds = `${dt.getMonth() + 1}/${dt.getDate()}`;
                        return `<tr>
                          <td class="rk-num">${i + 1}</td>
                          <td>${VARIANT_MAP[r.variant].shortName}${r.dailyDate ? ' ✦' : ''}</td>
                          <td><span class="rk-diff">${safeDiffName(r.difficulty)}</span></td>
                          <td class="rk-time">${formatDuration(r.elapsedSeconds)}</td>
                          <td class="rk-meta">提${r.hintsUsed} · 错${r.mistakes}</td>
                          <td class="rk-date">${ds}</td>
                          <td class="rk-act-col"><button type="button" class="rk-poster-btn" data-rec-id="${r.id}">存图</button></td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>`
          }
        </div>
      `;

      body.querySelectorAll('#rk-diff-pills .rf-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          diffFilter = (btn as HTMLElement).dataset.diff as Difficulty | 'all';
          renderRank();
        });
      });
      body.querySelectorAll('#rk-var-pills .rf-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          variantFilter = (btn as HTMLElement).dataset.var as VariantId | 'all';
          renderRank();
        });
      });
      body.querySelectorAll('.rk-poster-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const recId = (btn as HTMLElement).dataset.recId;
          const rec = list.find((item) => item.id === recId);
          if (rec) this.openRecordPosterPreviewModal(rec);
        });
      });
    };

    renderRank();
    this.modals.openCustom({
      title: '本地 Top 50 极速记录榜',
      subtitle: '按变体与难度筛选历史最快通关战绩',
      wide: true,
      body,
    });
  }

  private openSaveTransferModal(): void {
    this.persist();
    const saveCode = exportSaveCode(this.store);
    const body = document.createElement('div');
    body.className = 'transfer-modal-body';

    body.innerHTML = `
      <div class="transfer-section">
        <div class="ts-title">导出全量存档（13 变体残局 + 画链/墙/涂色 + 边栏手记 + Top 50 + 设置）</div>
        <textarea class="omni-textarea" id="tr-export-code" readonly rows="3">${saveCode}</textarea>
        <div class="ts-actions">
          <button type="button" class="omni-btn primary sm" id="tr-copy-btn">复制 OMNI1: 存档码</button>
          <button type="button" class="omni-btn ghost sm" id="tr-dl-json-btn">下载 .json 备份文件</button>
        </div>
      </div>

      <div class="transfer-divider"></div>

      <div class="transfer-section">
        <div class="ts-title">导入跨端存档（支持粘贴 OMNI1: 存档码或选择 .json 文件）</div>
        <textarea class="omni-textarea" id="tr-import-input" rows="3" placeholder="在此粘贴 OMNI1:... 单行存档码"></textarea>
        <div class="ts-actions">
          <button type="button" class="omni-btn primary sm" id="tr-verify-code-btn">核验存档码</button>
          <label class="omni-btn ghost sm file-upload-label">
            选择 .json 文件
            <input type="file" id="tr-file-input" accept=".json,.txt" hidden />
          </label>
        </div>
        <div class="tr-preview-box" id="tr-preview-box"></div>
      </div>
    `;

    const close = this.modals.openCustom({
      title: '跨浏览器 / 手机端存档管理',
      subtitle: '含 FNV-1a 防篡改校验与跨游戏识别，核验确认后覆盖本地',
      wide: true,
      body,
    });

    const previewBox = body.querySelector('#tr-preview-box') as HTMLElement;

    const showParseResult = (res: ParseSaveResult): void => {
      if (!res.ok) {
        previewBox.innerHTML = `<div class="tr-error">✕ ${res.error}</div>`;
        soundEngine.conflict();
        return;
      }
      const s = res.summary;
      const expTime = s.exportedAt
        ? new Date(s.exportedAt).toLocaleString('zh-CN')
        : '未知时间';
      previewBox.innerHTML = `
        <div class="tr-ok-card">
          <div class="tr-ok-title">✓ 校验通过 · 万象数独 ${s.appVersion} 存档预览</div>
          <div class="tr-ok-grid">
            <div>导出时间：<strong>${expTime}</strong></div>
            <div>护眼主题：<strong>${s.theme}</strong></div>
            <div>进行中残局：<strong>${s.activeVariants.length > 0 ? s.activeVariants.join('、') : '无'}</strong>${s.hasDailyInProgress ? '（含每日精选）' : ''}</div>
            <div>极速记录：<strong>${s.recordCount} 条</strong> · 每日打卡：<strong>${s.dailyCompletedCount} 天</strong></div>
          </div>
          <div class="tr-ok-warn">确认导入将覆盖当前浏览器的本地数据，且不可撤销。</div>
          <button type="button" class="omni-btn danger sm" id="tr-confirm-import">确认覆盖本地存档</button>
        </div>
      `;
      previewBox.querySelector('#tr-confirm-import')?.addEventListener('click', () => {
        this.store = res.store;
        saveStore(this.store);
        soundEngine.setEnabled(this.store.preferences.soundEnabled);
        this.applyAppearance();
        close();
        this.loadOrStartVariant(
          this.store.preferences.lastVariant,
          this.store.preferences.lastDifficulty,
          false
        );
        soundEngine.chime();
        this.modals.toast('存档已核验并成功导入！', 'success', 2600);
      });
    };

    body.querySelector('#tr-copy-btn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(saveCode);
        this.modals.toast('已复制 OMNI1: 存档码到剪贴板', 'success', 2000);
      } catch {
        const ta = body.querySelector('#tr-export-code') as HTMLTextAreaElement;
        ta.select();
        document.execCommand('copy');
        this.modals.toast('已选中并复制存档码', 'success', 2000);
      }
    });

    body.querySelector('#tr-dl-json-btn')?.addEventListener('click', () => {
      const jsonStr = exportSaveJson(this.store);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `omni-sudoku-backup-${getTodayDateString()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.modals.toast('已开始下载 .json 备份文件', 'success', 2000);
    });

    body.querySelector('#tr-verify-code-btn')?.addEventListener('click', () => {
      const val = (body.querySelector('#tr-import-input') as HTMLTextAreaElement).value;
      showParseResult(parseSaveCode(val));
    });

    body.querySelector('#tr-file-input')?.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        showParseResult(parseSaveJson(String(reader.result ?? '')));
      };
      reader.readAsText(file);
    });
  }

  private openRecordPosterPreviewModal(record: RecordEntry): void {
    const vMeta = VARIANT_MAP[record.variant];
    const diffLabel = safeDiffName(record.difficulty);
    const posterUrl = renderRecordPosterDataUrl(record, this.store.preferences.theme);

    const body = document.createElement('div');
    body.className = 'victory-modal-body';
    body.innerHTML = `
      <div class="poster-preview-wrap">
        <img class="poster-preview-img" src="${posterUrl}" alt="万象数独战绩卡片" />
      </div>
    `;

    const footer = document.createElement('div');
    footer.className = 'omni-modal-actions';
    footer.innerHTML = `
      <button type="button" class="omni-btn ghost sm" id="rp-back">返回极速榜</button>
      <button type="button" class="omni-btn primary sm" id="rp-dl">保存战绩图 PNG</button>
    `;

    this.modals.openCustom({
      title: `${vMeta.name} · ${diffLabel}级 战绩图`,
      subtitle: `用时 ${formatDuration(record.elapsedSeconds)} · 1080×720 主题海报`,
      wide: true,
      body,
      footer,
    });

    footer.querySelector('#rp-back')?.addEventListener('click', () => {
      this.openLeaderboardModal();
    });
    footer.querySelector('#rp-dl')?.addEventListener('click', () => {
      const d = new Date(record.completedAt);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const a = document.createElement('a');
      a.href = posterUrl;
      a.download = `omni-sudoku-${record.variant}-${record.difficulty}-${ds}.png`;
      a.click();
      this.modals.toast('已保存 1080×720 战绩图 PNG', 'success', 2000);
    });
  }

  private openVictoryModal(): void {
    const { puzzle } = this.session;
    const vMeta = VARIANT_MAP[puzzle.variant];
    const diffLabel = safeDiffName(puzzle.difficulty);

    const badges: string[] = [];
    if (this.session.mistakes === 0) badges.push('✦ 零错通关');
    if (this.session.hintsUsed === 0) badges.push('✦ 零提示纯推理');
    if (this.store.preferences.errorCheckMode === 'off') badges.push('✦ 纯硬核模式');
    if (puzzle.dailyDate) badges.push(`✦ 每日精选 ${puzzle.dailyDate}`);
    if (!this.session.autoCandidatesUsed) badges.push('✦ 手动草稿');
    if (badges.length === 0) badges.push('✦ 唯一解完解');

    const body = document.createElement('div');
    body.className = 'victory-modal-body';
    body.innerHTML = `
      <div class="victory-stats-strip">
        <div class="vs-item"><small>变体</small><strong>${vMeta.name}</strong></div>
        <div class="vs-item"><small>难度</small><strong>${diffLabel}级</strong></div>
        <div class="vs-item"><small>用时</small><strong>${formatDuration(this.session.elapsedSeconds)}</strong></div>
        <div class="vs-item"><small>提示 / 错</small><strong>${this.session.hintsUsed} / ${this.session.mistakes}</strong></div>
      </div>
      <div class="victory-badges-row">
        ${badges.map((b) => `<span class="victory-badge">${b}</span>`).join('')}
      </div>
      <p class="victory-note">本局成绩已记入「极速榜 Top 50」，如需导出战绩图可在极速榜对应记录中点击「存图」。</p>
    `;

    const footer = document.createElement('div');
    footer.className = 'omni-modal-actions victory-actions';
    footer.innerHTML = `
      <button type="button" class="omni-btn ghost" id="vic-close">关闭</button>
      <button type="button" class="omni-btn ghost" id="vic-rank">查看极速榜</button>
      <button type="button" class="omni-btn primary" id="vic-next">新开一局</button>
    `;

    const close = this.modals.openCustom({
      title: '✦ 恭喜通关！',
      subtitle: `${vMeta.name} · ${diffLabel}级 唯一解完美达成`,
      body,
      footer,
    });

    footer.querySelector('#vic-close')?.addEventListener('click', () => close());
    footer.querySelector('#vic-rank')?.addEventListener('click', () => {
      close();
      this.openLeaderboardModal();
    });
    footer.querySelector('#vic-next')?.addEventListener('click', () => {
      close();
      this.loadOrStartVariant(puzzle.variant, puzzle.difficulty, true);
    });
  }
}
