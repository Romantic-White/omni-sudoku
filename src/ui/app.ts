import type {
  BoardSnapshot,
  Difficulty,
  EntryMode,
  ErrorCheckMode,
  GameSession,
  HintResult,
  LineScratchNote,
  PersistedStore,
  RecordEntry,
  ThemeId,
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
  validateCompletedBoard,
} from '../core/solver.ts';
import { getKillerComboListForCage } from '../core/killerCombos.ts';
import { findTeachingHint } from '../core/hintEngine.ts';
import {
  addCompletionRecord,
  createFreshSession,
  getTopRecords,
  loadStore,
  normalizeSessionScratchpad,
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
import { BoardRenderer } from './boardRenderer.ts';
import { ModalManager } from './modals.ts';

const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] as const;

const COLOR_SWATCHES = [
  { id: 1, name: '琥珀暖黄' },
  { id: 2, name: '胭脂浅绯' },
  { id: 3, name: '晴空淡蓝' },
  { id: 4, name: '青竹薄荷' },
  { id: 5, name: '丁香柔紫' },
  { id: 6, name: '杏桃暖橘' },
] as const;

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

function noteHasContent(note: LineScratchNote | undefined): boolean {
  if (!note) return false;
  return note.digitsMask !== 0 || note.memo.trim().length > 0;
}

