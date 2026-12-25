import type {
  BoardSnapshot,
  Difficulty,
  EntryMode,
  ErrorCheckMode,
  GameSession,
  HintResult,
  PersistedStore,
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
import { formatDuration, renderVictoryPosterDataUrl } from '../utils/poster.ts';
import { BoardRenderer } from './boardRenderer.ts';
import { ModalManager } from './modals.ts';

const COLOR_SWATCHES = [
  { id: 1, name: '琥珀暖黄' },
  { id: 2, name: '胭脂浅绯' },
  { id: 3, name: '晴空淡蓝' },
  { id: 4, name: '青竹薄荷' },
  { id: 5, name: '丁香柔紫' },
  { id: 6, name: '杏桃暖橘' },
] as const;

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
  private lockedDigit = 1;
  private entryMode: EntryMode = 'value';
  private activeColor = 1;
  private activeHint: HintResult | null = null;
  private paused = false;
  private timerHandle: number | null = null;

  // Cached DOM references
  private variantListEl!: HTMLElement;
  private diffRowEl!: HTMLElement;
  private dailyCardEl!: HTMLElement;
  private statusTitleEl!: HTMLElement;
  private statusBadgeEl!: HTMLElement;
  private statusTimerEl!: HTMLElement;
  private mobileTimerEl!: HTMLElement;
  private mobileVariantBtnEl!: HTMLElement;
  private ruleStripEl!: HTMLElement;
  private numpadDesktopEl!: HTMLElement;
  private numpadMobileEl!: HTMLElement;
  private modeSwitchDesktopEl!: HTMLElement;
  private modeSwitchMobileEl!: HTMLElement;
  private directionBtnDesktopEl!: HTMLButtonElement;
  private directionBtnMobileEl!: HTMLButtonElement;
  private colorBarDesktopEl!: HTMLElement;
  private colorBarMobileEl!: HTMLElement;
  private toolGridDesktopEl!: HTMLElement;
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
    this.startTimer();
  }

  private applyAppearance(): void {
    document.documentElement.dataset.theme = this.store.preferences.theme;
    document.documentElement.classList.toggle('large-font', this.store.preferences.largeFont);
    const themeColorMap: Record<ThemeId, string> = {
      paper: '#F6F1E6',
      bamboo: '#EAF2EB',
      night: '#161A1E',
    };
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', themeColorMap[this.store.preferences.theme]);
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="omni-shell">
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

        <div class="workspace-layout">
          <!-- Desktop Left Rail -->
          <aside class="left-rail">
            <div class="brand-block">
              <div class="brand-row">
                <div class="brand-seal">象</div>
                <div>
                  <h1 class="brand-title">万象数独</h1>
                  <div class="brand-sub">Omni Sudoku · ${APP_VERSION}</div>
                </div>
              </div>
              <div class="brand-author">${APP_AUTHOR}</div>
            </div>

            <div class="daily-card" id="desktop-daily-card"></div>

            <div class="rail-section-label">
              <span>12 种数独变体</span>
              <span class="rail-hint">独立自动存残局</span>
            </div>
            <div class="variant-grid" id="desktop-variant-list"></div>

            <div class="rail-section-label">
              <span>难度与开局</span>
            </div>
            <div class="diff-row" id="desktop-diff-row"></div>
            <div class="rail-game-actions">
              <button type="button" class="omni-btn primary flex-1" id="desktop-new-btn">新开一局</button>
              <button type="button" class="omni-btn ghost flex-1" id="desktop-restart-btn">重开本盘</button>
            </div>
          </aside>

          <!-- Center Stage -->
          <main class="center-stage">
            <div class="stage-topbar">
              <div class="stage-identity">
                <span class="stage-variant-title" id="stage-title">经典数独</span>
                <span class="stage-diff-badge" id="stage-badge">进阶</span>
                <button type="button" class="omni-pill-btn subtle" id="stage-rule-btn">规则说明</button>
              </div>
              <div class="stage-controls">
                <div class="timer-pill">
                  <span class="timer-display" id="desktop-timer">00:00</span>
                  <button type="button" class="omni-icon-btn xs" id="desktop-pause-btn" aria-label="暂停或继续">⏸</button>
                </div>
                <button type="button" class="omni-pill-btn" id="desktop-theme-btn">主题</button>
                <button type="button" class="omni-pill-btn" id="desktop-rank-btn">极速榜</button>
                <button type="button" class="omni-pill-btn" id="desktop-save-btn">存档</button>
                <button type="button" class="omni-pill-btn" id="desktop-settings-btn">设置</button>
              </div>
            </div>

            <div class="board-frame-wrap">
              <div id="board-mount"></div>
            </div>

            <div class="stage-rule-strip" id="stage-rule-strip"></div>

            <!-- Mobile Contextual Strip (Hint / Killer Combos / Color Swatches) -->
            <div class="mobile-context-strip" id="mobile-context-strip"></div>
            <div class="mobile-color-bar" id="mobile-color-bar"></div>
          </main>

          <!-- Desktop Right Control Panel -->
          <aside class="right-panel">
            <div class="panel-card">
              <div class="input-header-row">
                <button type="button" class="direction-toggle" id="desktop-dir-btn"></button>
                <div class="entry-mode-tabs" id="desktop-entry-modes"></div>
              </div>
              <div class="color-palette-bar" id="desktop-color-bar"></div>
              <div class="numpad-grid" id="desktop-numpad"></div>
            </div>

            <div class="panel-card">
              <div class="tool-grid" id="desktop-tool-grid"></div>
            </div>

            <div class="panel-card context-card" id="desktop-context-panel"></div>
          </aside>
        </div>

        <!-- Mobile Bottom Dock (< 960px) -->
        <section class="mobile-dock">
          <div class="mobile-mode-row">
            <button type="button" class="direction-toggle compact" id="mobile-dir-btn"></button>
            <div class="entry-mode-tabs compact" id="mobile-entry-modes"></div>
          </div>
          <div class="mobile-tool-row" id="mobile-tool-row"></div>
          <div class="mobile-numpad" id="mobile-numpad"></div>
        </section>
      </div>
    `;

    // Bind DOM refs
    this.variantListEl = this.q('#desktop-variant-list');
    this.diffRowEl = this.q('#desktop-diff-row');
    this.dailyCardEl = this.q('#desktop-daily-card');
    this.statusTitleEl = this.q('#stage-title');
    this.statusBadgeEl = this.q('#stage-badge');
    this.statusTimerEl = this.q('#desktop-timer');
    this.mobileTimerEl = this.q('#mobile-timer');
    this.mobileVariantBtnEl = this.q('#mobile-variant-btn');
    this.ruleStripEl = this.q('#stage-rule-strip');
    this.numpadDesktopEl = this.q('#desktop-numpad');
    this.numpadMobileEl = this.q('#mobile-numpad');
    this.modeSwitchDesktopEl = this.q('#desktop-entry-modes');
    this.modeSwitchMobileEl = this.q('#mobile-entry-modes');
    this.directionBtnDesktopEl = this.q('#desktop-dir-btn') as HTMLButtonElement;
    this.directionBtnMobileEl = this.q('#mobile-dir-btn') as HTMLButtonElement;
    this.colorBarDesktopEl = this.q('#desktop-color-bar');
    this.colorBarMobileEl = this.q('#mobile-color-bar');
    this.toolGridDesktopEl = this.q('#desktop-tool-grid');
    this.toolRowMobileEl = this.q('#mobile-tool-row');
    this.contextPanelDesktopEl = this.q('#desktop-context-panel');
    this.contextStripMobileEl = this.q('#mobile-context-strip');
    this.pauseBtnDesktopEl = this.q('#desktop-pause-btn') as HTMLButtonElement;
    this.pauseBtnMobileEl = this.q('#mobile-pause-btn') as HTMLButtonElement;

    const boardMount = this.q('#board-mount');
    this.boardRenderer = new BoardRenderer(boardMount, (cellIdx) => this.handleCellClick(cellIdx));
    this.boardRenderer.onResumeClick(() => this.togglePause(false));

    // Wire static button events
    this.q('#desktop-new-btn').addEventListener('click', () => {
      void this.promptNewGame(this.session.puzzle.variant, this.store.preferences.lastDifficulty);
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

  private loadOrStartVariant(
    variant: VariantId,
    difficulty: Difficulty,
    forceNew: boolean
  ): void {
    this.isDailyMode = false;
    this.activeHint = null;
    this.paused = false;

    const existing = this.store.sessions[variant];
    if (!forceNew && existing && !existing.completed) {
      this.session = existing;
      this.store.preferences.lastVariant = variant;
      this.store.preferences.lastDifficulty = existing.puzzle.difficulty;
    } else {
      const puzzle = generatePuzzle(variant, difficulty);
      this.session = createFreshSession(puzzle);
      this.store.sessions[variant] = this.session;
      this.store.preferences.lastVariant = variant;
      this.store.preferences.lastDifficulty = difficulty;
    }

    this.selectedCell = this.findFirstEditableCell();
    if (this.lockedDigit > this.session.puzzle.size) this.lockedDigit = 1;
    this.persist();
    this.renderAll();
  }

  private startOrResumeDaily(): void {
    const spec = getDailyChallengeSpec(getTodayDateString());
    this.isDailyMode = true;
    this.activeHint = null;
    this.paused = false;

    if (this.store.dailySession && this.store.dailySession.puzzle.dailyDate === spec.date) {
      this.session = this.store.dailySession;
    } else {
      const puzzle = generatePuzzle(spec.variant, spec.difficulty, {
        seed: spec.seed,
        dailyDate: spec.date,
      });
      this.session = createFreshSession(puzzle);
      this.store.dailySession = this.session;
    }

    this.selectedCell = this.findFirstEditableCell();
    if (this.lockedDigit > this.session.puzzle.size) this.lockedDigit = 1;
    this.persist();
    this.renderAll();
    this.modals.toast(
      `已进入每日精选 ${spec.date} · ${VARIANT_MAP[spec.variant].name}（${DIFFICULTY_MAP[spec.difficulty].name}）`,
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
        message: `当前「${VARIANT_MAP[variant].name}」仍有未完成的残局进度，确定放弃本盘并生成全新唯一解题目吗？`,
        confirmText: '确认新开',
        cancelText: '继续本盘',
      });
      if (!ok) return;
    }
    this.loadOrStartVariant(variant, difficulty, true);
    soundEngine.chime();
    this.modals.toast(
      `已新开 ${VARIANT_MAP[variant].name} · ${DIFFICULTY_MAP[difficulty].name}`,
      'success',
      1800
    );
  }

  private async promptRestartCurrent(): Promise<void> {
    if (hasSessionProgress(this.session) || this.session.completed) {
      const ok = await this.modals.askConfirm({
        title: '重开本盘',
        message: '将清空本盘已填数字、双层草稿、染色与标记点，并重置计时，保留原题目从头再来。确定吗？',
        confirmText: '确认重开',
        cancelText: '取消',
        danger: true,
      });
      if (!ok) return;
    }
    const fresh = createFreshSession(this.session.puzzle);
    this.session = fresh;
    this.activeHint = null;
    this.paused = false;
    this.selectedCell = this.findFirstEditableCell();
    this.persist();
    this.renderAll();
    soundEngine.erase();
    this.modals.toast('已重置本盘至初始状态', 'info', 1800);
  }

  private switchVariant(variant: VariantId): void {
    if (!this.isDailyMode && this.session.puzzle.variant === variant) return;
    this.persist();
    const existing = this.store.sessions[variant];
    const diff = existing && !existing.completed
      ? existing.puzzle.difficulty
      : this.store.preferences.lastDifficulty;
    this.loadOrStartVariant(variant, diff, false);
    soundEngine.tap();
    if (existing && !existing.completed && hasSessionProgress(existing)) {
      this.modals.toast(`已自动续接「${VARIANT_MAP[variant].name}」上次残局`, 'info', 1700);
    }
  }

  private async selectDifficulty(diff: Difficulty): Promise<void> {
    this.store.preferences.lastDifficulty = diff;
    saveStore(this.store);
    if (this.isDailyMode || this.session.puzzle.difficulty !== diff) {
      await this.promptNewGame(this.session.puzzle.variant, diff);
    } else {
      this.renderDifficultyBar();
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
      isFast ? '快填锁定模式：点数字锁定，连续点格直填' : '选格填数模式：先点格子，再点数字填入',
      'info',
      1800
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

  private handleCellClick(cellIdx: number): void {
    if (this.paused) return;
    this.selectedCell = cellIdx;

    if (this.entryMode === 'color') {
      this.applyColorToCell(cellIdx, this.activeColor);
      return;
    }

    if (this.store.preferences.inputDirection === 'digit-first' && !this.session.completed) {
      if (this.session.puzzle.givens[cellIdx] === 0) {
        this.applyDigitToCell(cellIdx, this.lockedDigit);
        return;
      } else {
        // Clicking a given digit in fast mode locks onto that digit!
        const givenVal = this.session.values[cellIdx];
        if (givenVal > 0) {
          this.lockedDigit = givenVal;
        }
      }
    }

    soundEngine.tap();
    this.renderBoard();
    this.renderInputControls();
    this.renderContextPanels();
  }

  private handleDigitClick(digit: number): void {
    if (this.paused || this.session.completed) return;
    if (digit < 1 || digit > this.session.puzzle.size) return;

    if (this.entryMode === 'color') {
      this.entryMode = 'value';
    }

    if (this.store.preferences.inputDirection === 'digit-first') {
      this.lockedDigit = digit;
      soundEngine.tap();
      this.renderBoard();
      this.renderInputControls();
      return;
    }

    if (this.selectedCell < 0) return;
    this.applyDigitToCell(this.selectedCell, digit);
  }

  private applyColorToCell(cellIdx: number, colorId: number): void {
    this.pushUndo();
    this.session.colors[cellIdx] = this.session.colors[cellIdx] === colorId ? 0 : colorId;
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

  private applyDigitToCell(cellIdx: number, digit: number): void {
    const { puzzle } = this.session;
    if (puzzle.givens[cellIdx] !== 0) {
      soundEngine.tap();
      return;
    }

    this.activeHint = null;

    if (this.entryMode === 'center') {
      if (this.session.values[cellIdx] !== 0) {
        this.renderBoard();
        this.renderContextPanels();
        return;
      }
      this.pushUndo();
      this.session.centerNotes[cellIdx] ^= 1 << digit;
      soundEngine.note();
      this.persist();
      this.renderBoard();
      this.renderTools();
      this.renderContextPanels();
      return;
    }

    if (this.entryMode === 'corner') {
      if (this.session.values[cellIdx] !== 0) {
        this.renderBoard();
        this.renderContextPanels();
        return;
      }
      this.pushUndo();
      this.session.cornerNotes[cellIdx] ^= 1 << digit;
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

    if (prev === digit) {
      // Toggle off on same digit
      this.session.values[cellIdx] = 0;
      soundEngine.erase();
    } else {
      this.session.values[cellIdx] = digit;
      this.session.centerNotes[cellIdx] = 0;
      this.session.cornerNotes[cellIdx] = 0;

      // Auto-clean conflicting notes in all variant-aware peers!
      if (this.store.preferences.autoCleanNotes) {
        const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
        const bit = ~(1 << digit);
        for (const p of ctx.peers[cellIdx]) {
          this.session.centerNotes[p] &= bit;
          this.session.cornerNotes[p] &= bit;
        }
      }

      // Check error sound & mistake tracking
      const mode = this.store.preferences.errorCheckMode;
      let isErr = false;
      if (mode === 'solution') {
        isErr = digit !== puzzle.solution[cellIdx];
      } else if (mode === 'conflict') {
        const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
        isErr = findRuleConflicts(ctx, this.session.values).has(cellIdx);
      }

      if (isErr) {
        this.session.mistakes++;
        soundEngine.conflict();
      } else {
        soundEngine.place();
      }
    }

    this.persist();
    this.renderBoard();
    this.renderInputControls();
    this.renderTools();
    this.renderContextPanels();
    this.checkVictory();
  }

  private eraseSelected(): void {
    if (this.paused || this.session.completed || this.selectedCell < 0) return;
    const idx = this.selectedCell;
    if (this.session.puzzle.givens[idx] !== 0) {
      if (this.session.colors[idx] !== 0) {
        this.pushUndo();
        this.session.colors[idx] = 0;
        soundEngine.erase();
        this.persist();
        this.renderBoard();
        this.renderTools();
      }
      return;
    }
    const hasAnything =
      this.session.values[idx] !== 0 ||
      this.session.centerNotes[idx] !== 0 ||
      this.session.cornerNotes[idx] !== 0 ||
      this.session.colors[idx] !== 0;
    if (!hasAnything) return;

    this.activeHint = null;
    this.pushUndo();
    if (this.session.values[idx] !== 0) {
      this.session.values[idx] = 0;
    } else if (this.session.centerNotes[idx] !== 0 || this.session.cornerNotes[idx] !== 0) {
      this.session.centerNotes[idx] = 0;
      this.session.cornerNotes[idx] = 0;
    } else {
      this.session.colors[idx] = 0;
    }
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderInputControls();
    this.renderTools();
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
    this.modals.toast(`已按「${VARIANT_MAP[puzzle.variant].name}」全规则为 ${filledCount} 个空格生成候选数`, 'success', 2200);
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
    this.renderContextPanels();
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
    this.renderContextPanels();
    this.modals.toast('已回到分支标记点快照（支持撤回）', 'info', 2000);
  }

  private handleBookmarkClear(): void {
    if (!this.session.bookmark) return;
    this.session.bookmark = null;
    soundEngine.erase();
    this.persist();
    this.renderTools();
    this.renderContextPanels();
    this.modals.toast('已清除当前分支标记点', 'info', 1600);
  }

  private handleHintAction(): void {
    if (this.paused || this.session.completed) return;

    // 2nd click: apply the currently highlighted teaching hint!
    if (this.activeHint) {
      const { cell, digit } = this.activeHint;
      this.selectedCell = cell;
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
      soundEngine.place();
      this.persist();
      this.renderBoard();
      this.renderInputControls();
      this.renderTools();
      this.renderContextPanels();
      this.checkVictory();
      return;
    }

    // 1st click: analyze & teach without directly filling!
    const hint = findTeachingHint(this.session.puzzle, this.session.values);
    if (!hint) {
      this.modals.toast('盘面已全部填满', 'info', 1600);
      return;
    }
    this.activeHint = hint;
    this.selectedCell = hint.cell;
    soundEngine.chime();
    this.renderBoard();
    this.renderTools();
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

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (document.querySelector('.omni-modal-backdrop.open')) return;

      const key = e.key;
      const n = this.session.puzzle.size;

      if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'y') {
        e.preventDefault();
        this.redo();
        return;
      }

      if (key >= '1' && key <= String(n)) {
        e.preventDefault();
        this.handleDigitClick(Number(key));
        return;
      }
      if (key === 'Backspace' || key === 'Delete' || key === '0') {
        e.preventDefault();
        this.eraseSelected();
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
        e.preventDefault();
        if (this.selectedCell < 0) this.selectedCell = 0;
        let r = Math.floor(this.selectedCell / n);
        let c = this.selectedCell % n;
        if (key === 'ArrowUp') r = (r + n - 1) % n;
        if (key === 'ArrowDown') r = (r + 1) % n;
        if (key === 'ArrowLeft') c = (c + n - 1) % n;
        if (key === 'ArrowRight') c = (c + 1) % n;
        this.selectedCell = r * n + c;
        soundEngine.tap();
        this.renderBoard();
        this.renderContextPanels();
        return;
      }

      const lower = key.toLowerCase();
      if (lower === 'n') {
        this.setEntryMode(this.entryMode === 'center' ? 'value' : 'center');
      } else if (lower === 's') {
        this.setEntryMode(this.entryMode === 'corner' ? 'value' : 'corner');
      } else if (lower === 'c') {
        this.setEntryMode(this.entryMode === 'color' ? 'value' : 'color');
      } else if (lower === 'v') {
        this.setEntryMode('value');
      } else if (lower === 'z') {
        this.undo();
      } else if (lower === 'y') {
        this.redo();
      } else if (lower === 'h') {
        this.handleHintAction();
      } else if (lower === 'p') {
        this.togglePause();
      }
    });
  }

  // ==================== RENDERING ====================

  private renderAll(): void {
    this.renderLeftRail();
    this.renderHeaderAndMeta();
    this.renderBoard();
    this.renderInputControls();
    this.renderTools();
    this.renderContextPanels();
    this.updatePauseButtons();
  }

  private renderLeftRail(): void {
    const today = getTodayDateString();
    const spec = getDailyChallengeSpec(today);
    const dailyDone = Boolean(this.store.dailyCompleted[today]);
    const dailyInProg = Boolean(
      this.store.dailySession &&
        this.store.dailySession.puzzle.dailyDate === today &&
        !this.store.dailySession.completed &&
        hasSessionProgress(this.store.dailySession)
    );

    this.dailyCardEl.className = `daily-card${this.isDailyMode ? ' active' : ''}`;
    this.dailyCardEl.innerHTML = `
      <div class="daily-card-top">
        <span class="daily-pill">✦ 每日精选</span>
        <span class="daily-date">${today}</span>
      </div>
      <div class="daily-card-main">
        <span class="daily-vname">${VARIANT_MAP[spec.variant].name} · ${DIFFICULTY_MAP[spec.difficulty].name}</span>
        <span class="daily-status ${dailyDone ? 'done' : ''}">
          ${dailyDone ? '✓ 已打卡' : dailyInProg ? '续战残局' : '立即挑战'}
        </span>
      </div>
    `;
    this.dailyCardEl.onclick = () => this.startOrResumeDaily();

    // 12 Variants grid
    this.variantListEl.innerHTML = '';
    for (const v of VARIANTS) {
      const active = !this.isDailyMode && this.session.puzzle.variant === v.id;
      const saved = this.store.sessions[v.id];
      const hasSaved = Boolean(saved && !saved.completed && hasSessionProgress(saved));

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `variant-chip${active ? ' active' : ''}`;
      btn.innerHTML = `
        <span class="vc-icon">${v.accentIcon}</span>
        <span class="vc-name">${v.shortName}</span>
        ${hasSaved ? '<span class="vc-dot" aria-label="有未完残局"></span>' : ''}
      `;
      btn.addEventListener('click', () => this.switchVariant(v.id));
      this.variantListEl.appendChild(btn);
    }

    this.renderDifficultyBar();
  }

  private renderDifficultyBar(): void {
    const curDiff = this.session.puzzle.difficulty;
    this.diffRowEl.innerHTML = '';
    for (const d of DIFFICULTIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `diff-chip${!this.isDailyMode && curDiff === d.id ? ' active' : ''}`;
      btn.textContent = d.name;
      btn.addEventListener('click', () => void this.selectDifficulty(d.id));
      this.diffRowEl.appendChild(btn);
    }
  }

  private renderHeaderAndMeta(): void {
    const { puzzle } = this.session;
    const vMeta = VARIANT_MAP[puzzle.variant];
    const dMeta = DIFFICULTY_MAP[puzzle.difficulty];
    const timeText = formatDuration(this.session.elapsedSeconds);

    this.statusTitleEl.textContent = this.isDailyMode ? `每日精选 · ${vMeta.name}` : vMeta.name;
    this.statusBadgeEl.textContent = `${dMeta.name}级`;
    this.statusBadgeEl.style.setProperty('--diff-color', dMeta.badgeColor);
    this.statusTimerEl.textContent = timeText;
    this.mobileTimerEl.textContent = timeText;

    const mName = this.mobileVariantBtnEl.querySelector('.mvt-name');
    const mDiff = this.mobileVariantBtnEl.querySelector('.mvt-diff');
    if (mName) mName.textContent = this.isDailyMode ? `每日·${vMeta.shortName}` : vMeta.name;
    if (mDiff) mDiff.textContent = dMeta.name;

    this.ruleStripEl.innerHTML = `
      <span class="rule-badge">${vMeta.tag}</span>
      <span class="rule-text">${vMeta.ruleSummary}</span>
    `;
  }

  private renderBoard(): void {
    const isFast = this.store.preferences.inputDirection === 'digit-first';
    this.boardRenderer.render({
      session: this.session,
      selectedCell: this.selectedCell,
      highlightDigit: isFast ? this.lockedDigit : 0,
      highlightPeers: this.store.preferences.highlightPeers,
      highlightSameDigit: this.store.preferences.highlightSameDigit,
      errorCheckMode: this.store.preferences.errorCheckMode,
      activeHint: this.activeHint,
      paused: this.paused,
    });
  }

  private renderInputControls(): void {
    const isFast = this.store.preferences.inputDirection === 'digit-first';
    const dirLabel = isFast ? '⚡ 快填锁定' : '👆 选格填数';
    this.directionBtnDesktopEl.textContent = dirLabel;
    this.directionBtnDesktopEl.classList.toggle('is-fast', isFast);
    this.directionBtnMobileEl.textContent = isFast ? '⚡ 快填' : '👆 选格';
    this.directionBtnMobileEl.classList.toggle('is-fast', isFast);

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

    // 6-color palette bar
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

    // Digit counts (remaining to place)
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
        const isLocked = isFast && this.lockedDigit === d && this.entryMode !== 'color';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `num-key${isDone ? ' exhausted' : ''}${isLocked ? ' locked' : ''}`;
        btn.innerHTML = `
          <span class="nk-digit">${d}</span>
          <span class="nk-rem">${isDone ? '✓' : isMobile ? rem : `剩${rem}`}</span>
        `;
        btn.addEventListener('click', () => this.handleDigitClick(d));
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

    // Desktop Tool Grid
    this.toolGridDesktopEl.innerHTML = '';
    const desktopTools: Array<{
      label: string;
      icon: string;
      disabled?: boolean;
      highlight?: boolean;
      onClick: () => void;
    }> = [
      { label: '撤回', icon: '↶', disabled: !canUndo, onClick: () => this.undo() },
      { label: '重做', icon: '↷', disabled: !canRedo, onClick: () => this.redo() },
      { label: '擦除', icon: '⌫', onClick: () => this.eraseSelected() },
      { label: '自动候选', icon: '✦', onClick: () => this.fillAutoCandidates() },
      {
        label: hintPending ? '确认填入' : '教学提示',
        icon: hintPending ? '✓' : '💡',
        highlight: hintPending,
        onClick: () => this.handleHintAction(),
      },
      {
        label: hasBm ? '回到标记' : '立标快照',
        icon: hasBm ? '⚑' : '⚐',
        highlight: hasBm,
        onClick: () => (hasBm ? this.handleBookmarkRestore() : this.handleBookmarkSet()),
      },
    ];

    for (const t of desktopTools) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tool-btn${t.highlight ? ' active' : ''}`;
      if (t.disabled) btn.disabled = true;
      btn.innerHTML = `<span class="tb-icon">${t.icon}</span><span class="tb-label">${t.label}</span>`;
      btn.addEventListener('click', t.onClick);
      this.toolGridDesktopEl.appendChild(btn);
    }

    // If bookmark exists, show a sleek sub-row for re-marking / clearing bookmark
    if (hasBm) {
      const bmBar = document.createElement('div');
      bmBar.className = 'bookmark-subbar';
      bmBar.innerHTML = `
        <span class="bm-info">⚑ 已立分支标记点</span>
        <div class="bm-actions">
          <button type="button" class="bm-mini-btn" data-act="reset">重立</button>
          <button type="button" class="bm-mini-btn danger" data-act="clear">清除</button>
        </div>
      `;
      bmBar.querySelector('[data-act="reset"]')?.addEventListener('click', () => this.handleBookmarkSet());
      bmBar.querySelector('[data-act="clear"]')?.addEventListener('click', () => this.handleBookmarkClear());
      this.toolGridDesktopEl.appendChild(bmBar);
    }

    // Mobile compact tool row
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
      { label: '候选', icon: '✦', onClick: () => this.fillAutoCandidates() },
      {
        label: hintPending ? '填入' : '提示',
        icon: hintPending ? '✓' : '💡',
        highlight: hintPending,
        onClick: () => this.handleHintAction(),
      },
      {
        label: hasBm ? '回标' : '立标',
        icon: hasBm ? '⚑' : '⚐',
        highlight: hasBm,
        onClick: () => {
          if (!hasBm) {
            this.handleBookmarkSet();
          } else {
            this.openBookmarkQuickModal();
          }
        },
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

        const wrap = document.createElement('div');
        wrap.className = 'killer-helper';
        wrap.innerHTML = `
          <div class="kh-head">
            <span class="kh-title">∑ 杀手笼拆分速查</span>
            <span class="kh-sum-badge">${cage.cells.length} 格 = ${cage.sum}</span>
          </div>
          <div class="kh-stats">
            <span>已填之和 <strong>${filledSum}</strong></span>
            <span>剩余差值 <strong class="${remSum < 0 ? 'warn' : ''}">${remSum}</strong>（余 ${remCells} 格）</span>
          </div>
          <div class="kh-combos"></div>
          <div class="kh-tip">点击任意组合可划掉/恢复排除标记</div>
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

    // Default: Quick Ergonomic Preferences Card (Error check 3-tier + Large Font + Sound)
    const prefs = this.store.preferences;
    el.innerHTML = `
      <div class="quick-pref-panel">
        <div class="qp-title">实时查错与护眼</div>
        <div class="qp-seg" id="qp-err-seg">
          <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'off' ? ' active' : ''}" data-mode="off">纯硬核</button>
          <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'conflict' ? ' active' : ''}" data-mode="conflict">标冲突</button>
          <button type="button" class="qp-seg-btn${prefs.errorCheckMode === 'solution' ? ' active' : ''}" data-mode="solution">比终盘</button>
        </div>
        <div class="qp-toggles">
          <button type="button" class="qp-toggle-chip${prefs.largeFont ? ' active' : ''}" id="qp-large-font">
            <span>大字护眼</span>
            <strong>${prefs.largeFont ? '开' : '关'}</strong>
          </button>
          <button type="button" class="qp-toggle-chip${prefs.soundEnabled ? ' active' : ''}" id="qp-sound">
            <span>木石音效</span>
            <strong>${prefs.soundEnabled ? '开' : '关'}</strong>
          </button>
        </div>
        <div class="qp-shortcuts">快捷键：1~9 填数 · N 候选 · S 角落 · C 染色 · H 提示 · Z 撤回</div>
      </div>
    `;

    el.querySelectorAll('#qp-err-seg .qp-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = (btn as HTMLElement).dataset.mode as ErrorCheckMode;
        this.store.preferences.errorCheckMode = mode;
        saveStore(this.store);
        soundEngine.tap();
        this.renderBoard();
        this.renderContextPanels();
      });
    });

    el.querySelector('#qp-large-font')?.addEventListener('click', () => {
      this.store.preferences.largeFont = !this.store.preferences.largeFont;
      saveStore(this.store);
      this.applyAppearance();
      soundEngine.tap();
      this.renderContextPanels();
    });

    el.querySelector('#qp-sound')?.addEventListener('click', () => {
      this.store.preferences.soundEnabled = !this.store.preferences.soundEnabled;
      soundEngine.setEnabled(this.store.preferences.soundEnabled);
      saveStore(this.store);
      if (this.store.preferences.soundEnabled) soundEngine.tap();
      this.renderContextPanels();
    });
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
        const combos = getKillerComboListForCage(cage.cells.length, cage.sum, filled);
        const elim = new Set(this.session.killerEliminated[cage.id] ?? []);

        const strip = document.createElement('div');
        strip.className = 'mobile-killer-strip';
        strip.innerHTML = `
          <div class="mks-meta">笼和 ${cage.sum}（剩 ${remSum}）</div>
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

  private openBookmarkQuickModal(): void {
    const body = document.createElement('div');
    body.className = 'bm-modal-body';
    body.innerHTML = `
      <p class="omni-confirm-msg">当前已存在一个分支假设标记点快照，请选择操作：</p>
      <div class="bm-modal-btns">
        <button type="button" class="omni-btn primary" data-act="restore">⚑ 回到标记点快照</button>
        <button type="button" class="omni-btn ghost" data-act="reset">⚐ 用当前盘面重立标记点</button>
        <button type="button" class="omni-btn danger" data-act="clear">清除标记点</button>
      </div>
    `;
    const close = this.modals.openCustom({ title: '分支假设标记点', body });
    body.querySelector('[data-act="restore"]')?.addEventListener('click', () => {
      close();
      this.handleBookmarkRestore();
    });
    body.querySelector('[data-act="reset"]')?.addEventListener('click', () => {
      close();
      this.handleBookmarkSet();
    });
    body.querySelector('[data-act="clear"]')?.addEventListener('click', () => {
      close();
      this.handleBookmarkClear();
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
        <div><strong>工作台贴士：</strong></div>
        <ul>
          <li>每一种变体的残局都会独立自动保存，随时切换不怕丢进度。</li>
          <li>点击「教学提示」第 1 次先展示推理依据与讲解，第 2 次才填入答案。</li>
          <li>遇到困难分支可点「立标快照」，试错走不通时一键回退。</li>
        </ul>
      </div>
    `;
    this.modals.openCustom({ title: '规则与玩法说明', body });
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
            <span class="daily-vname">${VARIANT_MAP[spec.variant].name} · ${DIFFICULTY_MAP[spec.difficulty].name}</span>
            <span class="daily-status ${dailyDone ? 'done' : ''}">${dailyDone ? '✓ 已打卡' : '立即挑战'}</span>
          </div>
        </button>

        <div class="drawer-label">选择变体（带红点表示有未完残局，点击直接续玩）</div>
        <div class="drawer-variant-grid" id="dr-variants"></div>

        <div class="drawer-label">选择难度并开新局</div>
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
            <span>智能高亮同行 / 列 / 宫与变体关联格</span>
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
          this.renderContextPanels();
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
          this.renderContextPanels();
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
        <div class="rank-filters">
          <select class="omni-select" id="rk-variant">
            <option value="all">全部 12 种变体</option>
            ${VARIANTS.map((v) => `<option value="${v.id}" ${variantFilter === v.id ? 'selected' : ''}>${v.name}</option>`).join('')}
          </select>
          <select class="omni-select" id="rk-diff">
            <option value="all">全部难度</option>
            ${DIFFICULTIES.map((d) => `<option value="${d.id}" ${diffFilter === d.id ? 'selected' : ''}>${d.name}级</option>`).join('')}
          </select>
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
                          <td><span class="rk-diff">${DIFFICULTY_MAP[r.difficulty].name}</span></td>
                          <td class="rk-time">${formatDuration(r.elapsedSeconds)}</td>
                          <td class="rk-meta">提${r.hintsUsed} · 错${r.mistakes}</td>
                          <td class="rk-date">${ds}</td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>`
          }
        </div>
      `;

      body.querySelector('#rk-variant')?.addEventListener('change', (e) => {
        variantFilter = (e.target as HTMLSelectElement).value as VariantId | 'all';
        renderRank();
      });
      body.querySelector('#rk-diff')?.addEventListener('change', (e) => {
        diffFilter = (e.target as HTMLSelectElement).value as Difficulty | 'all';
        renderRank();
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
        <div class="ts-title">导出全量存档（12 变体残局 + Top 50 榜单 + 每日打卡 + 设置）</div>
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

  private openVictoryModal(): void {
    const { puzzle } = this.session;
    const vMeta = VARIANT_MAP[puzzle.variant];
    const dMeta = DIFFICULTY_MAP[puzzle.difficulty];
    const posterUrl = renderVictoryPosterDataUrl(
      this.session,
      this.store.preferences.theme,
      this.store.preferences.errorCheckMode
    );

    const body = document.createElement('div');
    body.className = 'victory-modal-body';
    body.innerHTML = `
      <div class="victory-stats-strip">
        <div class="vs-item"><small>变体</small><strong>${vMeta.name}</strong></div>
        <div class="vs-item"><small>难度</small><strong>${dMeta.name}级</strong></div>
        <div class="vs-item"><small>用时</small><strong>${formatDuration(this.session.elapsedSeconds)}</strong></div>
        <div class="vs-item"><small>提示 / 错</small><strong>${this.session.hintsUsed} / ${this.session.mistakes}</strong></div>
      </div>
      <div class="poster-preview-wrap">
        <img class="poster-preview-img" src="${posterUrl}" alt="万象数独通关战报海报" />
      </div>
    `;

    const footer = document.createElement('div');
    footer.className = 'omni-modal-actions victory-actions';
    footer.innerHTML = `
      <button type="button" class="omni-btn ghost" id="vic-rank">极速榜</button>
      <button type="button" class="omni-btn ghost" id="vic-dl">下载战报 PNG</button>
      <button type="button" class="omni-btn primary" id="vic-next">再来一局</button>
    `;

    const close = this.modals.openCustom({
      title: '✦ 恭喜通关！',
      subtitle: `${vMeta.name} · ${dMeta.name}级 唯一解完美达成`,
      wide: true,
      body,
      footer,
    });

    footer.querySelector('#vic-dl')?.addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = posterUrl;
      a.download = `omni-sudoku-${puzzle.variant}-${puzzle.difficulty}-${getTodayDateString()}.png`;
      a.click();
      this.modals.toast('已保存 1080×720 通关战报海报 PNG', 'success', 2000);
    });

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