function sumMaskDigits(mask: number, size: number): number {
  let sum = 0;
  for (let d = 1; d <= size; d++) {
    if (mask & (1 << d)) sum += d;
  }
  return sum;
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

function captureSnapshot(session: GameSession): BoardSnapshot {
  return {
    values: session.values.slice(),
    centerNotes: session.centerNotes.slice(),
    cornerNotes: session.cornerNotes.slice(),
    colors: session.colors.slice(),
    killerEliminated: cloneKillerEliminated(session.killerEliminated),
  };
}

function applySnapshot(session: GameSession, snap: BoardSnapshot): void {
  session.values = snap.values.slice();
  session.centerNotes = snap.centerNotes.slice();
  session.cornerNotes = snap.cornerNotes.slice();
  session.colors = snap.colors.slice();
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
  if (session.scratchpad) {
    if (session.scratchpad.rows.some(noteHasContent) || session.scratchpad.cols.some(noteHasContent)) {
      return true;
    }
  }
  return false;
}

interface LineMathStats {
  fullSum: number;
  filledSum: number;
  remainingSum: number;
  filledCount: number;
  presentMask: number;
  missingDigits: number[];
  note: LineScratchNote;
  pickedSum: number;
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
  private lockedDigit = 1;
  private entryMode: EntryMode = 'value';
  private activeColor = 1;
  private activeHint: HintResult | null = null;
  private paused = false;
  private timerHandle: number | null = null;

  /** Custom desktop variant dropdown open state */
  private variantMenuOpen = false;
  /** Collapsible assist tools drawer (collapsed by default!) */
  private assistOpen = false;
  /** Drag paint target state for color / fast-note painting */
  private dragPaintValue: number | null = null;
  /** Whether current drag should add cells into multi-selection */
  private dragAddMulti = false;

  /** Row & Column Scratchpad focus state */
  private scratchAxis: 'row' | 'col' = 'row';
  private scratchRow = 0;
  private scratchCol = 0;

  // Cached DOM references
  private dropdownWrapEl!: HTMLElement;
  private dropdownTriggerEl!: HTMLButtonElement;
  private dropdownPanelEl!: HTMLElement;
  private statusTimerEl!: HTMLElement;
  private mobileTimerEl!: HTMLElement;
  private mobileVariantBtnEl!: HTMLButtonElement;
  private ruleStripEl!: HTMLElement;
  private multiSelectBadgeEl!: HTMLElement;
  private numpadDesktopEl!: HTMLElement;
  private numpadMobileEl!: HTMLElement;
  private modeSwitchDesktopEl!: HTMLElement;
  private modeSwitchMobileEl!: HTMLElement;
  private directionBtnDesktopEl!: HTMLButtonElement;
  private directionBtnMobileEl!: HTMLButtonElement;
  private multiBtnDesktopEl!: HTMLButtonElement;
  private multiBtnMobileEl!: HTMLButtonElement;
  private colorBarDesktopEl!: HTMLElement;
  private colorBarMobileEl!: HTMLElement;
  private manualToolsDesktopEl!: HTMLElement;
  private assistToggleBtnEl!: HTMLButtonElement;
  private assistBodyEl!: HTMLElement;
  private scratchpadDesktopEl!: HTMLElement;
  private mobileScratchStripEl!: HTMLElement;
  private toolRowMobileEl!: HTMLElement;
  private contextPanelDesktopEl!: HTMLElement;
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

        <!-- Focused 2-Column Desktop Studio (Center Giant 612×612 Board + Right Pure Console) -->
        <div class="workspace-layout">
          <main class="center-stage">
            <div class="board-frame-wrap">
              <div id="board-mount"></div>
            </div>

            <div class="stage-footer-row">
              <div class="stage-rule-strip" id="stage-rule-strip"></div>
              <div class="multi-select-badge" id="multi-select-badge"></div>
            </div>

            <!-- Mobile Compact Scratchpad Live Bar + Contextual Strip -->
            <div class="mobile-scratch-strip" id="mobile-scratch-strip"></div>
            <div class="mobile-context-strip" id="mobile-context-strip"></div>
            <div class="mobile-color-bar" id="mobile-color-bar"></div>
          </main>

          <!-- Desktop Right Pure Solving Console -->
          <aside class="right-panel">
            <div class="panel-card compact-card">
              <div class="input-header-row">
                <div class="input-top-split">
                  <button type="button" class="direction-toggle" id="desktop-dir-btn"></button>
                  <button type="button" class="multi-toggle-btn" id="desktop-multi-btn" aria-pressed="false">☑ 多选</button>
                </div>
                <div class="entry-mode-tabs" id="desktop-entry-modes"></div>
              </div>
              <div class="color-palette-bar" id="desktop-color-bar"></div>
              <div class="numpad-grid" id="desktop-numpad"></div>
              <div class="manual-tool-row" id="desktop-manual-tools"></div>
            </div>

            <!-- Dedicated Row & Column Calculation Scratchpad -->
            <div class="panel-card compact-card scratchpad-card" id="desktop-scratchpad-card"></div>

            <!-- Collapsible Assist Drawer (Folded by default) -->
            <div class="panel-card assist-drawer-card">
              <button type="button" class="assist-drawer-trigger" id="desktop-assist-toggle" aria-expanded="false">
                <span class="adt-left">🧰 辅助工具</span>
                <span class="adt-right"><span class="adt-hint">按需展开</span> <span class="adt-caret">▾</span></span>
              </button>
              <div class="assist-drawer-body" id="desktop-assist-body"></div>
            </div>

            <!-- Contextual Panel (Active Teaching Hint / Killer Sum Helper / Compact Shortcut Strip) -->
            <div class="panel-card compact-card context-card" id="desktop-context-panel"></div>
          </aside>
        </div>

        <!-- Mobile Bottom Dock (< 960px) -->
        <section class="mobile-dock">
          <div class="mobile-mode-row">
            <button type="button" class="direction-toggle compact" id="mobile-dir-btn"></button>
            <button type="button" class="multi-toggle-btn compact" id="mobile-multi-btn" aria-pressed="false">☑ 多选</button>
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
    this.multiSelectBadgeEl = this.q('#multi-select-badge');
    this.numpadDesktopEl = this.q('#desktop-numpad');
    this.numpadMobileEl = this.q('#mobile-numpad');
    this.modeSwitchDesktopEl = this.q('#desktop-entry-modes');
    this.modeSwitchMobileEl = this.q('#mobile-entry-modes');
    this.directionBtnDesktopEl = this.q('#desktop-dir-btn') as HTMLButtonElement;
    this.directionBtnMobileEl = this.q('#mobile-dir-btn') as HTMLButtonElement;
    this.multiBtnDesktopEl = this.q('#desktop-multi-btn') as HTMLButtonElement;
    this.multiBtnMobileEl = this.q('#mobile-multi-btn') as HTMLButtonElement;
    this.colorBarDesktopEl = this.q('#desktop-color-bar');
    this.colorBarMobileEl = this.q('#mobile-color-bar');
    this.manualToolsDesktopEl = this.q('#desktop-manual-tools');
    this.assistToggleBtnEl = this.q('#desktop-assist-toggle') as HTMLButtonElement;
    this.assistBodyEl = this.q('#desktop-assist-body');
    this.scratchpadDesktopEl = this.q('#desktop-scratchpad-card');
    this.mobileScratchStripEl = this.q('#mobile-scratch-strip');
    this.toolRowMobileEl = this.q('#mobile-tool-row');
    this.contextPanelDesktopEl = this.q('#desktop-context-panel');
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
    });
    this.boardRenderer.onResumeClick(() => this.togglePause(false));

    // Wire events
    this.dropdownTriggerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleVariantMenu();
    });

    this.assistToggleBtnEl.addEventListener('click', () => {
      this.assistOpen = !this.assistOpen;
      soundEngine.tap();
      this.renderAssistDrawer();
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

    this.directionBtnDesktopEl.addEventListener('click', () => this.toggleInputDirection());
    this.directionBtnMobileEl.addEventListener('click', () => this.toggleInputDirection());

    this.multiBtnDesktopEl.addEventListener('click', () => this.toggleMultiSelectMode());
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
    if (next) {
      this.renderVariantDropdownPanel();
    }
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

  private syncScratchFocusFromCell(cellIdx: number): void {
    if (cellIdx < 0) return;
    const n = this.session.puzzle.size;
    this.scratchRow = Math.floor(cellIdx / n);
    this.scratchCol = cellIdx % n;
  }

  private setSingleSelection(cellIdx: number): void {
    this.selectedCell = cellIdx;
    this.selectedCells.clear();
    if (cellIdx >= 0) {
      this.selectedCells.add(cellIdx);
      this.syncScratchFocusFromCell(cellIdx);
    }
  }

  private toggleMultiSelectMode(force?: boolean): void {
    const next = force !== undefined ? force : !this.multiSelectMode;
    this.multiSelectMode = next;
    if (next && this.selectedCell >= 0) {
      this.selectedCells.add(this.selectedCell);
    }
    soundEngine.tap();
    this.renderInputControls();
    this.renderBoard();
    this.renderMultiSelectBadge();
    if (next) {
      this.modals.toast('多选模式已开启：逐个点选/拖选格子，连续按数字批量记候选不丢失选中', 'info', 2300);
    }
  }

  private clearMultiSelection(alsoExitMode: boolean = false): void {
    if (alsoExitMode) {
      this.multiSelectMode = false;
    }
    const anchor = this.selectedCell >= 0 ? this.selectedCell : 0;
    this.setSingleSelection(anchor);
    soundEngine.tap();
    this.renderBoard();
    this.renderInputControls();
    this.renderMultiSelectBadge();
    this.renderScratchpad();
  }

  private selectWholeRow(r: number): void {
    if (this.paused) return;
    const n = this.session.puzzle.size;
    this.selectedCells.clear();
    for (let c = 0; c < n; c++) {
      this.selectedCells.add(r * n + c);
    }
    this.selectedCell = r * n;
    this.scratchAxis = 'row';
    this.scratchRow = r;
    soundEngine.tap();
    this.renderBoard();
    this.renderMultiSelectBadge();
    this.renderScratchpad();
    this.renderContextPanels();
  }

  private selectWholeCol(c: number): void {
    if (this.paused) return;
    const n = this.session.puzzle.size;
    this.selectedCells.clear();
    for (let r = 0; r < n; r++) {
      this.selectedCells.add(r * n + c);
    }
    this.selectedCell = c;
    this.scratchAxis = 'col';
    this.scratchCol = c;
    soundEngine.tap();
    this.renderBoard();
    this.renderMultiSelectBadge();
    this.renderScratchpad();
    this.renderContextPanels();
  }

  private loadOrStartVariant(
    variant: VariantId,
    difficulty: Difficulty,
    forceNew: boolean
  ): void {
    this.isDailyMode = false;
    this.activeHint = null;
    this.paused = false;
    this.multiSelectMode = false;

    const existing = this.store.sessions[variant];
    if (!forceNew && existing && !existing.completed) {
      this.session = normalizeSessionScratchpad(existing);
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

    if (this.store.dailySession && this.store.dailySession.puzzle.dailyDate === spec.date) {
      this.session = normalizeSessionScratchpad(this.store.dailySession);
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
        message: '将清空本盘已填数字、双层草稿、染色、标记点及行列算板手记，并重置计时，保留原题目从头再来。确定吗？',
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
    this.renderInputControls();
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
    soundEngine.tap();
    this.renderInputControls();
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

    // 1. Sticky Multi-Select Mode OR Shift/Ctrl/Meta+Click: toggle/accumulate cells without ever clearing others!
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
      this.syncScratchFocusFromCell(this.selectedCell >= 0 ? this.selectedCell : cellIdx);
      soundEngine.tap();
      this.renderBoard();
      this.renderMultiSelectBadge();
      this.renderScratchpad();
      this.renderContextPanels();
      return;
    }

    // 2. Coloring mode: click or drag paints with activeColor
    if (this.entryMode === 'color') {
      this.setSingleSelection(cellIdx);
      const nextColor = this.session.colors[cellIdx] === this.activeColor ? 0 : this.activeColor;
      this.dragPaintValue = nextColor;
      this.pushUndo();
      this.session.colors[cellIdx] = nextColor;
      soundEngine.note();
      this.persist();
      this.renderBoard();
      this.renderTools();
      this.renderMultiSelectBadge();
      this.renderScratchpad();
      this.renderContextPanels();
      return;
    }

    // 3. Fast Digit-First mode: click immediately applies lockedDigit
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
        } else {
          this.applyDigitToCell(cellIdx, this.lockedDigit, 'value');
          return;
        }
      } else {
        const givenVal = this.session.values[cellIdx];
        if (givenVal > 0) this.lockedDigit = givenVal;
      }
      soundEngine.tap();
      this.renderBoard();
      this.renderInputControls();
      this.renderMultiSelectBadge();
      this.renderScratchpad();
      this.renderContextPanels();
      return;
    }

    // 4. Standard Cell-First mode: start fresh selection, dragging expands into multi-selection!
    this.setSingleSelection(cellIdx);
    this.dragAddMulti = true;
    soundEngine.tap();
    this.renderBoard();
    this.renderInputControls();
    this.renderMultiSelectBadge();
    this.renderScratchpad();
    this.renderContextPanels();
  }

  private handleCellPointerEnter(cellIdx: number): void {
    if (this.paused) return;

    // Sticky Multi-Select additive drag OR Cell-First drag box-select
    if (this.dragAddMulti && (this.multiSelectMode || this.store.preferences.inputDirection === 'cell-first')) {
      this.selectedCells.add(cellIdx);
      this.selectedCell = cellIdx;
      this.syncScratchFocusFromCell(cellIdx);
      this.renderBoard();
      this.renderMultiSelectBadge();
      this.renderScratchpad();
      this.renderContextPanels();
      return;
    }

    // Color drag painting
    if (this.entryMode === 'color' && this.dragPaintValue !== null) {
      if (this.session.colors[cellIdx] !== this.dragPaintValue) {
        this.session.colors[cellIdx] = this.dragPaintValue;
        this.selectedCell = cellIdx;
        this.persist();
        this.renderBoard();
      }
      return;
    }

    // Fast-mode candidate drag painting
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

  // ==================== INPUT & BATCH LOGIC (NEVER CLEARS MULTI-SELECT!) ====================

  private handleDigitAction(digit: number, forcedMode?: EntryMode): void {
    if (this.paused || this.session.completed) return;
    if (digit < 1 || digit > this.session.puzzle.size) return;

    const mode = forcedMode ?? this.entryMode;
    const targets = this.getTargetCells();
    const isMultiActive = targets.length > 1 || this.multiSelectMode;

    // Color mode: digits 1..6 select color & paint current selection (preserving multi-selection!)
    if (mode === 'color') {
      if (digit >= 1 && digit <= 6) {
        this.activeColor = digit;
        if (targets.length > 0) {
          this.applyBatchColor(targets, digit);
        }
        this.renderInputControls();
      }
      return;
    }

    // In digit-first mode (when NOT actively multi-selecting and no modifier forced): lock the digit
    if (this.store.preferences.inputDirection === 'digit-first' && !forcedMode && !isMultiActive) {
      this.lockedDigit = digit;
      soundEngine.tap();
      this.renderBoard();
      this.renderInputControls();
      return;
    }

    if (targets.length === 0) return;

    // Multi-cell batch input: batch-toggle center/corner notes & KEEP selectedCells intact!
    if (targets.length > 1) {
      const batchNoteMode: 'center' | 'corner' = mode === 'corner' ? 'corner' : 'center';
      this.applyBatchNote(targets, digit, batchNoteMode);
      return;
    }

    // Single cell (even when multiSelectMode is ON with 1 cell selected, selection remains intact)
    this.applyDigitToCell(targets[0], digit, mode);
  }

  private getTargetCells(): number[] {
    if (this.selectedCells.size > 0) {
      return Array.from(this.selectedCells);
    }
    return this.selectedCell >= 0 ? [this.selectedCell] : [];
  }

  private applyBatchColor(cells: number[], colorId: number): void {
    this.pushUndo();
    const allSame = cells.every((idx) => this.session.colors[idx] === colorId);
    const nextColor = allSame ? 0 : colorId;
    for (const idx of cells) {
      this.session.colors[idx] = nextColor;
    }
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderTools();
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
      if (allHave) notesArr[idx] &= ~bit;
      else notesArr[idx] |= bit;
    }
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderTools();
    this.renderContextPanels();
  }

  private clearAllColors(): void {
    if (!this.session.colors.some((c) => c !== 0)) return;
    this.pushUndo();
    this.session.colors.fill(0);
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderTools();
    this.modals.toast('已清除全盘单元格染色', 'info', 1500);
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
        this.renderContextPanels();
        return;
      }
      this.pushUndo();
      if (mode === 'center') {
        this.session.centerNotes[cellIdx] ^= 1 << digit;
      } else {
        this.session.cornerNotes[cellIdx] ^= 1 << digit;
      }
      soundEngine.note();
      this.persist();
      this.renderBoard();
      this.renderTools();
      this.renderContextPanels();
      return;
    }

    // Formal value entry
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

      const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
      if (this.store.preferences.autoCleanNotes) {
        const bit = ~(1 << digit);
        for (const p of ctx.peers[cellIdx]) {
          this.session.centerNotes[p] &= bit;
          this.session.cornerNotes[p] &= bit;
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
    this.renderInputControls();
    this.renderTools();
    this.renderScratchpad();
    this.renderContextPanels();
    if (placedFresh) {
      this.checkVictory();
    }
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
    if (this.paused || this.session.completed) return;
    const targets = this.getTargetCells();
    if (targets.length === 0) return;

    const editable = targets.filter((idx) => {
      if (this.session.puzzle.givens[idx] !== 0) {
        return this.session.colors[idx] !== 0;
      }
      return (
        this.session.values[idx] !== 0 ||
        this.session.centerNotes[idx] !== 0 ||
        this.session.cornerNotes[idx] !== 0 ||
        this.session.colors[idx] !== 0
      );
    });
    if (editable.length === 0) return;

    this.activeHint = null;
    this.pushUndo();
    for (const idx of editable) {
      if (this.session.puzzle.givens[idx] !== 0) {
        this.session.colors[idx] = 0;
      } else if (this.session.values[idx] !== 0) {
        this.session.values[idx] = 0;
      } else if (this.session.centerNotes[idx] !== 0 || this.session.cornerNotes[idx] !== 0) {
        this.session.centerNotes[idx] = 0;
        this.session.cornerNotes[idx] = 0;
      } else {
        this.session.colors[idx] = 0;
      }
    }

    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderInputControls();
    this.renderTools();
    this.renderScratchpad();
    this.renderContextPanels();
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
    this.renderInputControls();
    this.renderTools();
    this.renderScratchpad();
    this.renderContextPanels();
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
    this.renderInputControls();
    this.renderTools();
    this.renderScratchpad();
    this.renderContextPanels();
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
    this.renderTools();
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
    this.renderTools();
    this.renderAssistDrawer();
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
    this.renderInputControls();
    this.renderTools();
    this.renderAssistDrawer();
    this.renderScratchpad();
    this.renderContextPanels();
    this.modals.toast('已回到分支标记点快照（支持撤回）', 'info', 2000);
  }

  private handleBookmarkClear(): void {
    if (!this.session.bookmark) return;
    this.session.bookmark = null;
    soundEngine.erase();
    this.persist();
    this.renderTools();
    this.renderAssistDrawer();
    this.modals.toast('已清除当前分支标记点', 'info', 1600);
  }

  private handleHintAction(): void {
    if (this.paused || this.session.completed) return;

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
      this.renderInputControls();
      this.renderTools();
      this.renderAssistDrawer();
      this.renderScratchpad();
      this.renderContextPanels();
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
    this.renderTools();
    this.renderAssistDrawer();
    this.renderScratchpad();
    this.renderContextPanels();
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

  // ==================== ROW & COLUMN SCRATCHPAD LOGIC ====================

  private computeLineMath(axis: 'row' | 'col', index: number): LineMathStats {
    const size = this.session.puzzle.size;
    const clampedIdx = Math.max(0, Math.min(size - 1, index));
    const fullSum = (size * (size + 1)) / 2;
    let filledSum = 0;
    let filledCount = 0;
    let presentMask = 0;

    for (let k = 0; k < size; k++) {
      const cellIdx = axis === 'row' ? clampedIdx * size + k : k * size + clampedIdx;
      const v = this.session.values[cellIdx];
      if (v >= 1 && v <= size) {
        filledSum += v;
        filledCount++;
        presentMask |= 1 << v;
      }
    }

    const missingDigits: number[] = [];
    for (let d = 1; d <= size; d++) {
      if ((presentMask & (1 << d)) === 0) missingDigits.push(d);
    }

    const list = axis === 'row' ? this.session.scratchpad.rows : this.session.scratchpad.cols;
    const note = list[clampedIdx] ?? { digitsMask: 0, memo: '' };
    const pickedSum = sumMaskDigits(note.digitsMask, size);

    return {
      fullSum,
      filledSum,
      remainingSum: fullSum - filledSum,
      filledCount,
      presentMask,
      missingDigits,
      note,
      pickedSum,
    };
  }

  private toggleScratchDigit(axis: 'row' | 'col', index: number, digit: number): void {
    const list = axis === 'row' ? this.session.scratchpad.rows : this.session.scratchpad.cols;
    const note = list[index];
    if (!note) return;
    note.digitsMask ^= 1 << digit;
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderScratchpad();
  }

  private updateScratchMemo(axis: 'row' | 'col', index: number, memo: string): void {
    const list = axis === 'row' ? this.session.scratchpad.rows : this.session.scratchpad.cols;
    const note = list[index];
    if (!note) return;
    note.memo = memo.slice(0, 60);
    this.persist();
    this.renderBoard();
    this.renderMobileScratchStrip();
  }

  private clearScratchLine(axis: 'row' | 'col', index: number): void {
    const list = axis === 'row' ? this.session.scratchpad.rows : this.session.scratchpad.cols;
    const note = list[index];
    if (!note || !noteHasContent(note)) return;
    note.digitsMask = 0;
    note.memo = '';
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderScratchpad();
  }

  // ==================== PRO KEYBOARD HANDLING ====================

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') {
          target.blur();
        }
        return;
      }
      if (document.querySelector('.omni-modal-backdrop.open')) return;

      if (e.key === 'Escape') {
        if (this.variantMenuOpen) {
          this.toggleVariantMenu(false);
          return;
        }
        if (this.multiSelectMode || this.selectedCells.size > 1) {
          this.clearMultiSelection(true);
          return;
        }
        if (this.activeHint) {
          this.activeHint = null;
          this.renderBoard();
          this.renderAssistDrawer();
          this.renderContextPanels();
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

      // Digits 1..9 via ev.code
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
          this.syncScratchFocusFromCell(nextIdx);
        } else {
          this.setSingleSelection(nextIdx);
        }
        soundEngine.tap();
        this.renderBoard();
        this.renderMultiSelectBadge();
        this.renderScratchpad();
        this.renderContextPanels();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (code === 'KeyM') {
          this.toggleMultiSelectMode();
        } else if (code === 'KeyQ') {
          this.setEntryMode(this.entryMode === 'corner' ? 'value' : 'corner');
        } else if (code === 'KeyC') {
          this.setEntryMode(this.entryMode === 'color' ? 'value' : 'color');
        } else if (code === 'KeyV') {
          this.setEntryMode('value');
        } else if (code === 'KeyZ') {
          this.undo();
        } else if (code === 'KeyY') {
          this.redo();
        } else if (code === 'KeyH') {
          this.handleHintAction();
        } else if (code === 'KeyP') {
          this.togglePause();
        }
      }
    });
  }

  // ==================== RENDERING ====================

  private renderAll(): void {
    this.renderHeaderAndMeta();
    this.renderBoard();
    this.renderInputControls();
    this.renderTools();
    this.renderScratchpad();
    this.renderAssistDrawer();
    this.renderContextPanels();
    this.renderMultiSelectBadge();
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

    if (this.variantMenuOpen) {
      this.renderVariantDropdownPanel();
    }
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
        <span>选择数独变体（共 12 种）</span>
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

  private renderMultiSelectBadge(): void {
    const cnt = this.selectedCells.size;
    if (this.multiSelectMode || cnt > 1) {
      this.multiSelectBadgeEl.classList.add('visible');
      this.multiSelectBadgeEl.innerHTML = `
        <span>${this.multiSelectMode ? '☑ 多选中 · ' : ''}已选 <strong>${cnt}</strong> 格 · 连续按数字记候选不清空</span>
        <button type="button" class="msb-clear" id="msb-clear-btn">清空多选</button>
      `;
      this.multiSelectBadgeEl
        .querySelector('#msb-clear-btn')
        ?.addEventListener('click', () => this.clearMultiSelection(true));
    } else {
      this.multiSelectBadgeEl.classList.remove('visible');
      this.multiSelectBadgeEl.innerHTML = '';
    }
  }

  private renderBoard(): void {
    const isFast = this.store.preferences.inputDirection === 'digit-first' && !this.multiSelectMode;
    const rowHasScratch = this.session.scratchpad.rows.map(noteHasContent);
    const colHasScratch = this.session.scratchpad.cols.map(noteHasContent);
    this.boardRenderer.render({
      session: this.session,
      selectedCell: this.selectedCell,
      selectedCells: this.selectedCells,
      highlightDigit: isFast ? this.lockedDigit : 0,
      highlightPeers: this.store.preferences.highlightPeers,
      highlightSameDigit: this.store.preferences.highlightSameDigit,
      errorCheckMode: this.store.preferences.errorCheckMode,
      activeHint: this.activeHint,
      paused: this.paused,
      rowHasScratch,
      colHasScratch,
    });
  }

  private renderInputControls(): void {
    const isFast = this.store.preferences.inputDirection === 'digit-first';
    this.directionBtnDesktopEl.textContent = isFast ? '⚡ 快填锁定' : '👆 选格填数';
    this.directionBtnDesktopEl.classList.toggle('is-fast', isFast);
    this.directionBtnMobileEl.textContent = isFast ? '⚡ 快填' : '👆 选格';
    this.directionBtnMobileEl.classList.toggle('is-fast', isFast);

    // Sticky Multi-Select toggle buttons (desktop + mobile)
    const multiCount = this.selectedCells.size;
    const multiLabel = this.multiSelectMode
      ? multiCount > 1
        ? `☑ 多选(${multiCount})`
        : '☑ 多选中'
      : '☐ 多选';
    this.multiBtnDesktopEl.textContent = multiLabel;
    this.multiBtnDesktopEl.classList.toggle('active', this.multiSelectMode);
    this.multiBtnDesktopEl.setAttribute('aria-pressed', String(this.multiSelectMode));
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
      { id: 'color', label: '染色' },
    ];

    const buildModes = (container: HTMLElement): void => {
      container.innerHTML = '';
      for (const m of modes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mode-tab${this.entryMode === m.id ? ' active' : ''}`;
        btn.textContent = m.label;
        btn.addEventListener('click', () => this.setEntryMode(m.id));
        container.appendChild(btn);
      }
    };
    buildModes(this.modeSwitchDesktopEl);
    buildModes(this.modeSwitchMobileEl);

    const showColors = this.entryMode === 'color';
    const buildColorBar = (container: HTMLElement): void => {
      container.classList.toggle('visible', showColors);
      if (!showColors) {
        container.innerHTML = '';
        return;
      }
      container.innerHTML = '';
      for (const sw of COLOR_SWATCHES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `color-swatch swatch-${sw.id}${this.activeColor === sw.id ? ' active' : ''}`;
        btn.setAttribute('aria-label', sw.name);
        btn.addEventListener('click', () => {
          this.activeColor = sw.id;
          soundEngine.tap();
          if (this.selectedCells.size > 1 || this.multiSelectMode) {
            this.applyBatchColor(this.getTargetCells(), sw.id);
          }
          this.renderInputControls();
        });
        container.appendChild(btn);
      }
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'color-clear-btn';
      clearBtn.textContent = '清空染色';
      clearBtn.addEventListener('click', () => this.clearAllColors());
      container.appendChild(clearBtn);
    };
    buildColorBar(this.colorBarDesktopEl);
    buildColorBar(this.colorBarMobileEl);

    const n = this.session.puzzle.size;
    const placed = new Array<number>(n + 1).fill(0);
    for (const v of this.session.values) {
      if (v >= 1 && v <= n) placed[v]++;
    }

    const buildNumpad = (container: HTMLElement, isMobile: boolean): void => {
      container.innerHTML = '';
      container.dataset.size = String(n);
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
          <span class="nk-rem">${isDone ? '✓' : isMobile ? rem : `剩 ${rem}`}</span>
        `;
        btn.addEventListener('click', () => this.handleDigitAction(d));
        container.appendChild(btn);
      }
    };
    buildNumpad(this.numpadDesktopEl, false);
    buildNumpad(this.numpadMobileEl, true);
  }

  private renderTools(): void {
    const canUndo = this.session.undoStack.length > 0;
    const canRedo = this.session.redoStack.length > 0;
    const hasBm = this.session.bookmark !== null;
    const hintPending = this.activeHint !== null;

    this.manualToolsDesktopEl.innerHTML = '';
    const manualActions: Array<{
      label: string;
      icon: string;
      disabled?: boolean;
      onClick: () => void;
    }> = [
      { label: '撤回', icon: '↶', disabled: !canUndo, onClick: () => this.undo() },
      { label: '重做', icon: '↷', disabled: !canRedo, onClick: () => this.redo() },
      { label: '擦除', icon: '⌫', onClick: () => this.eraseSelected() },
    ];
    for (const t of manualActions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'manual-tool-btn';
      if (t.disabled) btn.disabled = true;
      btn.innerHTML = `<span class="mtb-icon">${t.icon}</span><span>${t.label}</span>`;
      btn.addEventListener('click', t.onClick);
      this.manualToolsDesktopEl.appendChild(btn);
    }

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
        label: hintPending ? '填入提示' : '辅助工具',
        icon: hintPending ? '✓' : '🧰',
        highlight: hintPending || hasBm,
        onClick: () => (hintPending ? this.handleHintAction() : this.openMobileAssistModal()),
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
  }

  // ==================== ROW & COLUMN SCRATCHPAD RENDERING ====================

  private renderScratchpad(): void {
    this.renderDesktopScratchpad();
    this.renderMobileScratchStrip();
  }

  private renderDesktopScratchpad(): void {
    const n = this.session.puzzle.size;
    const rIdx = Math.max(0, Math.min(n - 1, this.scratchRow));
    const cIdx = Math.max(0, Math.min(n - 1, this.scratchCol));
    const curAxis = this.scratchAxis;
    const curIdx = curAxis === 'row' ? rIdx : cIdx;

    const stats = this.computeLineMath(curAxis, curIdx);
    const rowMarked = noteHasContent(this.session.scratchpad.rows[rIdx]);
    const colMarked = noteHasContent(this.session.scratchpad.cols[cIdx]);
    const curMarked = noteHasContent(stats.note);
    const exactMatch = stats.pickedSum > 0 && stats.pickedSum === stats.remainingSum;

    const sumSummary =
      stats.filledCount === n && stats.remainingSum === 0
        ? `<span class="sp-ok">✓ 满和 ${stats.fullSum}</span>`
        : `已和 <strong>${stats.filledSum}</strong> / 剩 <strong>${stats.remainingSum}</strong>`;

    const missingHtml =
      stats.missingDigits.length === 0
        ? '<span class="sp-muted">已填满</span>'
        : `缺 <span class="sp-miss-list">${stats.missingDigits.join(' ')}</span>`;

    this.scratchpadDesktopEl.innerHTML = `
      <div class="sp-head">
        <span class="sp-title">📐 行列算板</span>
        <div class="sp-tabs">
          <button type="button" class="sp-tab${curAxis === 'row' ? ' active' : ''}" data-axis="row">
            第 ${rIdx + 1} 行${rowMarked ? '<span class="sp-dot"></span>' : ''}
          </button>
          <button type="button" class="sp-tab${curAxis === 'col' ? ' active' : ''}" data-axis="col">
            第 ${COL_LABELS[cIdx]} 列${colMarked ? '<span class="sp-dot"></span>' : ''}
          </button>
        </div>
        <button type="button" class="sp-clear-btn" id="sp-clear-d" ${curMarked ? '' : 'disabled'}>清空</button>
      </div>

      <div class="sp-auto-bar">
        <span>${sumSummary}</span>
        <span class="sp-sep">·</span>
        <span>${missingHtml}</span>
      </div>

      <div class="sp-picks-head">
        <span class="sp-picks-label">我记的数字（本${curAxis === 'row' ? '行' : '列'}独立保存）</span>
        <span class="sp-picked-sum${exactMatch ? ' match' : ''}">
          自选和 <strong>${stats.pickedSum}</strong>${exactMatch ? ' ✓ 吻合剩和' : ''}
        </span>
      </div>

      <div class="sp-digit-strip size-${n}" id="sp-digits-d"></div>

      <input
        type="text"
        class="sp-memo-input"
        id="sp-memo-d"
        maxlength="48"
        placeholder="随手备注本${curAxis === 'row' ? `第 ${rIdx + 1} 行` : `第 ${COL_LABELS[cIdx]} 列`}，如 B4+E4=11"
      />
    `;

    // Populate memo safely via DOM property (avoids escaping issues)
    const memoInput = this.scratchpadDesktopEl.querySelector('#sp-memo-d') as HTMLInputElement;
    memoInput.value = stats.note.memo;
    memoInput.addEventListener('input', () => {
      this.updateScratchMemo(curAxis, curIdx, memoInput.value);
      const clearBtn = this.scratchpadDesktopEl.querySelector('#sp-clear-d') as HTMLButtonElement | null;
      if (clearBtn) clearBtn.disabled = !noteHasContent(stats.note);
    });

    this.scratchpadDesktopEl.querySelectorAll('.sp-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.scratchAxis = (tab as HTMLElement).dataset.axis as 'row' | 'col';
        soundEngine.tap();
        this.renderScratchpad();
      });
    });

    this.scratchpadDesktopEl.querySelector('#sp-clear-d')?.addEventListener('click', () => {
      this.clearScratchLine(curAxis, curIdx);
    });

    const strip = this.scratchpadDesktopEl.querySelector('#sp-digits-d')!;
    for (let d = 1; d <= n; d++) {
      const bit = 1 << d;
      const picked = (stats.note.digitsMask & bit) !== 0;
      const onBoard = (stats.presentMask & bit) !== 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sp-digit-btn${picked ? ' picked' : ''}${onBoard ? ' placed' : ''}`;
      btn.textContent = String(d);
      btn.addEventListener('click', () => this.toggleScratchDigit(curAxis, curIdx, d));
      strip.appendChild(btn);
    }
  }

  private renderMobileScratchStrip(): void {
    const n = this.session.puzzle.size;
    const rIdx = Math.max(0, Math.min(n - 1, this.scratchRow));
    const cIdx = Math.max(0, Math.min(n - 1, this.scratchCol));
    const curAxis = this.scratchAxis;
    const curIdx = curAxis === 'row' ? rIdx : cIdx;
    const stats = this.computeLineMath(curAxis, curIdx);
    const label = curAxis === 'row' ? `第${rIdx + 1}行` : `第${COL_LABELS[cIdx]}列`;
    const hasSelf = noteHasContent(stats.note);
    const exactMatch = stats.pickedSum > 0 && stats.pickedSum === stats.remainingSum;

    this.mobileScratchStripEl.innerHTML = `
      <button type="button" class="mss-main" id="mss-open-btn">
        <span class="mss-tag">📐 ${label}${hasSelf ? '<span class="sp-dot"></span>' : ''}</span>
        <span class="mss-math">已${stats.filledSum}/剩${stats.remainingSum}${
          stats.pickedSum > 0 ? ` · 自选${stats.pickedSum}${exactMatch ? '✓' : ''}` : ''
        }</span>
        <span class="mss-action">算板 ▾</span>
      </button>
    `;
    this.mobileScratchStripEl
      .querySelector('#mss-open-btn')
      ?.addEventListener('click', () => this.openMobileScratchpadModal());
  }

  private openMobileScratchpadModal(): void {
    const body = document.createElement('div');
    body.className = 'mobile-scratch-modal';

    const renderBody = (): void => {
      const n = this.session.puzzle.size;
      const curAxis = this.scratchAxis;
      const curIdx = Math.max(
        0,
        Math.min(n - 1, curAxis === 'row' ? this.scratchRow : this.scratchCol)
      );
      const stats = this.computeLineMath(curAxis, curIdx);
      const curMarked = noteHasContent(stats.note);
      const exactMatch = stats.pickedSum > 0 && stats.pickedSum === stats.remainingSum;

      body.innerHTML = `
        <div class="msm-axis-tabs">
          <button type="button" class="omni-btn sm flex-1 ${curAxis === 'row' ? 'primary' : 'ghost'}" data-axis="row">按行算板 (1~${n})</button>
          <button type="button" class="omni-btn sm flex-1 ${curAxis === 'col' ? 'primary' : 'ghost'}" data-axis="col">按列算板 (A~${COL_LABELS[n - 1]})</button>
        </div>

        <div class="msm-line-picker size-${n}" id="msm-lines"></div>

        <div class="sp-auto-bar">
          <span>${
            curAxis === 'row' ? `第 ${curIdx + 1} 行` : `第 ${COL_LABELS[curIdx]} 列`
          } · 已和 <strong>${stats.filledSum}</strong> / 剩 <strong>${stats.remainingSum}</strong></span>
          <span class="sp-sep">·</span>
          <span>${
            stats.missingDigits.length === 0
              ? '已填满'
              : `缺 <span class="sp-miss-list">${stats.missingDigits.join(' ')}</span>`
          }</span>
        </div>

        <div class="sp-picks-head">
          <span class="sp-picks-label">我记的数字（点选自动算和）</span>
          <span class="sp-picked-sum${exactMatch ? ' match' : ''}">
            自选和 <strong>${stats.pickedSum}</strong>${exactMatch ? ' ✓ 吻合' : ''}
          </span>
        </div>

        <div class="sp-digit-strip lg size-${n}" id="msm-digits"></div>

        <div class="msm-memo-row">
          <input type="text" class="sp-memo-input" id="msm-memo" maxlength="48" placeholder="随手记，如 B4+E4=11" />
          <button type="button" class="omni-btn ghost sm" id="msm-clear" ${curMarked ? '' : 'disabled'}>清空</button>
        </div>
      `;

      body.querySelectorAll('.msm-axis-tabs button').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.scratchAxis = (btn as HTMLElement).dataset.axis as 'row' | 'col';
          soundEngine.tap();
          this.renderScratchpad();
          renderBody();
        });
      });

      const linesWrap = body.querySelector('#msm-lines')!;
      for (let i = 0; i < n; i++) {
        const list = curAxis === 'row' ? this.session.scratchpad.rows : this.session.scratchpad.cols;
        const marked = noteHasContent(list[i]);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `msm-line-chip${curIdx === i ? ' active' : ''}${marked ? ' has-mark' : ''}`;
        btn.textContent = curAxis === 'row' ? String(i + 1) : COL_LABELS[i];
        btn.addEventListener('click', () => {
          if (curAxis === 'row') this.scratchRow = i;
          else this.scratchCol = i;
          soundEngine.tap();
          this.renderScratchpad();
          renderBody();
        });
        linesWrap.appendChild(btn);
      }

      const dStrip = body.querySelector('#msm-digits')!;
      for (let d = 1; d <= n; d++) {
        const bit = 1 << d;
        const picked = (stats.note.digitsMask & bit) !== 0;
        const onBoard = (stats.presentMask & bit) !== 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sp-digit-btn lg${picked ? ' picked' : ''}${onBoard ? ' placed' : ''}`;
        btn.textContent = String(d);
        btn.addEventListener('click', () => {
          this.toggleScratchDigit(curAxis, curIdx, d);
          renderBody();
        });
        dStrip.appendChild(btn);
      }

      const memoEl = body.querySelector('#msm-memo') as HTMLInputElement;
      memoEl.value = stats.note.memo;
      memoEl.addEventListener('input', () => {
        this.updateScratchMemo(curAxis, curIdx, memoEl.value);
        const clr = body.querySelector('#msm-clear') as HTMLButtonElement | null;
        if (clr) clr.disabled = !noteHasContent(stats.note);
      });

      body.querySelector('#msm-clear')?.addEventListener('click', () => {
        this.clearScratchLine(curAxis, curIdx);
        renderBody();
      });
    };

    renderBody();
    this.modals.openCustom({
      title: '📐 行列计算与手记算板',
      subtitle: '每行与每列独立保存你记录的数字和备注',
      body,
    });
  }

  private renderAssistDrawer(): void {
    const hasBm = this.session.bookmark !== null;
    const hintPending = this.activeHint !== null;
    const prefs = this.store.preferences;

    this.assistToggleBtnEl.classList.toggle('open', this.assistOpen);
    this.assistToggleBtnEl.setAttribute('aria-expanded', String(this.assistOpen));
    const hintText = this.assistToggleBtnEl.querySelector('.adt-hint');
    const caret = this.assistToggleBtnEl.querySelector('.adt-caret');
    if (hintText) {
      hintText.textContent = this.assistOpen
        ? '点击收起'
        : hasBm
          ? '已立标'
          : hintPending
            ? '提示中'
            : '按需展开';
    }
    if (caret) caret.textContent = this.assistOpen ? '▴' : '▾';

    this.assistBodyEl.classList.toggle('open', this.assistOpen);
    if (!this.assistOpen) {
      this.assistBodyEl.innerHTML = '';
      return;
    }

    this.assistBodyEl.innerHTML = `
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
        <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'off' ? ' active' : ''}" data-mode="off">纯硬核</button>
        <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'conflict' ? ' active' : ''}" data-mode="conflict">标冲突</button>
        <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'solution' ? ' active' : ''}" data-mode="solution">比终盘</button>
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

    this.assistBodyEl.querySelector('#as-auto-cand')?.addEventListener('click', () => this.fillAutoCandidates());
    this.assistBodyEl.querySelector('#as-hint')?.addEventListener('click', () => this.handleHintAction());
    this.assistBodyEl.querySelector('#as-bm')?.addEventListener('click', () =>
      hasBm ? this.handleBookmarkRestore() : this.handleBookmarkSet()
    );
    this.assistBodyEl.querySelector('#as-bm-reset')?.addEventListener('click', () => this.handleBookmarkSet());
    this.assistBodyEl.querySelector('#as-bm-clear')?.addEventListener('click', () => this.handleBookmarkClear());

    this.assistBodyEl.querySelectorAll('#as-err-seg .qp-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.preferences.errorCheckMode = (btn as HTMLElement).dataset.mode as ErrorCheckMode;
        saveStore(this.store);
        soundEngine.tap();
        this.renderBoard();
        this.renderAssistDrawer();
      });
    });

    this.assistBodyEl.querySelector('#as-large-font')?.addEventListener('click', () => {
      this.store.preferences.largeFont = !this.store.preferences.largeFont;
      saveStore(this.store);
      this.applyAppearance();
      soundEngine.tap();
      this.renderAssistDrawer();
    });

    this.assistBodyEl.querySelector('#as-sound')?.addEventListener('click', () => {
      this.store.preferences.soundEnabled = !this.store.preferences.soundEnabled;
      soundEngine.setEnabled(this.store.preferences.soundEnabled);
      saveStore(this.store);
      if (this.store.preferences.soundEnabled) soundEngine.tap();
      this.renderAssistDrawer();
    });
  }

  private renderContextPanels(): void {
    this.renderDesktopContextPanel();
    this.renderMobileContextStrip();
  }

  private renderDesktopContextPanel(): void {
    const el = this.contextPanelDesktopEl;
    el.innerHTML = '';

    // Priority 1: Active Teaching Hint Card
    if (this.activeHint) {
      const h = this.activeHint;
      el.innerHTML = `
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
      el.querySelector('#hint-apply-d')?.addEventListener('click', () => this.handleHintAction());
      const dismiss = () => {
        this.activeHint = null;
        this.renderBoard();
        this.renderTools();
        this.renderAssistDrawer();
        this.renderContextPanels();
      };
      el.querySelector('#hint-dismiss-d')?.addEventListener('click', dismiss);
      el.querySelector('#hint-cancel-d')?.addEventListener('click', dismiss);
      return;
    }

    // Priority 2: Killer Cage Sum Partition Helper
    if (this.session.puzzle.variant === 'killer' && this.session.puzzle.constraints.killerCages) {
      const cage = this.getSelectedKillerCage();
      if (cage) {
        const filled = cage.cells.map((c) => this.session.values[c]).filter((v) => v > 0);
        const filledSum = filled.reduce((a, b) => a + b, 0);
        const remSum = cage.sum - filledSum;
        const remCells = cage.cells.length - filled.length;
        const combos = getKillerComboListForCage(cage.cells.length, cage.sum, filled);
        const elim = new Set(this.session.killerEliminated[cage.id] ?? []);
        const remText =
          remCells === 0 && remSum === 0
            ? '<strong class="ok">✓ 已凑齐</strong>'
            : `<strong class="${remSum < 0 ? 'warn' : ''}">${remSum}</strong>（余 ${remCells} 格）`;

        const wrap = document.createElement('div');
        wrap.className = 'killer-helper';
        wrap.innerHTML = `
          <div class="kh-head">
            <span class="kh-title">∑ 杀手笼拆分速查</span>
            <span class="kh-sum-badge">${cage.cells.length} 格 = ${cage.sum}</span>
          </div>
          <div class="kh-stats">
            <span>已填之和 <strong>${filledSum}</strong></span>
            <span>剩余差值 ${remText}</span>
          </div>
          <div class="kh-combos"></div>
        `;
        const listEl = wrap.querySelector('.kh-combos')!;
        for (const item of combos) {
          const btn = document.createElement('button');
          btn.type = 'button';
          const isElim = elim.has(item.key);
          btn.className = `combo-pill${isElim ? ' eliminated' : ''}${!item.compatible ? ' incompatible' : ''}`;
          btn.textContent = item.key;
          btn.addEventListener('click', () => this.toggleKillerComboElim(cage.id, item.key));
          listEl.appendChild(btn);
        }
        el.appendChild(wrap);
        return;
      }
    }

    // Default: Ultra-compact Keyboard Shortcut Quick Bar
    el.innerHTML = `
      <div class="shortcut-card compact">
        <div class="sc-grid">
          <div class="sc-item"><kbd>1-9</kbd><span>填数/候选</span></div>
          <div class="sc-item"><kbd>Shift+1-9</kbd><span>瞬时候选</span></div>
          <div class="sc-item"><kbd>Space</kbd><span>填数⇄候选</span></div>
          <div class="sc-item"><kbd>M</kbd><span>多选开关</span></div>
        </div>
      </div>
    `;
  }

  private renderMobileContextStrip(): void {
    const el = this.contextStripMobileEl;
    el.innerHTML = '';

    if (this.activeHint) {
      const h = this.activeHint;
      el.classList.add('visible');
      el.innerHTML = `
        <div class="mobile-hint-banner">
          <div class="mhb-text">
            <strong>💡 ${h.title}：</strong>${h.explanation}
          </div>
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
        this.renderTools();
        this.renderContextPanels();
      });
      return;
    }

    if (this.session.puzzle.variant === 'killer') {
      const cage = this.getSelectedKillerCage();
      if (cage) {
        el.classList.add('visible');
        const filled = cage.cells.map((c) => this.session.values[c]).filter((v) => v > 0);
        const filledSum = filled.reduce((a, b) => a + b, 0);
        const remSum = cage.sum - filledSum;
        const remCells = cage.cells.length - filled.length;
        const combos = getKillerComboListForCage(cage.cells.length, cage.sum, filled);
        const elim = new Set(this.session.killerEliminated[cage.id] ?? []);

        const strip = document.createElement('div');
        strip.className = 'mobile-killer-strip';
        strip.innerHTML = `
          <div class="mks-meta">笼和 ${cage.sum}（${remCells === 0 && remSum === 0 ? '已凑齐' : `剩 ${remSum}`}）</div>
          <div class="mks-scroll"></div>
        `;
        const scroll = strip.querySelector('.mks-scroll')!;
        for (const item of combos) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `combo-pill sm${elim.has(item.key) ? ' eliminated' : ''}${!item.compatible ? ' incompatible' : ''}`;
          btn.textContent = item.key;
          btn.addEventListener('click', () => this.toggleKillerComboElim(cage.id, item.key));
          scroll.appendChild(btn);
        }
        el.appendChild(strip);
        return;
      }
    }

    el.classList.remove('visible');
  }

  private getSelectedKillerCage() {
    const cages = this.session.puzzle.constraints.killerCages;
    if (!cages || cages.length === 0) return null;
    if (this.selectedCell >= 0) {
      const found = cages.find((c) => c.cells.includes(this.selectedCell));
      if (found) return found;
    }
    return cages[0];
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
    this.renderContextPanels();
    this.renderTools();
  }

  // ==================== MODALS ====================

  private openMobileAssistModal(): void {
    const hasBm = this.session.bookmark !== null;
    const prefs = this.store.preferences;
    const body = document.createElement('div');
    body.className = 'mobile-assist-modal';

    const renderBody = (): void => {
      const curHasBm = this.session.bookmark !== null;
      body.innerHTML = `
        <div class="assist-btn-grid">
          <button type="button" class="tool-btn" id="ma-auto-cand">
            <span class="tb-icon">✦</span>
            <span class="tb-label">自动候选</span>
          </button>
          <button type="button" class="tool-btn" id="ma-hint">
            <span class="tb-icon">💡</span>
            <span class="tb-label">教学提示</span>
          </button>
          <button type="button" class="tool-btn${curHasBm ? ' active' : ''}" id="ma-bm">
            <span class="tb-icon">${curHasBm ? '⚑' : '⚐'}</span>
            <span class="tb-label">${curHasBm ? '回到标记' : '立标快照'}</span>
          </button>
        </div>
        ${
          curHasBm
            ? `<div class="bookmark-subbar">
                <span>⚑ 已保存分支快照</span>
                <div class="bm-actions">
                  <button type="button" class="bm-mini-btn" id="ma-bm-reset">重立</button>
                  <button type="button" class="bm-mini-btn danger" id="ma-bm-clear">清除</button>
                </div>
              </div>`
            : ''
        }
        <div class="assist-sub-label">实时查错档位</div>
        <div class="qp-seg" id="ma-err-seg">
          <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'off' ? ' active' : ''}" data-mode="off">纯硬核</button>
          <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'conflict' ? ' active' : ''}" data-mode="conflict">标冲突</button>
          <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'solution' ? ' active' : ''}" data-mode="solution">比终盘</button>
        </div>
      `;

      body.querySelector('#ma-auto-cand')?.addEventListener('click', () => {
        close();
        this.fillAutoCandidates();
      });
      body.querySelector('#ma-hint')?.addEventListener('click', () => {
        close();
        this.handleHintAction();
      });
      body.querySelector('#ma-bm')?.addEventListener('click', () => {
        close();
        if (hasBm) this.handleBookmarkRestore();
        else this.handleBookmarkSet();
      });
      body.querySelector('#ma-bm-reset')?.addEventListener('click', () => {
        this.handleBookmarkSet();
        renderBody();
      });
      body.querySelector('#ma-bm-clear')?.addEventListener('click', () => {
        this.handleBookmarkClear();
        renderBody();
      });
      body.querySelectorAll('#ma-err-seg .qp-seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.store.preferences.errorCheckMode = (btn as HTMLElement).dataset.mode as ErrorCheckMode;
          saveStore(this.store);
          soundEngine.tap();
          this.renderBoard();
          renderBody();
        });
      });
    };

    const close = this.modals.openCustom({
      title: '辅助工具箱',
      subtitle: '默认收起，卡壳时按需使用',
      body,
    });
    renderBody();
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
        <div><strong>工作台操控贴士：</strong></div>
        <ul>
          <li>开启 <strong>☑ 多选</strong>（快捷键 <strong>M</strong>）或拖拽框选 / <strong>Shift+点击</strong> 可选中多格，连续按数字批量记候选且不丢失选中。</li>
          <li><strong>📐 行列算板</strong> 自动统计当前行/列的已填之和、剩余之和与缺数，并独立保存你在每一行、每一列勾选的数字与备注。</li>
          <li>键盘 <strong>1~9</strong> 填数、<strong>Shift+1~9</strong> 瞬时候选、<strong>Ctrl+1~9</strong> 角落记号、<strong>Space</strong> 切模式、<strong>WASD/方向键</strong> 移动。</li>
          <li>点击棋盘外侧 <strong>A~I / 1~9</strong> 标尺可一键选中整行整列并跳转对应算板（带小琥珀点表示该行/列已有手记）。</li>
        </ul>
      </div>
    `;
    this.modals.openCustom({ title: '规则与操控说明', body });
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

        <div class="drawer-label">选择变体（带圆点表示有未完残局，点击直接续玩）</div>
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
      subtitle: '12 种变体各自独立保留残局进度',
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
          this.renderAssistDrawer();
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
          this.renderAssistDrawer();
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
        <div class="ts-title">导出全量存档（12 变体残局 + 行列算板 + Top 50 榜单 + 每日打卡 + 设置）</div>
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
