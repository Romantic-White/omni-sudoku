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
  JointNoteItem,
  MarginSide,
  MoveLogEntry,
  PersistedStore,
  QuickMarkSymbol,
  RecordEntry,
  ThemeId,
  ToolPanelId,
  VariantCategory,
  VariantId,
} from '../core/types.ts';
import {
  APP_AUTHOR,
  APP_VERSION,
  DIFFICULTIES,
  DIFFICULTY_MAP,
  formatSymbol,
  getDailyChallengeSpec,
  getPuzzleMaxDigit,
  getTodayDateString,
  parseSymbolChar,
  VARIANT_CATEGORIES,
  VARIANT_MAP,
  VARIANTS,
} from '../core/variants.ts';
import { generatePuzzle } from '../core/generator.ts';
import {
  compileContext,
  computeFogRevealed,
  findRuleConflicts,
  getLegalMask,
  validateCompletedBoard,
} from '../core/solver.ts';
import { getKillerCombinations } from '../core/killerCombos.ts';
import { findTeachingHint } from '../core/hintEngine.ts';
import {
  addCompletionRecord,
  ALL_TOOL_PANEL_IDS,
  applyLayeredErase,
  applyMultiColorToCells,
  createDefaultToolPanels,
  createFreshSession,
  getTopRecords,
  loadStore,
  normalizeSessionNotes,
  primaryColorFromMask,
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
import {
  isFullscreen,
  isFullscreenSupported,
  onFullscreenChange,
  toggleFullscreen,
} from '../utils/fullscreen.ts';
import { formatDuration, renderRecordPosterDataUrl } from '../utils/poster.ts';
import {
  auditRunIntegrity,
  ERROR_CHECK_TIER_MAP,
  ERROR_CHECK_TIERS,
  maxErrorCheckMode,
} from '../utils/runAudit.ts';
import { BoardRenderer, type ActiveMarginNote } from './boardRenderer.ts';
import { iconSvg, type OmniIconName } from './icons.ts';
import { ModalManager } from './modals.ts';
import { renderVariantRuleSheet } from './ruleSheet.ts';

const MAX_MARGIN_NOTE_LEN = 18;
const ZOOM_MIN = 0.45;
const ZOOM_MAX = 2.6;
const MOBILE_DOCK_TOOLS_KEY = 'omni_sudoku_mobile_dock_tools_v3';

type LandscapeTabId = 'keypad' | 'marks' | 'highlight' | 'drawing' | 'calc45';
type MobileExtraToolId = 'joint' | 'color' | 'highlight' | 'marks' | 'draw' | 'calc';

const DEFAULT_PINNED_MOBILE_TOOLS: readonly MobileExtraToolId[] = ['joint', 'color', 'highlight'];

const MOBILE_EXTRA_TOOLS: ReadonlyArray<{
  id: MobileExtraToolId;
  label: string;
  title: string;
  icon: OmniIconName;
  desc: string;
}> = [
  {
    id: 'joint',
    label: '边角',
    title: '边角微标',
    icon: 'pencil',
    desc: '在格线中点或四格交点贴上紧凑数字微标，辅助和差与数对推理',
  },
  {
    id: 'color',
    label: '涂色',
    title: '整格涂色',
    icon: 'palette',
    desc: '九色柔和底色，支持单色染色与多色斜切叠色分组',
  },
  {
    id: 'highlight',
    label: '高亮',
    title: '数字高亮',
    icon: 'highlight',
    desc: '点击数字开关全局相同数字与候选数高亮',
  },
  {
    id: 'marks',
    label: '符号',
    title: '快速符号',
    icon: 'marks',
    desc: '在格内印上 ○ × □ ◇ / ★ 推理符号，支持四色切换',
  },
  {
    id: 'draw',
    label: '标线',
    title: '画链 / 标线',
    icon: 'drawing',
    desc: '直接在可见盘面绘制实箭、虚箭、强弱链与格边墙',
  },
  {
    id: 'calc',
    label: '计算',
    title: '实时计算',
    icon: 'calc',
    desc: '边选格边统计求和、自定义差值与凑数拆分组合',
  },
];

const CELL_SWATCHES = [
  { id: 1, name: '天青蓝', hex: '#99cef5', stroke: '#3b8ec9' },
  { id: 2, name: '丁香紫', hex: '#c6b0f0', stroke: '#7c5cbf' },
  { id: 3, name: '浅绯粉', hex: '#f2a7b8', stroke: '#c95c76' },
  { id: 4, name: '青竹绿', hex: '#95ddb5', stroke: '#3a9d68' },
  { id: 5, name: '暖沙棕', hex: '#dfc198', stroke: '#9f7642' },
  { id: 6, name: '珊瑚橘', hex: '#f5b090', stroke: '#cc6c3e' },
  { id: 7, name: '嫩芽绿', hex: '#c6e284', stroke: '#7ba12b' },
  { id: 8, name: '奶油黄', hex: '#f5de82', stroke: '#b89422' },
  { id: 9, name: '雾雅灰', hex: '#c6ccd4', stroke: '#6c7785' },
] as const;

function makeBrushCursorDataUrl(fillHex: string, strokeHex: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">` +
    `<path d="M18.6 3.2c1.1-1.1 2.9-1.1 4 0l2.2 2.2c1.1 1.1 1.1 2.9 0 4l-9.2 9.2-6.2-6.2 9.2-9.2Z" fill="#5e4d3f" stroke="#1f1a16" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="M11.6 10.2l6.2 6.2-2.2 2.2-6.2-6.2 2.2-2.2Z" fill="#e6dfd5" stroke="#1f1a16" stroke-width="1.3" stroke-linejoin="round"/>` +
    `<path d="M9.4 12.4l6.2 6.2c-1.8 3.2-4.8 4.9-10.2 5.4-1.3.1-2.1-.7-2-2 .5-5.4 2.2-8.4 6-9.6Z" fill="${fillHex}" stroke="${strokeHex}" stroke-width="1.6" stroke-linejoin="round"/>` +
    `<circle cx="6.2" cy="21.8" r="1.3" fill="${strokeHex}"/>` +
    `</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 3 24`;
}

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

function parseDigitFromKeyboardEvent(e: KeyboardEvent, maxDigit: number = 9): number {
  const code = e.code || '';
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  if (m) return Number(m[1]);
  if (e.key >= '1' && e.key <= '9') return Number(e.key);
  if (e.key in SHIFT_SYMBOL_TO_DIGIT) return SHIFT_SYMBOL_TO_DIGIT[e.key];
  if (maxDigit >= 12 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (code === 'KeyA' || e.key.toUpperCase() === 'A') return 10;
    if (code === 'KeyB' || e.key.toUpperCase() === 'B') return 11;
    if (code === 'KeyC' || e.key.toUpperCase() === 'C') return 12;
  }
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

function cloneJointNotes(src: Record<string, JointNoteItem>): Record<string, JointNoteItem> {
  const out: Record<string, JointNoteItem> = {};
  for (const [k, v] of Object.entries(src)) {
    out[k] = { text: v.text, color: v.color };
  }
  return out;
}

function captureSnapshot(session: GameSession): BoardSnapshot {
  return {
    values: session.values.slice(),
    centerNotes: session.centerNotes.slice(),
    cornerNotes: session.cornerNotes.slice(),
    colors: session.colors.slice(),
    colorMasks: session.colorMasks.slice(),
    candidateColors: { ...session.candidateColors },
    links: session.links.map((l) => ({ ...l })),
    edgeWalls: session.edgeWalls.map((w) => ({ ...w })),
    jointNotes: cloneJointNotes(session.jointNotes),
    cellMarks: cloneCellMarks(session.cellMarks),
    killerEliminated: cloneKillerEliminated(session.killerEliminated),
  };
}

function applySnapshot(session: GameSession, snap: BoardSnapshot): void {
  session.values = snap.values.slice();
  session.centerNotes = snap.centerNotes.slice();
  session.cornerNotes = snap.cornerNotes.slice();
  session.colors = snap.colors.slice();
  session.colorMasks =
    snap.colorMasks && snap.colorMasks.length === snap.colors.length
      ? snap.colorMasks.slice()
      : snap.colors.map((c) => (c >= 1 && c <= 9 ? 1 << (c - 1) : 0));
  session.candidateColors = snap.candidateColors ? { ...snap.candidateColors } : {};
  session.links = snap.links ? snap.links.map((l) => ({ ...l })) : [];
  session.edgeWalls = snap.edgeWalls ? snap.edgeWalls.map((w) => ({ ...w })) : [];
  session.jointNotes = snap.jointNotes ? cloneJointNotes(snap.jointNotes) : {};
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
    session.topNotes?.some((s) => s.length > 0) ||
    session.bottomNotes?.some((s) => s.length > 0) ||
    session.leftNotes?.some((s) => s.length > 0) ||
    session.rightNotes?.some((s) => s.length > 0) ||
    Object.keys(session.edgeScratchNotes ?? {}).length > 0 ||
    Object.keys(session.jointNotes ?? {}).length > 0 ||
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

  /** Normal active single-cell editing focus */
  private focusedCell = -1;
  /** Persistent drag-pinned selection boxes (NEVER cleared by normal clicking or dragging elsewhere!) */
  private pinnedCells = new Set<number>();
  /** True right after drag-pinning or clicking batch pill; false after normal-clicking a single cell */
  private batchTargetActive = false;

  private activeMarginNote: ActiveMarginNote | null = null;
  private activeEdgeScratchKey: string | null = null;
  private activeJointKey: string | null = null;
  /** Primary keyboard entry mode (value / center / corner / color) */
  private entryMode: EntryMode = 'value';
  /** Number/candidate card sub-mode ('center' = 格内, 'corner' = 角落, 'joint' = 边角) */
  private candPadKind: 'center' | 'corner' | 'joint' = 'center';
  private activeCellColor = 1;
  private multiColorMode = false;
  private activeDrawTool: DrawToolId | null = null;
  private activeDrawColor: DrawInkColor = 'blue';
  private activeMarkColor: DrawInkColor = 'blue';
  private highlightedDigits = new Set<number>();
  private calcMinuend = '';
  private calcComboOpen = false;
  private calcComboCount = '';
  private calcComboSum = '';
  private calcComboStruck = new Set<string>();
  private activeHint: HintResult | null = null;
  private hintAlreadyCounted = false;
  private paused = false;
  private timerHandle: number | null = null;

  private variantMenuOpen = false;
  private openVariantCats = new Set<VariantCategory>();
  private assistMenuOpen = false;
  private mobileHighlightMode = false;
  private lastTapCell = -1;
  private lastTapTime = 0;
  private lastTapPreColorMask = 0;
  private dragPaintValue: number | null = null;
  private dragPaintBit = 0;
  private dragPaintAdd = true;
  private dragSelectAction: 'add' | 'remove' = 'add';
  private normalDragStartCell = -1;
  private normalDragTriggered = false;
  private edgeWallDragAdd = true;

  // Giant Canvas Pan/Zoom + Subgrid Focus + Draggable Floating Tool Window + Landscape Rail state
  private canvasZoom = 1;
  private canvasPanX = 0;
  private canvasPanY = 0;
  private focusedSubgridIndex = -1;
  private panHandMode = false;
  private spacePanHeld = false;
  private spaceDownDidPan = false;
  private isCanvasPanning = false;
  private isPinching = false;
  private wasMultiTouchGesture = false;
  private panStartX = 0;
  private altHoldActive = false;
  private restoreValueAfterJointCommit = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private tabHoldPending = false;
  private tabHoldTimer: number | null = null;
  private tabBrushActive = false;
  private tabWheelOpen = false;
  private tabBrushEraseMode = false;
  private tabWheelEl!: HTMLElement;
  private panStartY = 0;
  private panOriginX = 0;
  private panOriginY = 0;
  private activeTouchPointers = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private pinchStartMidX = 0;
  private pinchStartMidY = 0;
  private pinchOriginPanX = 0;
  private pinchOriginPanY = 0;

  private floatingTools = false;
  private floatingMinimized = false;
  private floatUserDragged = false;
  private floatPos = { x: -1, y: 64 };
  private isDraggingFloat = false;
  private floatDragStartX = 0;
  private floatDragStartY = 0;
  private floatDragOffsetX = 0;
  private floatDragOffsetY = 0;
  private lastNarrowDesktop = false;

  private landscapeTab: LandscapeTabId = 'keypad';
  private landscapeInputMode: 'value' | 'center' | 'joint' | 'color' = 'value';
  private pinnedMobileTools: MobileExtraToolId[] = [];
  private activeMobileExtraTool: MobileExtraToolId | null = null;
  private mobileCalcComboTab = false;
  private inHomeScreen = true;
  private homeSubView: 'landing' | 'levels' = 'landing';
  private homeSelectedDiff: Difficulty = 'intermediate';
  private homeDiffTouched = false;
  private homeOpenCats = new Set<VariantCategory>(['classic']);

  // Cached DOM references
  private shellEl!: HTMLElement;
  private homeScreenEl!: HTMLElement;
  private workspaceEl!: HTMLElement;
  private boardViewportEl!: HTMLElement;
  private boardTransformEl!: HTMLElement;
  private canvasHudEl!: HTMLElement;
  private statusOverlayEl!: HTMLElement;
  private desktopFloatBtnEl!: HTMLButtonElement;
  private fsBtnDesktopEl!: HTMLButtonElement;
  private fsBtnMobileEl!: HTMLButtonElement;
  private dropdownWrapEl!: HTMLElement;
  private dropdownTriggerEl!: HTMLButtonElement;
  private dropdownPanelEl!: HTMLElement;
  private assistDropdownWrapEl!: HTMLElement;
  private assistTriggerEl!: HTMLButtonElement;
  private assistPanelEl!: HTMLElement;
  private statusTimerEl!: HTMLElement;
  private mobileTimerEl!: HTMLElement;
  private mobileVariantBtnEl!: HTMLButtonElement;
  private rightWorkbenchEl!: HTMLElement;
  private landscapePanelEl!: HTMLElement;
  private landscapeRailEl!: HTMLElement;
  private numpadMobileEl!: HTMLElement;
  private modeSwitchMobileEl!: HTMLElement;
  private mobileUndoBtnEl!: HTMLButtonElement;
  private mobileRedoBtnEl!: HTMLButtonElement;
  private mobileToolboxBtnEl!: HTMLButtonElement;
  private pauseBtnDesktopEl!: HTMLButtonElement;
  private pauseBtnMobileEl!: HTMLButtonElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.store = loadStore();
    if (this.store.preferences.toolPreset === 'recommended') {
      this.store.preferences.toolPreset = 'expanded';
      for (const id of ALL_TOOL_PANEL_IDS) this.store.preferences.toolPanels[id] = true;
      saveStore(this.store);
    }
    this.pinnedMobileTools = this.loadPinnedMobileTools();
    this.homeSelectedDiff = this.store.preferences.lastDifficulty;
    const initCat = VARIANT_MAP[this.store.preferences.lastVariant]?.category ?? 'classic';
    this.homeOpenCats = new Set<VariantCategory>([initCat]);
    soundEngine.setEnabled(this.store.preferences.soundEnabled);
    this.modals = new ModalManager(document.body);

    this.applyAppearance();
    this.buildShell();
    onFullscreenChange(() => this.updateFullscreenButtons());
    this.prepareInitialSession();
    this.renderHomeScreen();
    this.bindKeyboard();
    this.bindGlobalClickClose();
    this.startTimer();
  }

  private syncSessionPeakErrorCheck(mode?: ErrorCheckMode): void {
    if (!this.session) return;
    const cur = mode ?? this.store.preferences.errorCheckMode;
    this.session.peakErrorCheckMode = this.session.peakErrorCheckMode
      ? maxErrorCheckMode(this.session.peakErrorCheckMode, cur)
      : cur;
  }

  private prepareInitialSession(): void {
    const v = this.store.preferences.lastVariant;
    const d = this.store.preferences.lastDifficulty;
    const existing = this.store.sessions[v];
    if (existing && !existing.completed) {
      this.session = normalizeSessionNotes(existing);
      this.syncSessionPeakErrorCheck();
    } else {
      this.session = createFreshSession(generatePuzzle(v, d), this.store.preferences.errorCheckMode);
    }
    this.focusedCell = this.findFirstEditableCell();
  }

  private enterHomeScreen(target: 'landing' | 'levels' = 'landing'): void {
    if (this.tabHoldPending || this.tabBrushActive || this.tabWheelOpen) {
      this.endTabColorBrush();
    }
    this.altHoldActive = false;
    this.restoreValueAfterJointCommit = false;
    if (this.activeJointKey) {
      this.boardRenderer.commitActiveJointEditor();
      this.activeJointKey = null;
    }
    this.toggleVariantMenu(false);
    this.toggleAssistMenu(false);
    if (this.session) {
      this.persist();
    }
    this.inHomeScreen = true;
    this.homeSubView = target;
    this.homeSelectedDiff = this.store.preferences.lastDifficulty;
    this.homeDiffTouched = false;
    const curCat = VARIANT_MAP[this.session?.puzzle.variant ?? this.store.preferences.lastVariant]?.category ?? 'classic';
    if (this.homeOpenCats.size === 0) this.homeOpenCats.add(curCat);
    this.shellEl.classList.add('is-home-screen');
    this.renderHomeScreen();
    soundEngine.tap();
  }

  private applyErrorCheckModeFromGame(nextMode: ErrorCheckMode): void {
    const prevMode = this.store.preferences.errorCheckMode;
    const prevPeak = this.session?.peakErrorCheckMode ?? prevMode;
    this.store.preferences.errorCheckMode = nextMode;
    if (!this.inHomeScreen) {
      this.syncSessionPeakErrorCheck(nextMode);
    }
    saveStore(this.store);
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
    if (this.inHomeScreen) this.renderHomeScreen();

    if (!this.inHomeScreen && prevMode !== nextMode) {
      const nextMeta = ERROR_CHECK_TIER_MAP[nextMode];
      const newPeak = this.session?.peakErrorCheckMode ?? nextMode;
      const peakMeta = ERROR_CHECK_TIER_MAP[newPeak];
      if (newPeak !== prevPeak) {
        this.modals.toast(
          `已切换至「${nextMeta.label}」模式（本局最高档已记录为：${peakMeta.label}）`,
          'info',
          2200
        );
      } else if (newPeak !== nextMode) {
        this.modals.toast(
          `已切回「${nextMeta.label}」（本局曾开启「${peakMeta.label}」，榜单仍按最高档记录）`,
          'info',
          2400
        );
      } else {
        this.modals.toast(`已切换至「${nextMeta.label}」模式`, 'info', 1600);
      }
    }
  }

  private enterGameScreen(): void {
    if (!this.inHomeScreen) return;
    this.inHomeScreen = false;
    this.shellEl.classList.remove('is-home-screen');
  }

  private launchVariantFromHome(variant: VariantId): void {
    const saved = this.store.sessions[variant];
    const hasActiveSaved = Boolean(saved && !saved.completed && hasSessionProgress(saved));
    this.enterGameScreen();
    if (hasActiveSaved && (!this.homeDiffTouched || saved!.puzzle.difficulty === this.homeSelectedDiff)) {
      this.loadOrStartVariant(variant, saved!.puzzle.difficulty, false);
    } else {
      this.loadOrStartVariant(variant, this.homeSelectedDiff, true);
    }
    soundEngine.tap();
    window.requestAnimationFrame(() => {
      this.syncFloatingLayout();
      this.canvasPanX = this.getDefaultFloatingPanX();
      this.applyCanvasTransform();
    });
  }

  private renderHomeScreen(): void {
    if (!this.homeScreenEl) return;

    const curTheme = this.store.preferences.theme;
    const themeLabelMap: Record<ThemeId, string> = {
      paper: '温润宣纸',
      bamboo: '静谧青竹',
      night: '深色夜览',
    };

    // Level-1 Minimalist Landing Page (Title + 3 Buttons: Levels / Settings / Theme + Bottom-Right Author Signature)
    if (this.homeSubView === 'landing') {
      this.homeScreenEl.classList.add('is-landing');
      this.homeScreenEl.classList.remove('is-levels');
      this.homeScreenEl.innerHTML = `
        <div class="landing-view">
          <div class="landing-center">
            <div class="landing-hero">
              <span class="brand-seal landing-seal">象</span>
              <h1 class="landing-title">万象数独</h1>
              <div class="landing-sub-row">
                <span class="landing-en">Omni Sudoku</span>
                <span class="landing-ver">${APP_VERSION}</span>
              </div>
            </div>

            <nav class="landing-menu" aria-label="主菜单">
              <button type="button" class="landing-btn is-primary" id="landing-levels-btn">选择关卡</button>
              <button type="button" class="landing-btn" id="landing-settings-btn">设置</button>
              <button type="button" class="landing-btn" id="landing-theme-btn">
                <span class="htp-dot dot-${curTheme}"></span>
                <span>主题 · ${themeLabelMap[curTheme]}</span>
              </button>
            </nav>
          </div>

          <div class="landing-author-sig">${APP_AUTHOR}</div>
        </div>
      `;

      this.homeScreenEl.querySelector('#landing-levels-btn')?.addEventListener('click', () => {
        this.homeSubView = 'levels';
        soundEngine.tap();
        this.renderHomeScreen();
      });
      this.homeScreenEl.querySelector('#landing-settings-btn')?.addEventListener('click', () => {
        this.openSettingsModal();
      });
      this.homeScreenEl.querySelector('#landing-theme-btn')?.addEventListener('click', () => {
        const order: ThemeId[] = ['paper', 'bamboo', 'night'];
        const next = order[(order.indexOf(this.store.preferences.theme) + 1) % order.length];
        this.setTheme(next, true);
      });
      return;
    }

    // Level-2 Level Selection Page (40 Variants, 5 Difficulties, 4 Modes, Daily, Utilities)
    this.homeScreenEl.classList.remove('is-landing');
    this.homeScreenEl.classList.add('is-levels');

    const today = getTodayDateString();
    const dailySpec = getDailyChallengeSpec(today);
    const dailyDone = Boolean(this.store.dailyCompleted[today]);
    const allCatsOpen = VARIANT_CATEGORIES.every((c) => this.homeOpenCats.has(c.id));

    // Find most recent active in-progress session for optional 1-line quick resume pill
    let resumeCandidate: { label: string; meta: string; isDaily: boolean; variant: VariantId } | null = null;
    const lastV = this.store.preferences.lastVariant;
    const lastSaved = this.store.sessions[lastV];
    if (lastSaved && !lastSaved.completed && hasSessionProgress(lastSaved)) {
      const vm = VARIANT_MAP[lastV];
      resumeCandidate = {
        label: `${vm.name} · ${safeDiffName(lastSaved.puzzle.difficulty)}级`,
        meta: formatDuration(lastSaved.elapsedSeconds),
        isDaily: false,
        variant: lastV,
      };
    } else if (
      this.store.dailySession &&
      !this.store.dailySession.completed &&
      this.store.dailySession.puzzle.dailyDate === today &&
      hasSessionProgress(this.store.dailySession)
    ) {
      const ds = this.store.dailySession;
      resumeCandidate = {
        label: `每日精选 · ${VARIANT_MAP[ds.puzzle.variant].name}`,
        meta: formatDuration(ds.elapsedSeconds),
        isDaily: true,
        variant: ds.puzzle.variant,
      };
    } else {
      let bestUpdated = -1;
      for (const [k, s] of Object.entries(this.store.sessions)) {
        if (!s || s.completed || !hasSessionProgress(s)) continue;
        if ((s.updatedAt ?? 0) > bestUpdated) {
          bestUpdated = s.updatedAt ?? 0;
          const vm = VARIANT_MAP[k as VariantId];
          if (vm) {
            resumeCandidate = {
              label: `${vm.name} · ${safeDiffName(s.puzzle.difficulty)}级`,
              meta: formatDuration(s.elapsedSeconds),
              isDaily: false,
              variant: k as VariantId,
            };
          }
        }
      }
    }

    const curErrMode = this.store.preferences.errorCheckMode;
    const curErrMeta = ERROR_CHECK_TIER_MAP[curErrMode] ?? ERROR_CHECK_TIER_MAP.conflict;
    const fsActive = isFullscreen();

    this.homeScreenEl.innerHTML = `
      <div class="home-inner">
        <header class="home-header">
          <div class="home-header-left">
            <button type="button" class="home-back-btn" id="home-back-landing-btn" aria-label="返回主页">
              <span>← 返回主页</span>
            </button>
            <div class="home-brand">
              <span class="brand-seal home-seal">象</span>
              <div class="home-brand-copy">
                <div class="home-title-row">
                  <h1 class="home-title">选择关卡</h1>
                  <span class="home-ver">${APP_VERSION}</span>
                </div>
                <p class="home-tagline">四十种变体数独 · 进入棋盘后开始计时</p>
              </div>
            </div>
          </div>
          ${
            resumeCandidate
              ? `<button type="button" class="home-resume-pill" id="home-resume-btn">
                  <span class="hrp-dot"></span>
                  <span class="hrp-lbl">继续上次残局</span>
                  <strong class="hrp-name">${resumeCandidate.label}</strong>
                  <span class="hrp-time">${resumeCandidate.meta}</span>
                  <span class="hrp-go">继续 →</span>
                </button>`
              : ''
          }
        </header>

        <section class="home-picker-section" aria-label="选择数独">
          <div class="home-picker-bar">
            <div class="home-picker-top-controls">
              <div class="home-diff-group" role="group" aria-label="选择难度">
                <span class="hpb-label">难度</span>
                <div class="home-diff-pills" id="home-diff-pills">
                  ${DIFFICULTIES.map(
                    (d) => `
                    <button type="button" class="home-diff-btn${this.homeSelectedDiff === d.id ? ' active' : ''}" data-diff="${d.id}">
                      ${d.name}
                    </button>`
                  ).join('')}
                </div>
              </div>

              <div class="home-picker-right">
                <button type="button" class="home-daily-btn${dailyDone ? ' is-done' : ''}" id="home-daily-btn">
                  <span class="hdb-star">✦</span>
                  <span class="hdb-text">每日精选 · ${VARIANT_MAP[dailySpec.variant].shortName}</span>
                  <span class="hdb-badge">${dailyDone ? '已打卡' : safeDiffName(dailySpec.difficulty)}</span>
                </button>
                <button type="button" class="home-expand-btn" id="home-toggle-all-cats">
                  ${allCatsOpen ? '折叠其余' : '展开全部'}
                </button>
              </div>
            </div>

            <div class="home-mode-row" role="group" aria-label="选择提醒模式">
              <div class="home-mode-group">
                <span class="hpb-label">模式</span>
                <div class="home-mode-pills" id="home-mode-pills">
                  ${ERROR_CHECK_TIERS.map(
                    (t) => `
                    <button type="button" class="home-mode-btn tone-${t.tone}${curErrMode === t.id ? ' active' : ''}" data-err-mode="${t.id}">
                      ${t.label}
                    </button>`
                  ).join('')}
                </div>
              </div>
              <span class="home-mode-hint">${curErrMeta.desc}</span>
            </div>
          </div>

          <div class="home-cat-scroll" id="home-cat-list"></div>
        </section>

        <footer class="home-footer">
          <div class="home-footer-controls">
            <div class="home-util-btns">
              <button type="button" class="home-ctrl-btn home-settings-btn" id="home-settings-btn">
                ${iconSvg('settings')}<span>设置</span>
              </button>
              <button type="button" class="home-ctrl-btn subtle" id="home-rank-btn">
                ${iconSvg('trophy')}<span>极速榜</span>
              </button>
              <button type="button" class="home-ctrl-btn subtle${fsActive ? ' active' : ''}" id="home-fs-btn" aria-label="${fsActive ? '退出全屏' : '进入全屏'}">
                ${iconSvg(fsActive ? 'exitFullscreen' : 'fullscreen')}<span>${fsActive ? '退出' : '全屏'}</span>
              </button>
            </div>
          </div>

          <div class="home-author-sig">${APP_AUTHOR}</div>
        </footer>
      </div>
    `;

    // Populate collapsible 5-category 40-variant list
    const catHost = this.homeScreenEl.querySelector('#home-cat-list') as HTMLElement;
    for (const cat of VARIANT_CATEGORIES) {
      const groupVars = VARIANTS.filter((v) => v.category === cat.id);
      const isOpen = this.homeOpenCats.has(cat.id);
      const savedCount = groupVars.filter((v) => {
        const s = this.store.sessions[v.id];
        return Boolean(s && !s.completed && hasSessionProgress(s));
      }).length;

      const sec = document.createElement('div');
      sec.className = `home-cat-group${isOpen ? ' is-open' : ' is-collapsed'}`;
      sec.innerHTML = `
        <button type="button" class="home-cat-head" aria-expanded="${isOpen}">
          <span class="hch-left">
            <span class="hch-title">${cat.title}</span>
            <span class="hch-count">${groupVars.length} 种</span>
            ${savedCount > 0 ? `<span class="hch-saved">${savedCount} 个残局</span>` : ''}
          </span>
          <span class="hch-caret">${isOpen ? '▾' : '▸'}</span>
        </button>
      `;

      sec.querySelector('.home-cat-head')?.addEventListener('click', () => {
        if (this.homeOpenCats.has(cat.id)) this.homeOpenCats.delete(cat.id);
        else this.homeOpenCats.add(cat.id);
        soundEngine.tap();
        this.renderHomeScreen();
      });

      if (isOpen) {
        const grid = document.createElement('div');
        grid.className = 'home-variant-grid';
        for (const v of groupVars) {
          const saved = this.store.sessions[v.id];
          const hasSaved = Boolean(saved && !saved.completed && hasSessionProgress(saved));
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `home-v-card${hasSaved ? ' has-saved' : ''}`;
          card.innerHTML = `
            <span class="hvc-icon">${v.accentIcon}</span>
            <span class="hvc-body">
              <span class="hvc-top">
                <span class="hvc-name">${v.name}</span>
                ${
                  hasSaved
                    ? `<span class="hvc-resume-tag"><span class="hvc-dot"></span>残局</span>`
                    : `<span class="hvc-tag">${v.tag}</span>`
                }
              </span>
              <span class="hvc-desc">${v.ruleSummary}</span>
            </span>
          `;
          card.addEventListener('click', () => this.launchVariantFromHome(v.id));
          grid.appendChild(card);
        }
        sec.appendChild(grid);
      }

      catHost.appendChild(sec);
    }

    // Bind home screen controls
    this.homeScreenEl.querySelector('#home-back-landing-btn')?.addEventListener('click', () => {
      this.homeSubView = 'landing';
      soundEngine.tap();
      this.renderHomeScreen();
    });

    if (resumeCandidate) {
      const target = resumeCandidate;
      this.homeScreenEl.querySelector('#home-resume-btn')?.addEventListener('click', () => {
        this.enterGameScreen();
        if (target.isDaily) {
          this.startOrResumeDaily();
        } else {
          const saved = this.store.sessions[target.variant];
          const diff = saved ? saved.puzzle.difficulty : this.store.preferences.lastDifficulty;
          this.loadOrStartVariant(target.variant, diff, false);
        }
        soundEngine.tap();
        window.requestAnimationFrame(() => {
          this.syncFloatingLayout();
          this.canvasPanX = this.getDefaultFloatingPanX();
          this.applyCanvasTransform();
        });
      });
    }

    this.homeScreenEl.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.diff as Difficulty;
        if (!d || d === this.homeSelectedDiff) return;
        this.homeSelectedDiff = d;
        this.homeDiffTouched = true;
        this.store.preferences.lastDifficulty = d;
        saveStore(this.store);
        soundEngine.tap();
        this.renderHomeScreen();
      });
    });

    this.homeScreenEl.querySelectorAll<HTMLButtonElement>('[data-err-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.errMode as ErrorCheckMode;
        if (!mode || mode === this.store.preferences.errorCheckMode) return;
        this.store.preferences.errorCheckMode = mode;
        saveStore(this.store);
        soundEngine.tap();
        this.renderHomeScreen();
      });
    });

    this.homeScreenEl.querySelector('#home-daily-btn')?.addEventListener('click', () => {
      this.enterGameScreen();
      this.startOrResumeDaily();
      window.requestAnimationFrame(() => {
        this.syncFloatingLayout();
        this.canvasPanX = this.getDefaultFloatingPanX();
        this.applyCanvasTransform();
      });
    });

    this.homeScreenEl.querySelector('#home-toggle-all-cats')?.addEventListener('click', () => {
      this.homeOpenCats.clear();
      if (allCatsOpen) {
        this.homeOpenCats.add('classic');
      } else {
        for (const c of VARIANT_CATEGORIES) this.homeOpenCats.add(c.id);
      }
      soundEngine.tap();
      this.renderHomeScreen();
    });

    this.homeScreenEl.querySelector('#home-settings-btn')?.addEventListener('click', () => {
      this.openSettingsModal();
    });

    this.homeScreenEl.querySelector('#home-rank-btn')?.addEventListener('click', () => {
      this.openLeaderboardModal();
    });

    this.homeScreenEl.querySelector('#home-fs-btn')?.addEventListener('click', () => {
      void this.handleFullscreenToggle();
    });
  }

  private loadPinnedMobileTools(): MobileExtraToolId[] {
    try {
      if (typeof localStorage === 'undefined') return [...DEFAULT_PINNED_MOBILE_TOOLS];
      const raw = localStorage.getItem(MOBILE_DOCK_TOOLS_KEY);
      if (!raw) return [...DEFAULT_PINNED_MOBILE_TOOLS];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [...DEFAULT_PINNED_MOBILE_TOOLS];
      const valid = new Set<string>(MOBILE_EXTRA_TOOLS.map((t) => t.id));
      const picked = new Set<MobileExtraToolId>();
      for (const item of parsed) {
        if (typeof item === 'string' && valid.has(item)) {
          picked.add(item as MobileExtraToolId);
        }
      }
      return MOBILE_EXTRA_TOOLS.map((t) => t.id).filter((id) => picked.has(id));
    } catch {
      return [...DEFAULT_PINNED_MOBILE_TOOLS];
    }
  }

  private savePinnedMobileTools(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(MOBILE_DOCK_TOOLS_KEY, JSON.stringify(this.pinnedMobileTools));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  private resetHiddenMobileModeToValue(hiddenIds: ReadonlySet<MobileExtraToolId>): void {
    if (this.activeMobileExtraTool && hiddenIds.has(this.activeMobileExtraTool)) {
      const removed = this.activeMobileExtraTool;
      this.activeMobileExtraTool = null;
      if (removed === 'highlight') this.mobileHighlightMode = false;
      if (removed === 'draw' && this.activeDrawTool && this.activeDrawTool !== 'joint-note') {
        this.activeDrawTool = null;
      }
      this.entryMode = 'value';
      this.landscapeInputMode = 'value';
    }
    if (hiddenIds.has('joint') && this.activeDrawTool === 'joint-note') {
      if (this.activeJointKey) {
        this.boardRenderer.commitActiveJointEditor();
        this.activeJointKey = null;
      }
      this.activeDrawTool = null;
      this.entryMode = 'value';
      this.landscapeInputMode = 'value';
    }
    if (hiddenIds.has('color') && this.entryMode === 'color') {
      this.entryMode = 'value';
      this.landscapeInputMode = 'value';
    }
  }

  private setPinnedMobileTools(nextList: readonly MobileExtraToolId[]): void {
    const nextSet = new Set<MobileExtraToolId>(nextList);
    const hidden = new Set<MobileExtraToolId>();
    for (const t of MOBILE_EXTRA_TOOLS) {
      if (!nextSet.has(t.id)) hidden.add(t.id);
    }
    this.pinnedMobileTools = MOBILE_EXTRA_TOOLS.map((t) => t.id).filter((id) => nextSet.has(id));
    this.resetHiddenMobileModeToValue(hidden);
    this.savePinnedMobileTools();
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private togglePinMobileTool(id: MobileExtraToolId): void {
    const has = this.pinnedMobileTools.includes(id);
    if (has) {
      this.pinnedMobileTools = this.pinnedMobileTools.filter((t) => t !== id);
      this.resetHiddenMobileModeToValue(new Set<MobileExtraToolId>([id]));
    } else {
      const next = new Set<MobileExtraToolId>([...this.pinnedMobileTools, id]);
      this.pinnedMobileTools = MOBILE_EXTRA_TOOLS.map((t) => t.id).filter((t) => next.has(t));
    }
    this.savePinnedMobileTools();
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private activateMobileExtraTool(id: MobileExtraToolId): void {
    if (!this.pinnedMobileTools.includes(id)) {
      const next = new Set<MobileExtraToolId>([...this.pinnedMobileTools, id]);
      this.pinnedMobileTools = MOBILE_EXTRA_TOOLS.map((t) => t.id).filter((t) => next.has(t));
      this.savePinnedMobileTools();
    }
    if (id === 'joint') {
      this.activeMobileExtraTool = null;
      this.mobileHighlightMode = false;
      this.landscapeInputMode = 'joint';
      this.setDrawTool('joint-note');
      return;
    }
    if (id === 'color') {
      this.activeMobileExtraTool = null;
      this.mobileHighlightMode = false;
      this.landscapeInputMode = 'color';
      this.setEntryMode('color');
      return;
    }
    this.activeMobileExtraTool = id;
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = null;
    if (this.activeJointKey) {
      this.boardRenderer.commitActiveJointEditor();
      this.activeJointKey = null;
    }
    if (id === 'highlight') {
      this.mobileHighlightMode = true;
      if (this.activeDrawTool) this.activeDrawTool = null;
    } else {
      this.mobileHighlightMode = false;
      if (id === 'draw') {
        if (!this.activeDrawTool || this.activeDrawTool === 'joint-note') {
          this.activeDrawTool = 'solid-arrow';
        }
      } else if (this.activeDrawTool) {
        this.activeDrawTool = null;
      }
    }
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private async handleFullscreenToggle(): Promise<void> {
    const res = await toggleFullscreen();
    this.updateFullscreenButtons();
    if (res === 'unsupported') {
      this.modals.toast('当前内置浏览器不支持全屏，请用系统 Edge/Chrome 打开或添加到主屏幕', 'info', 3000);
    }
  }

  private updateFullscreenButtons(): void {
    const active = isFullscreen();
    const ico = iconSvg(active ? 'exitFullscreen' : 'fullscreen');
    const label = active ? '退出全屏' : '进入全屏';

    if (this.fsBtnDesktopEl) {
      this.fsBtnDesktopEl.classList.remove('hidden-fs');
      this.fsBtnDesktopEl.classList.toggle('active', active);
      this.fsBtnDesktopEl.setAttribute('aria-label', label);
      this.fsBtnDesktopEl.innerHTML = `${ico}<span>${active ? '退出' : '全屏'}</span>`;
    }
    if (this.fsBtnMobileEl) {
      this.fsBtnMobileEl.classList.remove('hidden-fs');
      this.fsBtnMobileEl.classList.toggle('active', active);
      this.fsBtnMobileEl.setAttribute('aria-label', label);
      this.fsBtnMobileEl.innerHTML = ico;
    }
    const lFs = this.landscapePanelEl?.querySelector('#lp-fs') as HTMLButtonElement | null;
    if (lFs) {
      lFs.classList.remove('hidden-fs');
      lFs.classList.toggle('active', active);
      lFs.setAttribute('aria-label', label);
      lFs.innerHTML = ico;
    }
    const hFs = this.homeScreenEl?.querySelector('#home-fs-btn') as HTMLButtonElement | null;
    if (hFs) {
      hFs.classList.toggle('active', active);
      hFs.setAttribute('aria-label', label);
      hFs.innerHTML = `${ico}<span>${active ? '退出' : '全屏'}</span>`;
    }
  }

  private applyAppearance(): void {
    document.documentElement.dataset.theme = this.store.preferences.theme;
    document.documentElement.classList.toggle('large-font', this.store.preferences.largeFont);
    const themeColorMap: Record<ThemeId, string> = {
      paper: '#F6F1E7',
      bamboo: '#E7F0E9',
      night: '#14181C',
    };
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', themeColorMap[this.store.preferences.theme]);
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="omni-shell is-home-screen" id="omni-shell">
        <!-- Dedicated Home Screen (Default Launch View — Zero Auto-Timer!) -->
        <section class="home-screen" id="home-screen" aria-label="万象数独主页"></section>

        <!-- Unified Desktop Studio Top Bar (>= 1024px) -->
        <header class="desktop-topbar">
          <div class="topbar-left">
            <button type="button" class="brand-inline brand-home-btn" id="desktop-home-btn" aria-label="返回主页">
              <span class="brand-seal sm">象</span>
              <div class="brand-text-col">
                <span class="brand-title sm">万象数独</span>
                <span class="brand-sub sm">${APP_VERSION} · ${APP_AUTHOR}</span>
              </div>
              <span class="brand-home-chip">${iconSvg('home')}<span>主页</span></span>
            </button>

            <button type="button" class="omni-pill-btn subtle desktop-levels-btn" id="desktop-levels-btn" aria-label="返回选关">
              ${iconSvg('keypad')}<span>选关</span>
            </button>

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
              <button type="button" class="omni-icon-btn xs" id="desktop-pause-btn" aria-label="暂停或继续">${iconSvg('pause')}</button>
            </div>
            <button type="button" class="omni-pill-btn" id="desktop-float-btn">${iconSvg('float')}<span>悬浮</span></button>
            <button type="button" class="omni-pill-btn" id="desktop-new-btn">新开</button>
            <button type="button" class="omni-pill-btn" id="desktop-restart-btn">重开</button>
            <div class="assist-dropdown-wrap" id="assist-dropdown-wrap">
              <button type="button" class="omni-pill-btn" id="desktop-assist-btn" aria-haspopup="true" aria-expanded="false">辅助 ▾</button>
              <div class="assist-dropdown-panel" id="assist-dropdown-panel" role="menu"></div>
            </div>
            <button type="button" class="omni-pill-btn" id="desktop-rank-btn">极速榜</button>
            <button type="button" class="omni-pill-btn" id="desktop-keys-btn" aria-label="快捷键一览">${iconSvg('keyboard')}<span>快捷键</span></button>
            <button type="button" class="omni-pill-btn" id="desktop-settings-btn">设置</button>
            <button type="button" class="omni-pill-btn" id="desktop-fs-btn" aria-label="进入全屏">${iconSvg('fullscreen')}<span>全屏</span></button>
          </div>
        </header>

        <!-- Mobile Portrait Top Bar (< 1024px portrait, ultra-slim 1 row) -->
        <header class="mobile-topbar">
          <button type="button" class="omni-icon-btn sm mobile-home-btn" id="mobile-home-btn" aria-label="返回主页">${iconSvg('home')}</button>
          <button type="button" class="mobile-variant-trigger" id="mobile-variant-btn">
            <span class="mvt-name">经典数独</span>
            <span class="mvt-diff">进阶</span>
            <span class="mvt-caret">▾</span>
          </button>
          <div class="mobile-timer-wrap">
            <span class="timer-display" id="mobile-timer">00:00</span>
            <button type="button" class="omni-icon-btn sm" id="mobile-pause-btn" aria-label="暂停或继续">${iconSvg('pause')}</button>
          </div>
          <div class="mobile-top-actions">
            <button type="button" class="omni-icon-btn sm" id="mobile-toolbox-btn" aria-label="工具箱">${iconSvg('toolbox')}</button>
            <button type="button" class="omni-icon-btn sm" id="mobile-rule-btn" aria-label="玩法规则">${iconSvg('help')}</button>
            <button type="button" class="omni-icon-btn sm" id="mobile-assist-btn" aria-label="辅助功能">${iconSvg('assist')}</button>
            <button type="button" class="omni-icon-btn sm" id="mobile-rank-btn" aria-label="极速记录榜">${iconSvg('trophy')}</button>
            <button type="button" class="omni-icon-btn sm" id="mobile-settings-btn" aria-label="偏好设置">${iconSvg('settings')}</button>
            <button type="button" class="omni-icon-btn sm" id="mobile-fs-btn" aria-label="进入全屏">${iconSvg('fullscreen')}</button>
          </div>
        </header>

        <!-- Fixed-Viewport Workspace (Desktop / Floating Giant / Mobile Landscape / Portrait) -->
        <div class="workspace-layout" id="workspace-layout">
          <main class="center-stage">
            <div class="board-frame-wrap board-viewport" id="board-viewport">
              <div class="board-canvas-transform" id="board-canvas-transform">
                <div id="board-mount"></div>
              </div>
              <!-- Single Floating Status Overlay (0px layout shift / 0px board jump) -->
              <div class="board-status-overlay" id="board-status-overlay"></div>
              <!-- Floating Canvas Pan/Zoom & Mini-Compass HUD Bar -->
              <div class="canvas-hud-bar" id="canvas-hud-bar"></div>
            </div>
          </main>

          <!-- Wide Multi-Column Modular Workbench (Docked or Draggable Floating Window!) -->
          <aside class="right-panel" id="right-workbench"></aside>

          <!-- Mobile Landscape Compact Active Tool Panel + Far-Right Vertical Icon Rail -->
          <aside class="landscape-panel" id="landscape-panel"></aside>
          <nav class="landscape-rail" id="landscape-rail" aria-label="横屏工具栏"></nav>
        </div>

        <!-- Mobile Portrait Bottom Dock (Compact 3-Row: Mode+Undo/Redo Header + 2-Row Keypad/Tool) -->
        <section class="mobile-dock">
          <div class="mobile-dock-top-row">
            <div class="entry-mode-tabs compact" id="mobile-entry-modes"></div>
            <div class="mobile-undo-redo">
              <button type="button" class="mobile-ur-btn" id="mob-undo" aria-label="撤销">${iconSvg('undo')}</button>
              <button type="button" class="mobile-ur-btn" id="mob-redo" aria-label="重做">${iconSvg('redo')}</button>
            </div>
          </div>
          <div class="mobile-numpad" id="mobile-numpad"></div>
        </section>

        <!-- Floating Radial Color Wheel (Long-Press Tab on Desktop) -->
        <div class="tab-color-wheel" id="tab-color-wheel" aria-hidden="true"></div>
      </div>
    `;

    // Bind DOM refs
    this.shellEl = this.q('#omni-shell');
    this.tabWheelEl = this.q('#tab-color-wheel');
    this.homeScreenEl = this.q('#home-screen');
    this.workspaceEl = this.q('#workspace-layout');
    this.boardViewportEl = this.q('#board-viewport');
    this.boardTransformEl = this.q('#board-canvas-transform');
    this.canvasHudEl = this.q('#canvas-hud-bar');
    this.statusOverlayEl = this.q('#board-status-overlay');
    this.desktopFloatBtnEl = this.q('#desktop-float-btn') as HTMLButtonElement;
    this.fsBtnDesktopEl = this.q('#desktop-fs-btn') as HTMLButtonElement;
    this.fsBtnMobileEl = this.q('#mobile-fs-btn') as HTMLButtonElement;
    this.dropdownWrapEl = this.q('#variant-dropdown-wrap');
    this.dropdownTriggerEl = this.q('#variant-dropdown-trigger') as HTMLButtonElement;
    this.dropdownPanelEl = this.q('#variant-dropdown-panel');
    this.assistDropdownWrapEl = this.q('#assist-dropdown-wrap');
    this.assistTriggerEl = this.q('#desktop-assist-btn') as HTMLButtonElement;
    this.assistPanelEl = this.q('#assist-dropdown-panel');
    this.statusTimerEl = this.q('#desktop-timer');
    this.mobileTimerEl = this.q('#mobile-timer');
    this.mobileVariantBtnEl = this.q('#mobile-variant-btn') as HTMLButtonElement;
    this.rightWorkbenchEl = this.q('#right-workbench');
    this.landscapePanelEl = this.q('#landscape-panel');
    this.landscapeRailEl = this.q('#landscape-rail');
    this.numpadMobileEl = this.q('#mobile-numpad');
    this.modeSwitchMobileEl = this.q('#mobile-entry-modes');
    this.mobileUndoBtnEl = this.q('#mob-undo') as HTMLButtonElement;
    this.mobileRedoBtnEl = this.q('#mob-redo') as HTMLButtonElement;
    this.mobileToolboxBtnEl = this.q('#mobile-toolbox-btn') as HTMLButtonElement;
    this.pauseBtnDesktopEl = this.q('#desktop-pause-btn') as HTMLButtonElement;
    this.pauseBtnMobileEl = this.q('#mobile-pause-btn') as HTMLButtonElement;

    const boardMount = this.q('#board-mount');
    this.boardRenderer = new BoardRenderer(boardMount, {
      onCellPointerDown: (cellIdx, ev) => this.handleCellPointerDown(cellIdx, ev),
      onCellPointerEnter: (cellIdx) => this.handleCellPointerEnter(cellIdx),
      onRowRulerClick: (r) => this.pinWholeRow(r),
      onColRulerClick: (c) => this.pinWholeCol(c),
      onCornerRulerClick: () => this.clearPinnedCells(),
      onMarginNoteClick: (side, idx) => this.focusMarginNote(side, idx),
      onMarginNoteClearSingle: (side, idx) => this.clearSingleMarginNote(side, idx),
      onEdgeScratchClick: (key) => this.focusEdgeScratch(key),
      onEdgeScratchClearSingle: (key) => this.clearSingleEdgeScratch(key),
      onJointNoteSelect: (key) => this.handleJointNoteSelect(key),
      onJointNoteCommit: (key, text) => this.handleJointNoteCommit(key, text),
      onJointNoteCancel: () => this.handleJointNoteCancel(),
      onChainLinkCreate: (from, to) => this.toggleChainLink(from, to),
      onEdgeWallAction: (a, b, isStart) => this.handleEdgeWallAction(a, b, isStart),
    });
    this.boardRenderer.onResumeClick(() => this.togglePause(false));

    this.dropdownTriggerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleAssistMenu(false);
      this.toggleVariantMenu();
    });

    this.assistTriggerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleVariantMenu(false);
      this.toggleAssistMenu();
    });

    this.q('#desktop-home-btn').addEventListener('click', () => this.enterHomeScreen('landing'));
    this.q('#desktop-levels-btn').addEventListener('click', () => this.enterHomeScreen('levels'));
    this.q('#mobile-home-btn').addEventListener('click', () => this.enterHomeScreen('landing'));
    this.q('#desktop-float-btn').addEventListener('click', () => this.toggleFloatingTools());
    this.q('#desktop-new-btn').addEventListener('click', () => {
      void this.promptNewGame(this.session.puzzle.variant, this.session.puzzle.difficulty);
    });
    this.q('#desktop-restart-btn').addEventListener('click', () => void this.promptRestartCurrent());
    this.q('#stage-rule-btn').addEventListener('click', () => this.openRuleModal());
    this.q('#desktop-rank-btn').addEventListener('click', () => this.openLeaderboardModal());
    this.q('#desktop-keys-btn').addEventListener('click', () => this.openShortcutsModal());
    this.q('#desktop-settings-btn').addEventListener('click', () => this.openSettingsModal());

    this.mobileVariantBtnEl.addEventListener('click', () => this.openVariantDrawerModal());
    this.mobileToolboxBtnEl.addEventListener('click', () => this.openMobileToolboxModal());
    this.mobileUndoBtnEl.addEventListener('click', () => this.undo());
    this.mobileRedoBtnEl.addEventListener('click', () => this.redo());
    this.q('#mobile-rule-btn').addEventListener('click', () => this.openRuleModal());
    this.q('#mobile-assist-btn').addEventListener('click', () => this.openAssistModal());
    this.q('#mobile-rank-btn').addEventListener('click', () => this.openLeaderboardModal());
    this.q('#mobile-settings-btn').addEventListener('click', () => this.openSettingsModal());

    this.pauseBtnDesktopEl.addEventListener('click', () => this.togglePause());
    this.pauseBtnMobileEl.addEventListener('click', () => this.togglePause());
    this.fsBtnDesktopEl.addEventListener('click', () => void this.handleFullscreenToggle());
    this.fsBtnMobileEl.addEventListener('click', () => void this.handleFullscreenToggle());
    this.updateFullscreenButtons();

    this.bindCanvasPanZoom();
    this.bindFloatingDrag();
  }

  // ==================== GIANT CANVAS PAN / ZOOM & FLOATING WINDOW ====================

  /**
   * Computes a gentle horizontal center offset when the floating tool window is open and
   * anchored at its default right edge on desktop, so the board & HUD start cleanly in the
   * unobstructed area while #board-viewport itself remains 100% full-width and unclipped!
   */
  private getDefaultFloatingPanX(): number {
    if (
      !this.floatingTools ||
      this.floatingMinimized ||
      this.floatUserDragged ||
      window.innerWidth < 1024
    ) {
      return 0;
    }
    const panelW =
      this.rightWorkbenchEl.offsetWidth > 160
        ? this.rightWorkbenchEl.offsetWidth
        : Math.min(412, Math.max(360, Math.round(window.innerWidth * 0.31)));
    return -Math.round((panelW + 14) / 2);
  }

  private applyCanvasTransform(): void {
    this.boardTransformEl.style.transform = `translate(${this.canvasPanX.toFixed(1)}px, ${this.canvasPanY.toFixed(1)}px) scale(${this.canvasZoom.toFixed(3)})`;
    const isPanningNow = this.panHandMode || this.spacePanHeld;
    this.boardViewportEl.classList.toggle('is-pan-mode', isPanningNow);
    this.boardViewportEl.classList.toggle('is-dragging-pan', this.isCanvasPanning || this.isPinching);
  }

  private resetCanvasView(): void {
    this.canvasZoom = 1;
    this.canvasPanX = this.getDefaultFloatingPanX();
    this.canvasPanY = 0;
    this.focusedSubgridIndex = -1;
    this.panHandMode = false;
    this.boardTransformEl.classList.add('is-smooth-pan');
    this.applyCanvasTransform();
    window.setTimeout(() => this.boardTransformEl.classList.remove('is-smooth-pan'), 260);
    this.renderCanvasHud();
    this.renderBoard();
  }

  private focusSubgrid(sgIdx: number): void {
    const subgrids = this.session.puzzle.subgrids;
    if (!subgrids || sgIdx < 0 || sgIdx >= subgrids.length) {
      this.resetCanvasView();
      return;
    }
    const n = this.session.puzzle.size;
    const sg = subgrids[sgIdx];
    const cx = sg.c0 + 4.5;
    const cy = sg.r0 + 4.5;
    const dxFrac = (cx - n / 2) / n;
    const dyFrac = (cy - n / 2) / n;
    const targetZoom = n === 21 ? 1.85 : 1.48;
    const stageEl = this.boardViewportEl.querySelector('.board-stage') as HTMLElement | null;
    const boardPx = stageEl?.offsetWidth || this.boardTransformEl.offsetWidth || 620;

    this.focusedSubgridIndex = sgIdx;
    this.canvasZoom = targetZoom;
    this.canvasPanX = this.getDefaultFloatingPanX() - dxFrac * boardPx * targetZoom;
    this.canvasPanY = -dyFrac * boardPx * targetZoom;

    this.boardTransformEl.classList.add('is-smooth-pan');
    this.applyCanvasTransform();
    window.setTimeout(() => this.boardTransformEl.classList.remove('is-smooth-pan'), 260);
    soundEngine.tap();
    this.renderCanvasHud();
    this.renderBoard();
  }

  private adjustCanvasZoom(delta: number): void {
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((this.canvasZoom + delta) * 100) / 100));
    this.canvasZoom = next;
    if (Math.abs(this.canvasZoom - 1) < 0.03) {
      this.canvasZoom = 1;
      this.canvasPanX = this.getDefaultFloatingPanX();
      this.canvasPanY = 0;
      this.focusedSubgridIndex = -1;
    }
    this.applyCanvasTransform();
    this.renderCanvasHud();
  }

  private togglePanHandMode(force?: boolean): void {
    this.panHandMode = force !== undefined ? force : !this.panHandMode;
    if (this.panHandMode) {
      this.boardRenderer.cancelActiveDrag(false);
    }
    soundEngine.tap();
    this.applyCanvasTransform();
    this.renderCanvasHud();
    this.renderBoard();
  }

  private toggleFloatingTools(force?: boolean): void {
    this.floatingTools = force !== undefined ? force : !this.floatingTools;
    this.floatUserDragged = false;
    if (this.floatingTools) {
      this.floatingMinimized = false;
    }
    soundEngine.tap();
    this.syncFloatingLayout();
    this.renderWorkbench();
    // Re-sync after workbench renders so panel width is exact, then smoothly position canvas
    this.syncFloatingLayout();
    if (!this.floatingTools) {
      this.canvasZoom = 1;
      this.canvasPanX = 0;
      this.canvasPanY = 0;
      this.focusedSubgridIndex = -1;
    } else if (this.focusedSubgridIndex === -1 && Math.abs(this.canvasZoom - 1) < 0.04) {
      this.canvasPanX = this.getDefaultFloatingPanX();
      this.canvasPanY = 0;
    }
    this.boardTransformEl.classList.add('is-smooth-pan');
    this.applyCanvasTransform();
    window.setTimeout(() => this.boardTransformEl.classList.remove('is-smooth-pan'), 260);
    this.renderCanvasHud();
  }

  private syncFloatingLayout(): void {
    const isGiant = Boolean(VARIANT_MAP[this.session?.puzzle.variant]?.isGiant);
    this.workspaceEl.classList.toggle('is-floating-layout', this.floatingTools);
    this.workspaceEl.classList.toggle('is-giant-variant', isGiant);
    this.rightWorkbenchEl.classList.toggle('is-floating', this.floatingTools);
    this.rightWorkbenchEl.classList.toggle('is-minimized', this.floatingTools && this.floatingMinimized);
    this.desktopFloatBtnEl.innerHTML = this.floatingTools
      ? `${iconSvg('dock')}<span>停靠</span>`
      : `${iconSvg('float')}<span>悬浮</span>`;
    this.desktopFloatBtnEl.classList.toggle('active', this.floatingTools);

    if (this.floatingTools) {
      if (!this.floatUserDragged) {
        // Right-edge CSS anchored (right: 14px; top: 64px; left: auto) — never stale across resizes or wide screens!
        this.rightWorkbenchEl.style.left = '';
        this.rightWorkbenchEl.style.right = '';
        this.rightWorkbenchEl.style.top = '';
      } else {
        const panelW = this.floatingMinimized
          ? 148
          : Math.min(412, Math.max(360, this.rightWorkbenchEl.offsetWidth || Math.round(window.innerWidth * 0.31)));
        const panelH = this.floatingMinimized ? 44 : Math.min(460, this.rightWorkbenchEl.offsetHeight || 360);
        const clampedX = Math.max(8, Math.min(window.innerWidth - panelW - 8, this.floatPos.x));
        const clampedY = Math.max(54, Math.min(window.innerHeight - Math.min(panelH, 160) - 8, this.floatPos.y));
        this.floatPos.x = clampedX;
        this.floatPos.y = clampedY;
        this.rightWorkbenchEl.style.right = 'auto';
        this.rightWorkbenchEl.style.left = `${clampedX}px`;
        this.rightWorkbenchEl.style.top = `${clampedY}px`;
      }
    } else {
      this.rightWorkbenchEl.style.left = '';
      this.rightWorkbenchEl.style.right = '';
      this.rightWorkbenchEl.style.top = '';
    }

    const hudShift = this.getDefaultFloatingPanX();
    this.boardViewportEl.style.setProperty('--float-hud-shift', `${hudShift}px`);
  }

  private bindCanvasPanZoom(): void {
    this.lastNarrowDesktop = window.innerWidth >= 1024 && window.innerWidth < 1240;

    this.boardViewportEl.addEventListener('contextmenu', (e) => {
      if (this.store.preferences.allowRightDragPan) {
        e.preventDefault();
      }
    });

    this.boardViewportEl.addEventListener(
      'wheel',
      (e) => {
        const isGiant = Boolean(VARIANT_MAP[this.session?.puzzle.variant]?.isGiant);
        if (!isGiant && !e.ctrlKey && !e.metaKey && Math.abs(this.canvasZoom - 1) < 0.01) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 0.12 : -0.12;
        this.adjustCanvasZoom(factor);
      },
      { passive: false }
    );

    this.boardViewportEl.addEventListener('pointerdown', (e) => {
      const tgt = e.target as HTMLElement | null;
      if (tgt?.closest('.canvas-hud-bar') || tgt?.closest('.board-status-overlay')) return;

      if (e.pointerType === 'touch') {
        this.activeTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.activeTouchPointers.size >= 2) {
          this.boardRenderer.cancelActiveDrag(true);
          this.wasMultiTouchGesture = true;
          this.isPinching = true;
          const pts = Array.from(this.activeTouchPointers.values()).slice(0, 2);
          this.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
          this.pinchStartZoom = this.canvasZoom;
          this.pinchStartMidX = (pts[0].x + pts[1].x) / 2;
          this.pinchStartMidY = (pts[0].y + pts[1].y) / 2;
          this.pinchOriginPanX = this.canvasPanX;
          this.pinchOriginPanY = this.canvasPanY;
          this.isCanvasPanning = false;
          this.normalDragStartCell = -1;
          this.applyCanvasTransform();
          return;
        }
        if (this.wasMultiTouchGesture) return;
      }

      const isGiant = Boolean(VARIANT_MAP[this.session?.puzzle.variant]?.isGiant);
      const canBackdropPan = isGiant || this.floatingTools || Math.abs(this.canvasZoom - 1) > 0.02;
      const onEmptyBackdrop =
        canBackdropPan &&
        e.button === 0 &&
        this.activeDrawTool === null &&
        tgt !== null &&
        !tgt.closest('.board-cell') &&
        !tgt.closest('.margin-note-cell') &&
        !tgt.closest('.joint-editor-popover') &&
        !tgt.closest('.ruler-btn') &&
        !tgt.closest('.ruler-corner-btn');

      // Pan methods: empty-backdrop left-drag, Space+left-drag, middle-mouse drag, ✋ hand mode (desktop + mobile), or optional right-drag
      const allowRightPan = Boolean(this.store.preferences.allowRightDragPan) && e.button === 2;
      const wantsPan =
        onEmptyBackdrop ||
        e.button === 1 ||
        allowRightPan ||
        ((e.button === 0 || e.pointerType === 'touch') && (this.panHandMode || this.spacePanHeld));

      if (wantsPan) {
        e.preventDefault();
        this.isCanvasPanning = true;
        this.panStartX = e.clientX;
        this.panStartY = e.clientY;
        this.panOriginX = this.canvasPanX;
        this.panOriginY = this.canvasPanY;
        this.applyCanvasTransform();
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && this.activeTouchPointers.has(e.pointerId)) {
        this.activeTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.activeTouchPointers.size >= 2 && this.pinchStartDist > 0) {
          const pts = Array.from(this.activeTouchPointers.values()).slice(0, 2);
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;
          const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.pinchStartZoom * (dist / this.pinchStartDist)));
          this.canvasZoom = Math.round(next * 100) / 100;
          this.canvasPanX = this.pinchOriginPanX + (midX - this.pinchStartMidX);
          this.canvasPanY = this.pinchOriginPanY + (midY - this.pinchStartMidY);
          this.applyCanvasTransform();
          const pctEl = this.canvasHudEl.querySelector('.chud-pct');
          if (pctEl) pctEl.textContent = `${Math.round(this.canvasZoom * 100)}%`;
          return;
        }
        if (this.wasMultiTouchGesture) return;
      }

      if (this.isCanvasPanning) {
        if (this.spacePanHeld) this.spaceDownDidPan = true;
        this.canvasPanX = this.panOriginX + (e.clientX - this.panStartX);
        this.canvasPanY = this.panOriginY + (e.clientY - this.panStartY);
        this.applyCanvasTransform();
      }
    });

    const stopPan = (e: PointerEvent): void => {
      const wasTouch = e.pointerType === 'touch';
      this.activeTouchPointers.delete(e.pointerId);
      const finishedPinch = this.isPinching && this.activeTouchPointers.size < 2;
      if (finishedPinch) {
        this.pinchStartDist = 0;
        this.isPinching = false;
        this.applyCanvasTransform();
        this.renderCanvasHud();
      }
      if (wasTouch && this.activeTouchPointers.size === 0) {
        this.wasMultiTouchGesture = false;
      }
      if (this.isCanvasPanning) {
        this.isCanvasPanning = false;
        this.applyCanvasTransform();
      }
    };
    window.addEventListener('pointerup', stopPan);
    window.addEventListener('pointercancel', stopPan);

    window.addEventListener('resize', () => {
      if (this.floatingTools) {
        this.syncFloatingLayout();
        if (!this.floatUserDragged && this.focusedSubgridIndex === -1 && Math.abs(this.canvasZoom - 1) < 0.04) {
          this.canvasPanX = this.getDefaultFloatingPanX();
          this.applyCanvasTransform();
        }
      }
      if (this.entryMode === 'color') this.renderStatusOverlay();
      const narrow = window.innerWidth >= 1024 && window.innerWidth < 1240;
      if (narrow !== this.lastNarrowDesktop) {
        this.lastNarrowDesktop = narrow;
        this.renderWorkbench();
      }
    });
  }

  private bindFloatingDrag(): void {
    this.rightWorkbenchEl.addEventListener('pointerdown', (e) => {
      if (!this.floatingTools) return;
      const handle = (e.target as HTMLElement).closest('.wb-float-handle, .wb-float-pill-drag');
      if (!handle || (e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      this.isDraggingFloat = true;
      const rect = this.rightWorkbenchEl.getBoundingClientRect();
      this.floatDragStartX = e.clientX;
      this.floatDragStartY = e.clientY;
      this.floatDragOffsetX = e.clientX - rect.left;
      this.floatDragOffsetY = e.clientY - rect.top;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDraggingFloat || !this.floatingTools) return;
      if (!this.floatUserDragged && Math.hypot(e.clientX - this.floatDragStartX, e.clientY - this.floatDragStartY) < 3) {
        return;
      }
      if (!this.floatUserDragged) {
        this.floatUserDragged = true;
        this.boardViewportEl.style.setProperty('--float-hud-shift', '0px');
      }
      const maxW = this.floatingMinimized ? 148 : Math.min(420, this.rightWorkbenchEl.offsetWidth || 390);
      this.floatPos.x = Math.max(8, Math.min(window.innerWidth - maxW - 8, e.clientX - this.floatDragOffsetX));
      this.floatPos.y = Math.max(54, Math.min(window.innerHeight - 54, e.clientY - this.floatDragOffsetY));
      this.rightWorkbenchEl.style.right = 'auto';
      this.rightWorkbenchEl.style.left = `${this.floatPos.x}px`;
      this.rightWorkbenchEl.style.top = `${this.floatPos.y}px`;
    });

    window.addEventListener('pointerup', () => {
      this.isDraggingFloat = false;
    });
  }

  /** Compact status descriptor merged inline into mobile .canvas-hud-bar (single floating row!) */
  private getCompactMobileHudStatus(): {
    text: string;
    tone: 'hl' | 'draw' | 'sel';
    clearLabel: string;
    onClear: () => void;
  } | null {
    if (this.mobileHighlightMode || this.activeMobileExtraTool === 'highlight') {
      const n = this.highlightedDigits.size;
      if (n > 0) {
        return {
          text: `高亮(${n})`,
          tone: 'hl',
          clearLabel: '清除高亮',
          onClear: () => {
            this.highlightedDigits.clear();
            soundEngine.erase();
            this.renderBoard();
            this.renderWorkbench();
            this.renderMobileDock();
            this.renderStatusOverlay();
          },
        };
      }
      return {
        text: '高亮',
        tone: 'hl',
        clearLabel: '退出高亮',
        onClear: () => {
          this.mobileHighlightMode = false;
          if (this.activeMobileExtraTool === 'highlight') this.activeMobileExtraTool = null;
          soundEngine.tap();
          this.renderMobileDock();
          this.renderStatusOverlay();
        },
      };
    }

    if (this.activeDrawTool) {
      const label =
        this.activeDrawTool === 'joint-note'
          ? '边角'
          : (DRAW_TOOLS.find((t) => t.id === this.activeDrawTool)?.label ?? '标线');
      return {
        text: label,
        tone: 'draw',
        clearLabel: `退出${label}`,
        onClear: () => this.setDrawTool(null),
      };
    }

    const isSticky = this.isStickySelectionActive();
    if (this.pinnedCells.size > 1 || (isSticky && this.pinnedCells.size > 0)) {
      return {
        text: `${this.pinnedCells.size}格`,
        tone: 'sel',
        clearLabel: '清空选框',
        onClear: () => this.clearPinnedCells(),
      };
    }

    return null;
  }

  private renderCanvasHud(): void {
    const variant = this.session?.puzzle.variant;
    const isGiant = Boolean(VARIANT_MAP[variant]?.isGiant);
    const showHud = isGiant || this.floatingTools || Math.abs(this.canvasZoom - 1) > 0.02 || this.panHandMode;
    this.canvasHudEl.classList.toggle('visible', showHud);
    this.boardViewportEl.classList.toggle('has-canvas-hud', showHud);
    if (!showHud) {
      this.canvasHudEl.innerHTML = '';
      return;
    }

    const subgridButtons: Array<{ idx: number; label: string }> =
      variant === 'twin'
        ? [
            { idx: -1, label: '全景' },
            { idx: 0, label: '左上' },
            { idx: 1, label: '右下' },
          ]
        : variant === 'staircase'
          ? [
              { idx: -1, label: '全景' },
              { idx: 0, label: '左上' },
              { idx: 1, label: '中盘' },
              { idx: 2, label: '右下' },
            ]
          : variant === 'flower'
            ? [
                { idx: -1, label: '全景' },
                { idx: 0, label: '中' },
                { idx: 1, label: '上' },
                { idx: 2, label: '下' },
                { idx: 3, label: '左' },
                { idx: 4, label: '右' },
              ]
            : variant === 'sohei'
              ? [
                  { idx: -1, label: '全景' },
                  { idx: 0, label: '上' },
                  { idx: 1, label: '左' },
                  { idx: 2, label: '右' },
                  { idx: 3, label: '下' },
                ]
              : variant === 'samurai'
                ? [
                    { idx: -1, label: '全景' },
                    { idx: 1, label: '左上' },
                    { idx: 2, label: '右上' },
                    { idx: 0, label: '中盘' },
                    { idx: 3, label: '左下' },
                    { idx: 4, label: '右下' },
                  ]
                : [];

    // Deterministic thumb-friendly cycle order for mobile portrait & landscape
    const cycleOrder: Array<{ idx: number; label: string }> =
      variant === 'twin'
        ? [
            { idx: 0, label: '左上' },
            { idx: 1, label: '右下' },
          ]
        : variant === 'staircase'
          ? [
              { idx: 0, label: '左上' },
              { idx: 1, label: '中盘' },
              { idx: 2, label: '右下' },
            ]
          : variant === 'flower'
            ? [
                { idx: 0, label: '中盘' },
                { idx: 1, label: '上盘' },
                { idx: 2, label: '下盘' },
                { idx: 3, label: '左盘' },
                { idx: 4, label: '右盘' },
              ]
            : variant === 'sohei'
              ? [
                  { idx: 0, label: '上盘' },
                  { idx: 1, label: '左盘' },
                  { idx: 2, label: '右盘' },
                  { idx: 3, label: '下盘' },
                ]
              : variant === 'samurai'
                ? [
                    { idx: 1, label: '左上' },
                    { idx: 2, label: '右上' },
                    { idx: 0, label: '中盘' },
                    { idx: 3, label: '左下' },
                    { idx: 4, label: '右下' },
                  ]
                : [];

    const pct = Math.round(this.canvasZoom * 100);
    const isOverview = this.focusedSubgridIndex === -1 && Math.abs(this.canvasZoom - 1) < 0.04;
    const sgDesktopHtml =
      subgridButtons.length > 0
        ? `<div class="chud-subgrids chud-desktop-only">${subgridButtons
            .map(
              (b) =>
                `<button type="button" class="chud-btn chud-sg-btn${
                  (b.idx === -1 ? isOverview : this.focusedSubgridIndex === b.idx) ? ' active' : ''
                }" data-sg="${b.idx}">${b.label}</button>`
            )
            .join('')}</div><span class="chud-sep chud-desktop-only"></span>`
        : '';

    const curCyclePos = cycleOrder.findIndex((item) => item.idx === this.focusedSubgridIndex);
    const subgrids = this.session.puzzle.subgrids;
    const n = this.session.puzzle.size;
    let cycleBtnHtml = '';
    if (subgrids && subgrids.length > 0 && cycleOrder.length > 0) {
      // Draw outer subgrids first so center subgrid (flower/samurai idx 0) renders cleanly on top
      const drawOrder = subgrids.map((_, idx) => idx);
      if (variant === 'flower' || variant === 'samurai') {
        drawOrder.sort((a, b) => (a === 0 ? 1 : b === 0 ? -1 : a - b));
      }
      const tilesHtml = drawOrder
        .map((idx) => {
          const sg = subgrids[idx];
          const isFlowerCenter = variant === 'flower' && idx === 0;
          const left = ((sg.c0 / n) * 100).toFixed(2);
          const top = ((sg.r0 / n) * 100).toFixed(2);
          const sizePct = ((9 / n) * 100).toFixed(2);
          const activeCls = this.focusedSubgridIndex === idx ? ' active' : '';
          const centerCls = isFlowerCenter ? ' is-flower-center' : '';
          return `<span class="chud-mc-tile${activeCls}${centerCls}" style="left:${left}%;top:${top}%;width:${sizePct}%;height:${sizePct}%;"></span>`;
        })
        .join('');
      const curLabel = curCyclePos >= 0 ? cycleOrder[curCyclePos].label : '全景';
      cycleBtnHtml = `<span class="chud-sep chud-mobile-only"></span>
         <button type="button" class="chud-mini-compass chud-mobile-only" id="chud-cycle-subgrid" aria-label="轮换子盘（当前：${curLabel}）">
           ${tilesHtml}
         </button>`;
    }

    const showStrictSubmit = this.canStrictManualSubmit();
    const strictSubmitHtml = showStrictSubmit
      ? `<span class="chud-sep chud-mobile-only"></span>
         <button type="button" class="chud-btn chud-submit-btn chud-mobile-only" id="chud-strict-submit">提交判卷</button>`
      : '';

    const mobileStatus = showStrictSubmit ? null : this.getCompactMobileHudStatus();
    const mobileStatusHtml = mobileStatus
      ? `<span class="chud-sep chud-mobile-only"></span>
         <span class="chud-status-chip chud-mobile-only tone-${mobileStatus.tone}">
           <span class="chud-st-txt">${mobileStatus.text}</span>
           <button type="button" class="chud-st-x" id="chud-status-clear" aria-label="${mobileStatus.clearLabel}">${iconSvg('close')}</button>
         </span>`
      : '';

    this.canvasHudEl.innerHTML = `
      ${sgDesktopHtml}
      <button type="button" class="chud-btn chud-mobile-only${isOverview ? ' active' : ''}" id="chud-overview">全景</button>
      <button type="button" class="chud-btn chud-zoom-btn" id="chud-zoom-out" aria-label="缩小画布">−</button>
      <span class="chud-pct">${pct}%</span>
      <button type="button" class="chud-btn chud-zoom-btn" id="chud-zoom-in" aria-label="放大画布">+</button>
      <button type="button" class="chud-btn chud-hand-mobile chud-mobile-only${this.panHandMode ? ' active' : ''}" id="chud-hand-mobile" aria-label="${this.panHandMode ? '关闭拖动模式' : '单指拖动画布'}">${iconSvg('hand')}</button>
      ${cycleBtnHtml}
      ${strictSubmitHtml}
      ${mobileStatusHtml}
      <button type="button" class="chud-btn chud-desktop-only" id="chud-reset">${iconSvg('center')}<span>居中</span></button>
      <button type="button" class="chud-btn chud-desktop-only${this.panHandMode ? ' active' : ''}" id="chud-hand">${iconSvg('hand')}<span>拖动</span></button>
      <button type="button" class="chud-btn chud-desktop-only${this.floatingTools ? ' active' : ''}" id="chud-float">${
        this.floatingTools ? `${iconSvg('dock')}<span>停靠</span>` : `${iconSvg('float')}<span>悬浮</span>`
      }</button>
    `;
    this.canvasHudEl.querySelectorAll('.chud-sg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number((btn as HTMLElement).dataset.sg);
        this.focusSubgrid(idx);
      });
    });
    this.canvasHudEl.querySelector('#chud-cycle-subgrid')?.addEventListener('click', () => {
      if (cycleOrder.length === 0) return;
      const nextPos = curCyclePos >= 0 ? (curCyclePos + 1) % cycleOrder.length : 0;
      this.focusSubgrid(cycleOrder[nextPos].idx);
    });
    if (showStrictSubmit) {
      this.canvasHudEl.querySelector('#chud-strict-submit')?.addEventListener('click', () => {
        this.checkVictory(true);
      });
    }
    if (mobileStatus) {
      this.canvasHudEl.querySelector('#chud-status-clear')?.addEventListener('click', () => {
        mobileStatus.onClear();
      });
    }
    this.canvasHudEl.querySelector('#chud-overview')?.addEventListener('click', () => this.resetCanvasView());
    this.canvasHudEl.querySelector('#chud-zoom-out')?.addEventListener('click', () => this.adjustCanvasZoom(-0.18));
    this.canvasHudEl.querySelector('#chud-zoom-in')?.addEventListener('click', () => this.adjustCanvasZoom(0.18));
    this.canvasHudEl.querySelector('#chud-reset')?.addEventListener('click', () => this.resetCanvasView());
    this.canvasHudEl.querySelector('#chud-hand')?.addEventListener('click', () => this.togglePanHandMode());
    this.canvasHudEl.querySelector('#chud-hand-mobile')?.addEventListener('click', () => this.togglePanHandMode());
    this.canvasHudEl.querySelector('#chud-float')?.addEventListener('click', () => this.toggleFloatingTools());
  }

  private bindGlobalClickClose(): void {
    window.addEventListener('pointerdown', (e) => {
      const tgt = e.target as HTMLElement | null;
      if (this.variantMenuOpen && !this.dropdownWrapEl.contains(e.target as Node)) {
        this.toggleVariantMenu(false);
      }
      if (this.assistMenuOpen && !this.assistDropdownWrapEl.contains(e.target as Node)) {
        this.toggleAssistMenu(false);
      }
      if (
        this.activeJointKey &&
        tgt &&
        !tgt.closest('.joint-editor-popover') &&
        !tgt.closest('.board-stage') &&
        !tgt.closest('.tile-num-key') &&
        !tgt.closest('.num-key') &&
        !tgt.closest('#wb-top-erase') &&
        !tgt.closest('#lp-erase') &&
        !tgt.closest('.mobile-ur-btn')
      ) {
        this.boardRenderer.commitActiveJointEditor();
      }
      // Clicking outside margin/edge scratch boxes & keypad exits scratch focus cleanly
      if (
        (this.activeMarginNote || this.activeEdgeScratchKey) &&
        tgt &&
        !tgt.closest('.margin-note-cell') &&
        !tgt.closest('.edge-scratch-box') &&
        !tgt.closest('.tile-num-key') &&
        !tgt.closest('.num-key') &&
        !tgt.closest('#wb-top-erase') &&
        !tgt.closest('#lp-erase') &&
        !tgt.closest('.mobile-ur-btn')
      ) {
        this.activeMarginNote = null;
        this.activeEdgeScratchKey = null;
        this.renderBoard();
      }
      // Tapping empty background outside board/controls clears multi-selection cleanly (SudokuPad feel)
      if (
        this.pinnedCells.size > 0 &&
        tgt &&
        !tgt.closest('.board-stage') &&
        !tgt.closest('.board-ruler') &&
        !tgt.closest('.margin-note-cell') &&
        !tgt.closest('.edge-scratch-box') &&
        !tgt.closest('.canvas-hud-bar') &&
        !tgt.closest('.right-panel') &&
        !tgt.closest('.landscape-panel') &&
        !tgt.closest('.landscape-rail') &&
        !tgt.closest('.mobile-dock') &&
        !tgt.closest('.board-status-overlay') &&
        !tgt.closest('.omni-modal-dialog')
      ) {
        this.clearPinnedCells();
      }
    });
    window.addEventListener('pointerup', () => {
      this.dragPaintValue = null;
      this.normalDragStartCell = -1;
      this.normalDragTriggered = false;
    });
  }

  private toggleVariantMenu(force?: boolean): void {
    const next = force !== undefined ? force : !this.variantMenuOpen;
    this.variantMenuOpen = next;
    this.dropdownPanelEl.classList.toggle('open', next);
    this.dropdownTriggerEl.classList.toggle('open', next);
    this.dropdownTriggerEl.setAttribute('aria-expanded', String(next));
    if (next) {
      // Default: ONLY expand the category containing the currently active variant!
      this.openVariantCats = new Set<VariantCategory>([
        VARIANT_MAP[this.session.puzzle.variant].category,
      ]);
      this.renderVariantDropdownPanel();
    }
  }

  private toggleAssistMenu(force?: boolean): void {
    const next = force !== undefined ? force : !this.assistMenuOpen;
    this.assistMenuOpen = next;
    this.assistPanelEl.classList.toggle('open', next);
    this.assistTriggerEl.classList.toggle('active', next);
    this.assistTriggerEl.setAttribute('aria-expanded', String(next));
    if (next) {
      const rerender = () => this.renderAssistMenuPanel(this.assistPanelEl, rerender);
      rerender();
    }
  }

  private openAssistModal(): void {
    const body = document.createElement('div');
    body.className = 'assist-modal-body';
    const rerender = () => this.renderAssistMenuPanel(body, rerender);
    rerender();
    this.modals.openCustom({
      title: '辅助功能',
      subtitle: '独立于常规解谜工具，按需开启提示、自动候选与快照',
      body,
    });
  }

  private renderAssistMenuPanel(container: HTMLElement, rerenderSelf: () => void): void {
    const hasBm = this.session.bookmark !== null;
    const hintPending = this.activeHint !== null;
    const prefs = this.store.preferences;

    container.innerHTML = `
      <div class="assist-pop-title">解谜辅助（默认收起，按需使用）</div>
      <div class="assist-btn-grid">
        <button type="button" class="tool-btn" id="as-auto-cand">
          <span class="tb-icon">${iconSvg('highlight')}</span>
          <span class="tb-label">自动候选</span>
        </button>
        <button type="button" class="tool-btn${hintPending ? ' active' : ''}" id="as-hint">
          <span class="tb-icon">${hintPending ? iconSvg('check') : iconSvg('assist')}</span>
          <span class="tb-label">${hintPending ? '填入提示' : '教学提示'}</span>
        </button>
        <button type="button" class="tool-btn${hasBm ? ' active' : ''}" id="as-bm">
          <span class="tb-icon">${hasBm ? '⚑' : '⚐'}</span>
          <span class="tb-label">${hasBm ? '回到快照' : '立标快照'}</span>
        </button>
      </div>
      ${
        hasBm
          ? `<div class="bookmark-subbar">
              <span>⚑ 已立分支标记点</span>
              <div class="bm-actions">
                <button type="button" class="bm-mini-btn" id="as-bm-reset">重立</button>
                <button type="button" class="bm-mini-btn danger" id="as-bm-clear">清除</button>
              </div>
            </div>`
          : ''
      }
      <div class="assist-sub-label">快捷显示与清理</div>
      <div class="tile-action-bar cols-2">
        <button type="button" class="wb-chip-toggle${prefs.showRulers ? ' active' : ''}" id="as-rulers">坐标标尺</button>
        <button type="button" class="wb-chip-toggle${prefs.largeFont ? ' active' : ''}" id="as-large">大字护眼</button>
        <button type="button" class="wb-chip-toggle${prefs.soundEnabled ? ' active' : ''}" id="as-sound">木石音效</button>
        <button type="button" class="wb-mini-btn" id="as-clear-margins">清四边手记</button>
      </div>
    `;

    container.querySelector('#as-auto-cand')?.addEventListener('click', () => {
      this.fillAutoCandidates();
      this.toggleAssistMenu(false);
    });
    container.querySelector('#as-hint')?.addEventListener('click', () => {
      this.handleHintAction();
      this.toggleAssistMenu(false);
    });
    container.querySelector('#as-bm')?.addEventListener('click', () => {
      if (hasBm) this.handleBookmarkRestore();
      else this.handleBookmarkSet();
      rerenderSelf();
    });
    container.querySelector('#as-bm-reset')?.addEventListener('click', () => {
      this.handleBookmarkSet();
      rerenderSelf();
    });
    container.querySelector('#as-bm-clear')?.addEventListener('click', () => {
      this.handleBookmarkClear();
      rerenderSelf();
    });
    container.querySelector('#as-rulers')?.addEventListener('click', () => {
      this.store.preferences.showRulers = !this.store.preferences.showRulers;
      saveStore(this.store);
      soundEngine.tap();
      this.renderBoard();
      rerenderSelf();
    });
    container.querySelector('#as-large')?.addEventListener('click', () => {
      this.store.preferences.largeFont = !this.store.preferences.largeFont;
      saveStore(this.store);
      this.applyAppearance();
      soundEngine.tap();
      rerenderSelf();
    });
    container.querySelector('#as-sound')?.addEventListener('click', () => {
      this.store.preferences.soundEnabled = !this.store.preferences.soundEnabled;
      soundEngine.setEnabled(this.store.preferences.soundEnabled);
      saveStore(this.store);
      if (this.store.preferences.soundEnabled) soundEngine.tap();
      rerenderSelf();
    });
    container.querySelector('#as-clear-margins')?.addEventListener('click', () => {
      this.clearAllMarginNotes();
      this.toggleAssistMenu(false);
    });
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
    this.store.preferences.toolPreset = preset;
    saveStore(this.store);
    soundEngine.tap();
    this.renderWorkbench();
  }

  private toggleToolPanel(id: ToolPanelId): void {
    this.store.preferences.toolPanels[id] = !this.store.preferences.toolPanels[id];
    this.store.preferences.toolPreset = 'custom';
    saveStore(this.store);
    soundEngine.tap();
    this.renderWorkbench();
  }

  // ==================== SUDOKUPAD-STYLE SELECTION & FOCUS ====================

  private clearPinnedCells(): void {
    if (this.pinnedCells.size === 0 && !this.batchTargetActive) return;
    this.pinnedCells.clear();
    this.batchTargetActive = false;
    soundEngine.erase();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private isStickySelectionActive(): boolean {
    const mode = this.store.preferences.selectionMode ?? 'auto';
    if (mode === 'sticky') return true;
    if (mode === 'sudokupad') return false;
    const isTouchOrMobile =
      window.innerWidth <= 1023 ||
      (window.innerHeight <= 540 && window.innerWidth > window.innerHeight) ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
    return !isTouchOrMobile;
  }

  private toggleBatchTarget(): void {
    if (this.pinnedCells.size === 0) return;
    this.batchTargetActive = !this.batchTargetActive;
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private selectAllCellsWithDigit(digit: number): void {
    const active = this.session.puzzle.activeCells;
    this.pinnedCells.clear();
    for (let i = 0; i < this.session.values.length; i++) {
      if (active && !active[i]) continue;
      if (this.session.values[i] === digit) this.pinnedCells.add(i);
    }
    this.batchTargetActive = this.pinnedCells.size > 1;
    soundEngine.chime();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private selectAllCellsMatchingColor(targetMask: number): void {
    if (targetMask === 0) return;
    const active = this.session.puzzle.activeCells;
    const exactMatches: number[] = [];
    const primaryBit = 1 << (primaryColorFromMask(targetMask) - 1);
    const primaryMatches: number[] = [];
    for (let i = 0; i < this.session.colorMasks.length; i++) {
      if (active && !active[i]) continue;
      const m = this.session.colorMasks[i] ?? 0;
      if (m === targetMask) exactMatches.push(i);
      if ((m & primaryBit) !== 0) primaryMatches.push(i);
    }
    const chosen = exactMatches.length >= 2 ? exactMatches : primaryMatches;
    this.pinnedCells.clear();
    for (const i of chosen) this.pinnedCells.add(i);
    this.batchTargetActive = this.pinnedCells.size > 1;
    soundEngine.chime();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private selectAllCellsMatchingCandidates(centerMask: number, cornerMask: number): void {
    if (centerMask === 0 && cornerMask === 0) return;
    const active = this.session.puzzle.activeCells;
    this.pinnedCells.clear();
    for (let i = 0; i < this.session.values.length; i++) {
      if (active && !active[i]) continue;
      if (this.session.values[i] !== 0) continue;
      if (this.session.centerNotes[i] === centerMask && this.session.cornerNotes[i] === cornerMask) {
        this.pinnedCells.add(i);
      }
    }
    this.batchTargetActive = this.pinnedCells.size > 1;
    soundEngine.chime();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private selectAllActiveCells(): void {
    if (this.paused) return;
    const active = this.session.puzzle.activeCells;
    this.pinnedCells.clear();
    for (let i = 0; i < this.session.values.length; i++) {
      if (active && !active[i]) continue;
      this.pinnedCells.add(i);
    }
    if (this.focusedCell < 0) this.focusedCell = this.findFirstEditableCell();
    this.batchTargetActive = this.pinnedCells.size > 1;
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private invertCellSelection(): void {
    if (this.paused) return;
    const active = this.session.puzzle.activeCells;
    const current = new Set<number>(this.getInputTargets());
    this.pinnedCells.clear();
    let firstSelected = -1;
    for (let i = 0; i < this.session.values.length; i++) {
      if (active && !active[i]) continue;
      if (!current.has(i)) {
        this.pinnedCells.add(i);
        if (firstSelected < 0) firstSelected = i;
      }
    }
    if (firstSelected >= 0) this.focusedCell = firstSelected;
    this.batchTargetActive = this.pinnedCells.size > 1;
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private cycleEntryMode(dir: 1 | -1): void {
    const order: EntryMode[] = ['value', 'center', 'color'];
    const current: EntryMode = this.entryMode === 'corner' ? 'center' : this.entryMode;
    const idx = order.indexOf(current);
    const next = order[(idx + dir + order.length) % order.length];
    this.setEntryMode(next);
  }

  private recordMoveLog(cellIdx: number, val: number): void {
    if (!Array.isArray(this.session.moveLog)) this.session.moveLog = [];
    this.session.moveLog.push({
      t: this.session.elapsedSeconds,
      c: cellIdx,
      v: val,
    });
    if (this.session.moveLog.length > 2500) {
      this.session.moveLog.splice(0, this.session.moveLog.length - 2500);
    }
  }

  private pinWholeRow(r: number): void {
    if (this.paused) return;
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = null;
    this.activeJointKey = null;
    this.activeDrawTool = null;
    const n = this.session.puzzle.size;
    for (let c = 0; c < n; c++) this.pinnedCells.add(r * n + c);
    this.focusedCell = r * n;
    this.batchTargetActive = true;
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderStatusOverlay();
  }

  private pinWholeCol(c: number): void {
    if (this.paused) return;
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = null;
    this.activeJointKey = null;
    this.activeDrawTool = null;
    const n = this.session.puzzle.size;
    for (let r = 0; r < n; r++) this.pinnedCells.add(r * n + c);
    this.focusedCell = c;
    this.batchTargetActive = true;
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderStatusOverlay();
  }

  private setDrawTool(tool: DrawToolId | null): void {
    if (this.activeJointKey) {
      this.boardRenderer.commitActiveJointEditor();
    }
    this.activeDrawTool = this.activeDrawTool === tool ? null : tool;
    this.activeJointKey = null;
    if (this.activeDrawTool === 'joint-note') {
      this.candPadKind = 'joint';
      this.landscapeInputMode = 'joint';
    } else if (this.candPadKind === 'joint') {
      this.candPadKind = 'center';
      if (this.landscapeInputMode === 'joint') {
        this.landscapeInputMode = this.entryMode === 'color' ? 'color' : this.entryMode === 'center' ? 'center' : 'value';
      }
    }
    if (this.activeDrawTool) {
      this.activeMarginNote = null;
      this.activeEdgeScratchKey = null;
    }
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  // ==================== CHAINS, ARROWS, EDGE WALLS, JOINT NOTES & QUICK MARKS ====================

  private handleJointNoteSelect(key: string): void {
    if (this.paused || this.activeDrawTool !== 'joint-note') return;
    this.activeJointKey = key;
    soundEngine.tap();
    this.renderBoard();
  }

  private handleJointNoteCommit(key: string, rawText: string): void {
    const cleaned = rawText.trim().slice(0, 6);
    const prev = this.session.jointNotes[key];
    this.activeJointKey = null;

    if (cleaned.length === 0) {
      if (prev) {
        this.pushUndo();
        delete this.session.jointNotes[key];
        soundEngine.erase();
        this.persist();
      }
    } else if (!prev || prev.text !== cleaned || prev.color !== this.activeDrawColor) {
      this.pushUndo();
      this.session.jointNotes[key] = { text: cleaned, color: this.activeDrawColor };
      soundEngine.note();
      this.persist();
    }

    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    if (this.restoreValueAfterJointCommit) {
      this.restoreValueAfterJointCommit = false;
      this.setEntryMode('value');
    }
  }

  private handleJointNoteCancel(): void {
    if (!this.activeJointKey) return;
    this.activeJointKey = null;
    soundEngine.tap();
    this.renderBoard();
    if (this.restoreValueAfterJointCommit) {
      this.restoreValueAfterJointCommit = false;
      this.setEntryMode('value');
    }
  }

  private toggleChainLink(from: number, to: number): void {
    if (
      this.paused ||
      !this.activeDrawTool ||
      this.activeDrawTool === 'edge-wall' ||
      this.activeDrawTool === 'joint-note'
    ) {
      return;
    }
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

  private clearAllJointNotes(): void {
    if (Object.keys(this.session.jointNotes).length === 0) return;
    this.activeJointKey = null;
    this.pushUndo();
    this.session.jointNotes = {};
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.modals.toast('已清空全部边角微标', 'info', 1600);
  }

  private stampQuickMark(symbol: QuickMarkSymbol): void {
    if (this.paused) return;
    const targets = this.getInputTargets();
    if (targets.length === 0) return;
    this.pushUndo();
    const allSame = targets.every((idx) => {
      const m = this.session.cellMarks[idx];
      return m && m.symbol === symbol && m.color === this.activeMarkColor;
    });
    for (const idx of targets) {
      if (allSame) delete this.session.cellMarks[idx];
      else this.session.cellMarks[idx] = { symbol, color: this.activeMarkColor };
    }
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
  }

  private clearSelectedQuickMarks(): void {
    const targets = this.getInputTargets();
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

  // ==================== 4-SIDE EDITABLE MARGIN NOTE BOXES ====================

  private getMarginArray(side: MarginSide): string[] {
    if (side === 'top') return this.session.topNotes;
    if (side === 'bottom') return this.session.bottomNotes;
    if (side === 'left') return this.session.leftNotes;
    return this.session.rightNotes;
  }

  private focusMarginNote(side: MarginSide, index: number): void {
    if (this.paused) return;
    if (this.variantMenuOpen) this.toggleVariantMenu(false);
    if (this.assistMenuOpen) this.toggleAssistMenu(false);
    this.activeDrawTool = null;
    this.activeEdgeScratchKey = null;
    this.activeMarginNote = { side, index };
    soundEngine.tap();
    // Only re-render board focus — NEVER shift layout or pop extra banners!
    this.renderBoard();
  }

  private exitMarginNote(): void {
    if (!this.activeMarginNote) return;
    this.activeMarginNote = null;
    soundEngine.tap();
    this.renderBoard();
  }

  // ==================== COMPOSITE PERIMETER & CONCAVE-SLOT EDGE SCRATCH ====================

  private focusEdgeScratch(key: string): void {
    if (this.paused) return;
    if (this.variantMenuOpen) this.toggleVariantMenu(false);
    if (this.assistMenuOpen) this.toggleAssistMenu(false);
    this.activeDrawTool = null;
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = key;
    soundEngine.tap();
    this.renderBoard();
  }

  private exitEdgeScratch(): void {
    if (!this.activeEdgeScratchKey) return;
    this.activeEdgeScratchKey = null;
    soundEngine.tap();
    this.renderBoard();
  }

  private appendToActiveEdgeScratch(ch: string): void {
    if (!this.activeEdgeScratchKey) return;
    const key = this.activeEdgeScratchKey;
    const cur = this.session.edgeScratchNotes[key] ?? '';
    if (cur.length >= MAX_MARGIN_NOTE_LEN) return;
    this.session.edgeScratchNotes[key] = cur + ch;
    soundEngine.note();
    this.persist();
    this.renderBoard();
  }

  private backspaceActiveEdgeScratch(clearWhole: boolean = false): void {
    if (!this.activeEdgeScratchKey) return;
    const key = this.activeEdgeScratchKey;
    const cur = this.session.edgeScratchNotes[key] ?? '';
    if (cur.length === 0) return;
    const next = clearWhole ? '' : cur.slice(0, -1);
    if (next) this.session.edgeScratchNotes[key] = next;
    else delete this.session.edgeScratchNotes[key];
    soundEngine.erase();
    this.persist();
    this.renderBoard();
  }

  private clearSingleEdgeScratch(key: string): void {
    if (!this.session.edgeScratchNotes[key]) return;
    delete this.session.edgeScratchNotes[key];
    soundEngine.erase();
    this.persist();
    this.renderBoard();
  }

  private appendToActiveMarginNote(ch: string): void {
    if (!this.activeMarginNote) return;
    const { side, index } = this.activeMarginNote;
    const arr = this.getMarginArray(side);
    const cur = arr[index] ?? '';
    if (cur.length >= MAX_MARGIN_NOTE_LEN) return;
    arr[index] = cur + ch;
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderStatusOverlay();
  }

  private backspaceActiveMarginNote(clearWhole: boolean = false): void {
    if (!this.activeMarginNote) return;
    const { side, index } = this.activeMarginNote;
    const arr = this.getMarginArray(side);
    const cur = arr[index] ?? '';
    if (cur.length === 0) return;
    arr[index] = clearWhole ? '' : cur.slice(0, -1);
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderStatusOverlay();
  }

  private clearSingleMarginNote(side: MarginSide, index: number): void {
    const arr = this.getMarginArray(side);
    if (!arr[index]) return;
    arr[index] = '';
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderStatusOverlay();
  }

  private clearAllMarginNotes(): void {
    const hasEdge = Object.keys(this.session.edgeScratchNotes).length > 0;
    const hasAny =
      hasEdge ||
      this.session.topNotes.some((s) => s.length > 0) ||
      this.session.bottomNotes.some((s) => s.length > 0) ||
      this.session.leftNotes.some((s) => s.length > 0) ||
      this.session.rightNotes.some((s) => s.length > 0);
    if (!hasAny) return;
    this.session.topNotes.fill('');
    this.session.bottomNotes.fill('');
    this.session.leftNotes.fill('');
    this.session.rightNotes.fill('');
    this.session.edgeScratchNotes = {};
    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderStatusOverlay();
    this.modals.toast('已清空全部边缘手记数字', 'info', 1600);
  }

  // ==================== GAME LIFECYCLE ====================

  private loadOrStartVariant(
    variant: VariantId,
    difficulty: Difficulty,
    forceNew: boolean
  ): void {
    this.isDailyMode = false;
    this.activeHint = null;
    this.hintAlreadyCounted = false;
    this.paused = false;
    this.pinnedCells.clear();
    this.batchTargetActive = false;
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = null;
    this.activeJointKey = null;
    this.activeDrawTool = null;
    this.highlightedDigits.clear();
    this.calcMinuend = '';
    this.calcComboCount = '';
    this.calcComboSum = '';
    this.calcComboStruck.clear();

    const existing = this.store.sessions[variant];
    if (!forceNew && existing && !existing.completed) {
      this.session = normalizeSessionNotes(existing);
      this.syncSessionPeakErrorCheck();
      this.store.preferences.lastVariant = variant;
      this.store.preferences.lastDifficulty = existing.puzzle.difficulty;
    } else {
      const puzzle = generatePuzzle(variant, difficulty);
      this.session = createFreshSession(puzzle, this.store.preferences.errorCheckMode);
      this.store.sessions[variant] = this.session;
      this.store.preferences.lastVariant = variant;
      this.store.preferences.lastDifficulty = difficulty;
    }

    this.store.preferences.lastVariant = variant;
    this.store.preferences.lastDifficulty = forceNew || !existing || existing.completed ? difficulty : existing.puzzle.difficulty;

    const isGiant = Boolean(VARIANT_MAP[variant]?.isGiant);
    this.floatingTools = isGiant;
    this.floatingMinimized = false;
    this.floatUserDragged = false;
    this.canvasZoom = 1;
    this.canvasPanX = 0;
    this.canvasPanY = 0;
    this.focusedSubgridIndex = -1;
    this.panHandMode = false;

    this.focusedCell = this.findFirstEditableCell();
    this.syncFloatingLayout();
    this.renderAll();
    this.syncFloatingLayout();
    this.canvasPanX = this.getDefaultFloatingPanX();
    this.applyCanvasTransform();
    this.persist();
  }

  private startOrResumeDaily(): void {
    const spec = getDailyChallengeSpec(getTodayDateString());
    this.isDailyMode = true;
    this.activeHint = null;
    this.hintAlreadyCounted = false;
    this.paused = false;
    this.pinnedCells.clear();
    this.batchTargetActive = false;
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = null;
    this.activeJointKey = null;
    this.activeDrawTool = null;
    this.highlightedDigits.clear();
    this.calcMinuend = '';
    this.calcComboCount = '';
    this.calcComboSum = '';
    this.calcComboStruck.clear();

    if (
      this.store.dailySession &&
      this.store.dailySession.puzzle.dailyDate === spec.date &&
      this.store.dailySession.puzzle.variant === spec.variant &&
      this.store.dailySession.puzzle.difficulty === spec.difficulty
    ) {
      this.session = normalizeSessionNotes(this.store.dailySession);
      this.syncSessionPeakErrorCheck();
    } else {
      const puzzle = generatePuzzle(spec.variant, spec.difficulty, {
        seed: spec.seed,
        dailyDate: spec.date,
      });
      this.session = createFreshSession(puzzle, this.store.preferences.errorCheckMode);
      this.store.dailySession = this.session;
    }

    // Sync active daily difficulty across preferences & level-picker state so every badge & pill matches 100%!
    this.store.preferences.lastDifficulty = this.session.puzzle.difficulty;
    this.homeSelectedDiff = this.session.puzzle.difficulty;
    this.homeDiffTouched = false;

    this.floatingTools = Boolean(VARIANT_MAP[spec.variant]?.isGiant);
    this.floatingMinimized = false;
    this.floatUserDragged = false;
    this.canvasZoom = 1;
    this.canvasPanX = 0;
    this.canvasPanY = 0;
    this.focusedSubgridIndex = -1;
    this.panHandMode = false;

    this.focusedCell = this.findFirstEditableCell();
    this.syncFloatingLayout();
    this.renderAll();
    this.syncFloatingLayout();
    this.canvasPanX = this.getDefaultFloatingPanX();
    this.applyCanvasTransform();
    this.persist();
    this.modals.toast(
      `已进入每日精选 ${spec.date} · ${VARIANT_MAP[spec.variant].name}（${safeDiffName(spec.difficulty)}）`,
      'info'
    );
  }

  private findFirstEditableCell(): number {
    const active = this.session.puzzle.activeCells;
    for (let i = 0; i < this.session.values.length; i++) {
      if (active && !active[i]) continue;
      if (this.session.values[i] === 0) return i;
    }
    if (active) {
      const firstAct = active.findIndex(Boolean);
      return firstAct >= 0 ? firstAct : 0;
    }
    return 0;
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
        message: '将清空本盘已填数字、草稿、涂色、画链/格边墙、符号标记及四边手记数字，保留原题目从头再来。确定吗？',
        confirmText: '确认重开',
        cancelText: '取消',
        danger: true,
      });
      if (!ok) return;
    }
    this.session = createFreshSession(this.session.puzzle, this.store.preferences.errorCheckMode);
    this.activeHint = null;
    this.hintAlreadyCounted = false;
    this.paused = false;
    this.pinnedCells.clear();
    this.batchTargetActive = false;
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = null;
    this.activeJointKey = null;
    this.activeDrawTool = null;
    this.highlightedDigits.clear();
    this.calcMinuend = '';
    this.calcComboCount = '';
    this.calcComboSum = '';
    this.calcComboStruck.clear();
    this.focusedCell = this.findFirstEditableCell();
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
    if (this.paused && this.activeJointKey) {
      this.boardRenderer.commitActiveJointEditor();
      this.activeJointKey = null;
    }
    soundEngine.tap();
    this.renderBoard();
    this.updatePauseButtons();
  }

  private updatePauseButtons(): void {
    const icon = iconSvg(this.paused ? 'play' : 'pause');
    this.pauseBtnDesktopEl.innerHTML = icon;
    this.pauseBtnMobileEl.innerHTML = icon;
    const lPause = this.landscapePanelEl?.querySelector('#lp-pause');
    if (lPause) lPause.innerHTML = icon;
  }

  private startTimer(): void {
    if (this.timerHandle !== null) window.clearInterval(this.timerHandle);
    this.timerHandle = window.setInterval(() => {
      if (this.inHomeScreen || this.paused || this.session.completed || document.hidden) return;
      this.session.elapsedSeconds++;
      const text = formatDuration(this.session.elapsedSeconds);
      this.statusTimerEl.textContent = text;
      this.mobileTimerEl.textContent = text;
      const lTimer = this.landscapePanelEl?.querySelector('.lph-timer');
      if (lTimer) lTimer.textContent = text;
      if (this.session.elapsedSeconds % 5 === 0) {
        this.persist();
      }
    }, 1000);
  }

  private setEntryMode(mode: EntryMode): void {
    const normalized: EntryMode = mode === 'corner' ? 'center' : mode;
    this.entryMode = normalized;
    this.landscapeInputMode = normalized === 'color' ? 'color' : normalized === 'center' ? 'center' : 'value';
    this.mobileHighlightMode = false;
    this.activeMobileExtraTool = null;
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = null;
    if (this.activeDrawTool === 'joint-note') {
      if (this.activeJointKey) this.boardRenderer.commitActiveJointEditor();
      this.activeDrawTool = null;
      this.activeJointKey = null;
      if (this.candPadKind === 'joint') this.candPadKind = 'center';
    } else if (normalized !== 'color') {
      this.activeDrawTool = null;
    }
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private pushUndo(): void {
    this.session.undoStack.push(captureSnapshot(this.session));
    if (this.session.undoStack.length > 200) this.session.undoStack.shift();
    this.session.redoStack = [];
  }

  // ==================== POINTER: SUDOKUPAD MODEL (SINGLE TAP = SINGLE CELL, DRAG = MULTI-SELECT) ====================

  private handleCellPointerDown(cellIdx: number, ev: PointerEvent): void {
    if (this.paused) return;
    if (this.variantMenuOpen) this.toggleVariantMenu(false);
    if (this.assistMenuOpen) this.toggleAssistMenu(false);
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = null;
    this.normalDragStartCell = -1;
    this.normalDragTriggered = false;

    const now = performance.now();
    const isDoubleTap = cellIdx === this.lastTapCell && now - this.lastTapTime < 340;

    if (this.entryMode === 'color') {
      if (this.tabBrushEraseMode) {
        const prevMask = this.session.colorMasks[cellIdx] ?? 0;
        this.pinnedCells.clear();
        this.batchTargetActive = false;
        this.focusedCell = cellIdx;
        this.dragPaintBit = -1;
        this.dragPaintAdd = false;
        this.dragPaintValue = 0;
        if (prevMask !== 0) {
          this.pushUndo();
          this.session.colorMasks[cellIdx] = 0;
          this.session.colors[cellIdx] = 0;
          soundEngine.erase();
          this.persist();
        }
        this.renderBoard();
        this.renderWorkbench();
        this.renderMobileDock();
        this.renderStatusOverlay();
        return;
      }
      if (isDoubleTap && this.lastTapPreColorMask !== 0) {
        // Restore first tap's toggle so double-tap cleanly selects all matching colored cells without erasing!
        if (this.session.undoStack.length > 0) {
          const prevSnap = this.session.undoStack.pop()!;
          applySnapshot(this.session, prevSnap);
          this.persist();
        }
        this.focusedCell = cellIdx;
        this.lastTapCell = -1;
        this.dragPaintValue = null;
        this.selectAllCellsMatchingColor(this.lastTapPreColorMask);
        return;
      }

      const prevMask = this.session.colorMasks[cellIdx] ?? 0;
      this.lastTapCell = cellIdx;
      this.lastTapTime = now;
      this.lastTapPreColorMask = prevMask;

      this.pinnedCells.clear();
      this.batchTargetActive = false;
      this.focusedCell = cellIdx;

      const bit = 1 << (this.activeCellColor - 1);
      this.dragPaintBit = bit;
      this.pushUndo();
      if (this.multiColorMode) {
        this.dragPaintAdd = (prevMask & bit) === 0;
        const nextMask = this.dragPaintAdd ? prevMask | bit : prevMask & ~bit;
        this.session.colorMasks[cellIdx] = nextMask;
        this.session.colors[cellIdx] = primaryColorFromMask(nextMask);
        this.dragPaintValue = nextMask;
      } else {
        const nextMask = prevMask === bit ? 0 : bit;
        this.dragPaintAdd = nextMask !== 0;
        this.session.colorMasks[cellIdx] = nextMask;
        this.session.colors[cellIdx] = nextMask ? this.activeCellColor : 0;
        this.dragPaintValue = nextMask;
      }
      soundEngine.note();
      this.persist();
      this.renderBoard();
      this.renderWorkbench();
      this.renderMobileDock();
      this.renderStatusOverlay();
      return;
    }

    const additiveMod = ev.shiftKey || ev.ctrlKey || ev.metaKey;

    if (additiveMod) {
      // Silent power-user additive toggle (exact SudokuPad Shift/Ctrl behavior)
      if (this.pinnedCells.size === 0 && this.focusedCell >= 0 && this.focusedCell !== cellIdx) {
        this.pinnedCells.add(this.focusedCell);
      }
      if (this.pinnedCells.has(cellIdx)) {
        this.pinnedCells.delete(cellIdx);
        this.dragSelectAction = 'remove';
      } else {
        this.pinnedCells.add(cellIdx);
        this.dragSelectAction = 'add';
      }
      this.focusedCell = cellIdx;
      this.batchTargetActive = this.pinnedCells.size > 1;
      this.normalDragStartCell = cellIdx;
      this.normalDragTriggered = true;
      soundEngine.tap();
      this.renderBoard();
      this.renderWorkbench();
      this.renderMobileDock();
      this.renderStatusOverlay();
      return;
    }

    // Tool-sensitive Double-Click / Double-Tap Smart Select:
    // 1) Filled digit -> all cells with same digit
    // 2) Colored empty cell -> all cells matching that color
    // 3) Empty cell with candidates -> all empty cells with identical candidate set
    this.lastTapCell = cellIdx;
    this.lastTapTime = now;
    if (isDoubleTap) {
      this.focusedCell = cellIdx;
      this.lastTapCell = -1;
      const cellVal = this.session.values[cellIdx];
      const cellColorMask = this.session.colorMasks[cellIdx] ?? 0;
      const cNote = this.session.centerNotes[cellIdx];
      const sNote = this.session.cornerNotes[cellIdx];
      if (cellVal > 0) {
        this.selectAllCellsWithDigit(cellVal);
        return;
      }
      if (cellColorMask !== 0) {
        this.selectAllCellsMatchingColor(cellColorMask);
        return;
      }
      if (cNote !== 0 || sNote !== 0) {
        this.selectAllCellsMatchingCandidates(cNote, sNote);
        return;
      }
    }

    const isSticky = this.isStickySelectionActive();

    if (isSticky) {
      // Sticky additive mode: normal single click keeps existing blue boxes intact!
      // Dragging from outside adds new boxes; re-dragging from inside an existing box erases it.
      this.focusedCell = cellIdx;
      this.batchTargetActive = false;
      this.normalDragStartCell = cellIdx;
      this.normalDragTriggered = false;
      this.dragSelectAction = this.pinnedCells.has(cellIdx) ? 'remove' : 'add';
    } else {
      // SudokuPad mode: normal single click/tap IMMEDIATELY replaces any previous multi-selection with ONLY this cell!
      this.pinnedCells.clear();
      this.batchTargetActive = false;
      this.focusedCell = cellIdx;
      this.normalDragStartCell = cellIdx;
      this.normalDragTriggered = false;
      this.dragSelectAction = 'add';
    }

    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private handleCellPointerEnter(cellIdx: number): void {
    if (this.paused) return;

    // 1. Color brush drag painting (supports erase brush, multi-color stacking & single-color on ALL cells!)
    if (this.entryMode === 'color' && this.dragPaintValue !== null && this.dragPaintBit !== 0) {
      const curMask = this.session.colorMasks[cellIdx] ?? 0;
      const nextMask =
        this.dragPaintBit === -1
          ? 0
          : this.multiColorMode
            ? this.dragPaintAdd
              ? curMask | this.dragPaintBit
              : curMask & ~this.dragPaintBit
            : this.dragPaintAdd
              ? this.dragPaintBit
              : 0;
      if (curMask !== nextMask) {
        this.session.colorMasks[cellIdx] = nextMask;
        this.session.colors[cellIdx] = primaryColorFromMask(nextMask);
        this.focusedCell = cellIdx;
        this.persist();
        this.renderBoard();
      }
      return;
    }

    // 2. Direct mouse/touch drag across >= 2 cells smoothly builds multi-selection!
    if (this.normalDragStartCell >= 0) {
      const isSticky = this.isStickySelectionActive();
      if (!this.normalDragTriggered) {
        if (cellIdx === this.normalDragStartCell) return;
        this.normalDragTriggered = true;
        if (isSticky) {
          if (this.dragSelectAction === 'add') {
            this.pinnedCells.add(this.normalDragStartCell);
            this.pinnedCells.add(cellIdx);
            this.focusedCell = cellIdx;
            this.batchTargetActive = true;
          } else {
            this.pinnedCells.delete(this.normalDragStartCell);
            this.pinnedCells.delete(cellIdx);
            if (this.pinnedCells.size === 0) this.batchTargetActive = false;
          }
        } else {
          this.pinnedCells.clear();
          this.pinnedCells.add(this.normalDragStartCell);
          this.pinnedCells.add(cellIdx);
          this.focusedCell = cellIdx;
          this.batchTargetActive = true;
        }
        soundEngine.tap();
        this.renderBoard();
        this.renderWorkbench();
        this.renderMobileDock();
        this.renderStatusOverlay();
      } else if (this.dragSelectAction === 'add') {
        if (!this.pinnedCells.has(cellIdx)) {
          this.pinnedCells.add(cellIdx);
          this.focusedCell = cellIdx;
          this.batchTargetActive = isSticky ? true : this.pinnedCells.size > 1;
          this.renderBoard();
          this.renderWorkbench();
          this.renderMobileDock();
          this.renderStatusOverlay();
        }
      } else if (this.pinnedCells.has(cellIdx)) {
        this.pinnedCells.delete(cellIdx);
        this.batchTargetActive = isSticky ? this.pinnedCells.size > 0 : this.pinnedCells.size > 1;
        this.renderBoard();
        this.renderWorkbench();
        this.renderMobileDock();
        this.renderStatusOverlay();
      }
    }
  }

  // ==================== INPUT & BATCH LOGIC ====================

  /** Returns the active input targets: pinned batch if batchTargetActive, otherwise focused single cell */
  private getInputTargets(): number[] {
    if (this.batchTargetActive && this.pinnedCells.size > 0) {
      return Array.from(this.pinnedCells);
    }
    return this.focusedCell >= 0 ? [this.focusedCell] : [];
  }

  private handleDigitAction(digit: number, forcedMode?: EntryMode): void {
    if (this.paused) return;

    if (this.activeJointKey) {
      this.boardRenderer.appendToJointEditor(formatSymbol(digit));
      soundEngine.note();
      return;
    }

    if (this.activeMarginNote) {
      this.appendToActiveMarginNote(formatSymbol(digit));
      return;
    }

    if (this.activeEdgeScratchKey) {
      this.appendToActiveEdgeScratch(formatSymbol(digit));
      return;
    }

    if (this.session.completed) return;
    const maxD = getPuzzleMaxDigit(this.session.puzzle);
    if (digit < 1 || digit > maxD) return;

    const mode = forcedMode ?? this.entryMode;
    const targets = this.getInputTargets();

    if (mode === 'color') {
      if (digit >= 1 && digit <= 9) {
        this.activeCellColor = digit;
        if (targets.length > 0) this.applyBatchColor(targets, digit);
        this.renderWorkbench();
      }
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

  private applyBatchColor(cells: number[], colorId: number): void {
    this.pushUndo();
    applyMultiColorToCells(this.session, cells, colorId, this.multiColorMode);
    soundEngine.note();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
  }

  private clearCellColors(scope: 'selected' | 'all'): void {
    if (scope === 'all') {
      if (!this.session.colorMasks.some((m) => m !== 0) && !this.session.colors.some((c) => c !== 0)) return;
      this.pushUndo();
      this.session.colorMasks.fill(0);
      this.session.colors.fill(0);
      soundEngine.erase();
      this.persist();
      this.renderBoard();
      this.renderWorkbench();
      this.modals.toast('已清空全盘单元格涂色', 'info', 1500);
      return;
    }
    const targets = this.getInputTargets();
    if (!targets.some((i) => (this.session.colorMasks[i] ?? 0) !== 0 || this.session.colors[i] !== 0)) return;
    this.pushUndo();
    for (const i of targets) {
      this.session.colorMasks[i] = 0;
      this.session.colors[i] = 0;
    }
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
    this.renderStatusOverlay();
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
      this.renderStatusOverlay();
      return;
    }

    const prev = this.session.values[cellIdx];
    const prevFogRev = puzzle.variant === 'fog' ? computeFogRevealed(puzzle, this.session.values) : null;
    this.pushUndo();

    let placedFresh = false;
    if (prev === digit) {
      this.session.values[cellIdx] = 0;
      this.recordMoveLog(cellIdx, 0);
      soundEngine.erase();
    } else {
      placedFresh = true;
      this.session.values[cellIdx] = digit;
      this.session.centerNotes[cellIdx] = 0;
      this.session.cornerNotes[cellIdx] = 0;
      this.recordMoveLog(cellIdx, digit);

      // NEVER auto-delete peer candidates; BoardRenderer highlights conflicting peer candidates in RED instead!
      const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
      const errMode = this.store.preferences.errorCheckMode;
      let isErr = false;
      if (errMode === 'solution') isErr = digit !== puzzle.solution[cellIdx];
      else if (errMode === 'conflict') isErr = findRuleConflicts(ctx, this.session.values).has(cellIdx);

      let fogLifted = false;
      if (prevFogRev && digit === puzzle.solution[cellIdx]) {
        const nextFogRev = computeFogRevealed(puzzle, this.session.values);
        for (let k = 0; k < nextFogRev.length; k++) {
          if (nextFogRev[k] === 1 && prevFogRev[k] === 0) {
            fogLifted = true;
            break;
          }
        }
      }

      if (isErr) {
        this.session.mistakes++;
        soundEngine.conflict();
      } else if (errMode === 'strict') {
        // Strict mode: ZERO real-time green unit ripple or completion chime
        soundEngine.place();
      } else {
        const completedCells = this.detectNewlyCompletedUnitCells(cellIdx);
        if (completedCells.length > 0) {
          soundEngine.unitComplete();
          this.boardRenderer.triggerUnitCompletionRipple(completedCells);
        } else if (fogLifted) {
          soundEngine.chime();
        } else {
          soundEngine.place();
        }
      }
    }

    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
    if (placedFresh) this.checkVictory();
  }

  private detectNewlyCompletedUnitCells(cellIdx: number): number[] {
    const { puzzle, values } = this.session;
    const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
    const conflicts = findRuleConflicts(ctx, values);

    const isUnitComplete = (unit: number[]): boolean => {
      let seen = 0;
      for (const idx of unit) {
        const v = values[idx];
        if (v < 1 || v > ctx.maxDigit || conflicts.has(idx)) return false;
        const bit = 1 << v;
        if (seen & bit) return false;
        seen |= bit;
      }
      return seen === ctx.fullMask;
    };

    const flash: number[] = [];
    for (const unit of ctx.units) {
      if (unit.includes(cellIdx) && isUnitComplete(unit)) {
        flash.push(...unit);
      }
    }
    return flash;
  }

  private eraseSelected(): void {
    if (this.paused) return;
    if (this.activeJointKey) {
      this.boardRenderer.backspaceJointEditor();
      soundEngine.erase();
      return;
    }
    if (this.activeMarginNote) {
      this.backspaceActiveMarginNote(false);
      return;
    }
    if (this.activeEdgeScratchKey) {
      this.backspaceActiveEdgeScratch(false);
      return;
    }
    if (this.session.completed) return;
    const targets = this.getInputTargets();
    if (targets.length === 0) return;

    const snapBefore = captureSnapshot(this.session);
    const res = applyLayeredErase(this.session, targets, this.entryMode);
    if (!res.changed) return;

    this.activeHint = null;
    this.session.undoStack.push(snapBefore);
    if (this.session.undoStack.length > 200) this.session.undoStack.shift();
    this.session.redoStack = [];
    for (const idx of res.clearedValues) {
      this.recordMoveLog(idx, 0);
    }

    soundEngine.erase();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private undo(): void {
    if (this.paused || this.session.undoStack.length === 0) return;
    this.activeHint = null;
    const prevVals = this.session.values.slice();
    this.session.redoStack.push(captureSnapshot(this.session));
    const prev = this.session.undoStack.pop()!;
    applySnapshot(this.session, prev);
    for (let i = 0; i < prevVals.length; i++) {
      if (this.session.values[i] !== prevVals[i]) {
        this.recordMoveLog(i, this.session.values[i]);
      }
    }
    soundEngine.tap();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private redo(): void {
    if (this.paused || this.session.redoStack.length === 0) return;
    this.activeHint = null;
    const prevVals = this.session.values.slice();
    this.session.undoStack.push(captureSnapshot(this.session));
    const next = this.session.redoStack.pop()!;
    applySnapshot(this.session, next);
    for (let i = 0; i < prevVals.length; i++) {
      if (this.session.values[i] !== prevVals[i]) {
        this.recordMoveLog(i, this.session.values[i]);
      }
    }
    soundEngine.tap();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private fillAutoCandidates(): void {
    if (this.paused || this.session.completed) return;
    const { puzzle } = this.session;
    const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
    this.pushUndo();
    let filledCount = 0;
    for (const i of ctx.activeIndices) {
      if (this.session.values[i] === 0) {
        this.session.centerNotes[i] = getLegalMask(ctx, this.session.values, i);
        filledCount++;
      }
    }
    this.session.autoCandidatesUsed = true;
    this.session.usedAutoCandidates = true;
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
    this.hintAlreadyCounted = false;
    this.pushUndo();
    applySnapshot(this.session, this.session.bookmark.snapshot);
    this.session.usedBookmarkRestore = true;
    soundEngine.chime();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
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
    this.activeEdgeScratchKey = null;
    this.activeJointKey = null;
    this.activeDrawTool = null;

    if (this.activeHint) {
      const { cell, digit } = this.activeHint;
      this.batchTargetActive = false;
      this.focusedCell = cell;
      this.entryMode = 'value';
      this.pushUndo();
      this.session.values[cell] = digit;
      this.session.centerNotes[cell] = 0;
      this.session.cornerNotes[cell] = 0;
      if (!this.hintAlreadyCounted) {
        this.session.hintsUsed++;
      }
      this.activeHint = null;
      this.hintAlreadyCounted = false;
      const completedCells =
        this.store.preferences.errorCheckMode === 'strict'
          ? []
          : this.detectNewlyCompletedUnitCells(cell);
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
      this.renderStatusOverlay();
      this.checkVictory();
      return;
    }

    const hint = findTeachingHint(this.session.puzzle, this.session.values);
    if (!hint) {
      this.modals.toast('盘面已全部填满', 'info', 1600);
      return;
    }
    this.activeHint = hint;
    this.session.hintsUsed++;
    this.hintAlreadyCounted = true;
    this.batchTargetActive = false;
    this.focusedCell = hint.cell;
    soundEngine.chime();
    this.persist();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private isBoardCompletelyFilled(): boolean {
    if (!this.session) return false;
    const active = this.session.puzzle.activeCells;
    for (let i = 0; i < this.session.values.length; i++) {
      if (active && !active[i]) continue;
      if (this.session.values[i] === 0) return false;
    }
    return true;
  }

  private canStrictManualSubmit(): boolean {
    return (
      Boolean(this.session) &&
      !this.session.completed &&
      !this.paused &&
      this.store.preferences.errorCheckMode === 'strict' &&
      this.isBoardCompletelyFilled()
    );
  }

  private checkVictory(manualSubmit = false): void {
    if (this.session.completed) return;
    if (!this.isBoardCompletelyFilled()) return;

    // Strict mode: NEVER auto-judge or auto-complete on last digit — player clicks 「提交判卷」 manually!
    if (this.store.preferences.errorCheckMode === 'strict' && !manualSubmit) {
      this.renderStatusOverlay();
      return;
    }

    const { puzzle } = this.session;
    const active = puzzle.activeCells;
    const validation = validateCompletedBoard(
      this.session.values,
      puzzle.variant,
      puzzle.size,
      puzzle.constraints
    );
    if (!validation.valid) {
      if (this.store.preferences.errorCheckMode === 'strict') {
        this.session.mistakes++;
        this.persist();
        soundEngine.conflict();
        this.modals.toast('解答有误，请自行复查（不会标出错误位置）', 'warn', 3200);
      } else if (this.store.preferences.errorCheckMode === 'off') {
        this.modals.toast('全盘已填满，但存在未满足规则的冲突格，请再复查！', 'warn', 3200);
      }
      return;
    }

    this.session.completed = true;
    this.session.completedAt = Date.now();
    this.activeHint = null;
    this.pinnedCells.clear();
    this.batchTargetActive = false;
    this.activeMarginNote = null;
    this.activeEdgeScratchKey = null;
    this.activeJointKey = null;
    this.activeDrawTool = null;

    const maxD = getPuzzleMaxDigit(puzzle);
    const encodeBoard = (arr: readonly number[]): string =>
      arr
        .map((v, idx) => (active && !active[idx] ? '.' : v === 0 ? '0' : formatSymbol(v)))
        .join('');

    this.syncSessionPeakErrorCheck();
    const peakErr = this.session.peakErrorCheckMode ?? this.store.preferences.errorCheckMode;
    const usedAuto = Boolean(this.session.usedAutoCandidates || this.session.autoCandidatesUsed);
    const usedBm = Boolean(this.session.usedBookmarkRestore);

    addCompletionRecord(this.store, {
      id: `${puzzle.id}-${this.session.completedAt}`,
      variant: puzzle.variant,
      difficulty: puzzle.difficulty,
      elapsedSeconds: this.session.elapsedSeconds,
      mistakes: this.session.mistakes,
      hintsUsed: this.session.hintsUsed,
      errorCheckMode: peakErr,
      peakErrorCheckMode: peakErr,
      usedAutoCandidates: usedAuto,
      usedBookmarkRestore: usedBm,
      dailyDate: puzzle.dailyDate,
      completedAt: this.session.completedAt,
      boardSnap: {
        size: puzzle.size,
        maxDigit: maxD,
        givens: encodeBoard(puzzle.givens),
        solution: encodeBoard(this.session.values),
      },
      moveLog: (this.session.moveLog ?? []).slice(-1500),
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

  private setTheme(theme: ThemeId, silent = false): void {
    this.store.preferences.theme = theme;
    saveStore(this.store);
    this.applyAppearance();
    soundEngine.tap();
    if (this.inHomeScreen) {
      this.renderHomeScreen();
    }
    if (!silent) {
      const names: Record<ThemeId, string> = {
        paper: '温润宣纸',
        bamboo: '静谧青竹',
        night: '深色护眼夜览',
      };
      this.modals.toast(`已切换至「${names[theme]}」护眼主题`, 'info', 1600);
    }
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
      if (note.side === 'left' || note.side === 'right') {
        const nextIdx = (note.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        this.focusMarginNote(note.side, nextIdx);
      } else if (note.side === 'bottom' && e.key === 'ArrowUp') {
        this.activeMarginNote = null;
        this.focusedCell = (n - 1) * n + note.index;
        this.batchTargetActive = false;
        soundEngine.tap();
        this.renderBoard();
        this.renderStatusOverlay();
      } else if (note.side === 'top' && e.key === 'ArrowDown') {
        this.activeMarginNote = null;
        this.focusedCell = note.index;
        this.batchTargetActive = false;
        soundEngine.tap();
        this.renderBoard();
        this.renderStatusOverlay();
      }
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (note.side === 'top' || note.side === 'bottom') {
        const nextIdx = (note.index + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
        this.focusMarginNote(note.side, nextIdx);
      } else if (note.side === 'right' && e.key === 'ArrowLeft') {
        this.activeMarginNote = null;
        this.focusedCell = note.index * n + (n - 1);
        this.batchTargetActive = false;
        soundEngine.tap();
        this.renderBoard();
        this.renderStatusOverlay();
      } else if (note.side === 'left' && e.key === 'ArrowRight') {
        this.activeMarginNote = null;
        this.focusedCell = note.index * n;
        this.batchTargetActive = false;
        soundEngine.tap();
        this.renderBoard();
        this.renderStatusOverlay();
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const sides: MarginSide[] = ['top', 'right', 'bottom', 'left'];
      const flat = sides.indexOf(note.side) * n + note.index + (e.shiftKey ? -1 : 1);
      const total = n * 4;
      const wrapped = (flat + total) % total;
      this.focusMarginNote(sides[Math.floor(wrapped / n)], wrapped % n);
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

  private handleEdgeScratchKeydown(e: KeyboardEvent): void {
    if (!this.activeEdgeScratchKey) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      this.exitEdgeScratch();
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      this.backspaceActiveEdgeScratch(e.ctrlKey || e.metaKey);
      return;
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (/^[0-9,+\-=/ ]$/.test(e.key)) {
        e.preventDefault();
        this.appendToActiveEdgeScratch(e.key);
        return;
      }
      const numpadMatch = /^Numpad([0-9])$/.exec(e.code || '');
      if (numpadMatch) {
        e.preventDefault();
        this.appendToActiveEdgeScratch(numpadMatch[1]);
        return;
      }
      if (e.code === 'NumpadAdd') {
        e.preventDefault();
        this.appendToActiveEdgeScratch('+');
        return;
      }
      if (e.code === 'NumpadSubtract') {
        e.preventDefault();
        this.appendToActiveEdgeScratch('-');
        return;
      }
      if (e.code === 'NumpadDivide') {
        e.preventDefault();
        this.appendToActiveEdgeScratch('/');
        return;
      }
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      e.preventDefault();
    }
  }

  private toggleHighlightDigit(digit: number): void {
    if (this.highlightedDigits.has(digit)) this.highlightedDigits.delete(digit);
    else this.highlightedDigits.add(digit);
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private setTabBrushCursor(fillHex: string, strokeHex: string): void {
    this.shellEl.style.setProperty('--tab-brush-cursor', makeBrushCursorDataUrl(fillHex, strokeHex));
    this.shellEl.classList.add('is-tab-brush');
  }

  private clearTabBrushCursor(): void {
    this.shellEl.classList.remove('is-tab-brush');
    this.shellEl.style.removeProperty('--tab-brush-cursor');
  }

  private activateTabColorWheel(): void {
    this.tabHoldPending = false;
    this.tabHoldTimer = null;
    if (this.inHomeScreen || this.paused || document.querySelector('.omni-modal-backdrop.open')) return;

    this.tabBrushActive = true;
    this.tabWheelOpen = true;
    this.tabBrushEraseMode = false;
    // Neutral paintbrush cursor before choosing a color
    this.setTabBrushCursor('#faf6ee', '#3a322a');
    this.renderTabColorWheel();
    soundEngine.tap();
  }

  private renderTabColorWheel(): void {
    const el = this.tabWheelEl;
    if (!el) return;
    if (!this.tabWheelOpen) {
      el.classList.remove('open');
      el.setAttribute('aria-hidden', 'true');
      return;
    }

    const size = 188;
    const cx = size / 2;
    const cy = size / 2;
    const outerR = 86;
    const innerR = 32;
    const count = CELL_SWATCHES.length;
    const stepDeg = 360 / count;

    const slicesSvg = CELL_SWATCHES.map((sw, i) => {
      const a0 = ((-90 + i * stepDeg) * Math.PI) / 180;
      const a1 = ((-90 + (i + 1) * stepDeg) * Math.PI) / 180;
      const am = (a0 + a1) / 2;
      const x0o = (cx + outerR * Math.cos(a0)).toFixed(2);
      const y0o = (cy + outerR * Math.sin(a0)).toFixed(2);
      const x1o = (cx + outerR * Math.cos(a1)).toFixed(2);
      const y1o = (cy + outerR * Math.sin(a1)).toFixed(2);
      const x1i = (cx + innerR * Math.cos(a1)).toFixed(2);
      const y1i = (cy + innerR * Math.sin(a1)).toFixed(2);
      const x0i = (cx + innerR * Math.cos(a0)).toFixed(2);
      const y0i = (cy + innerR * Math.sin(a0)).toFixed(2);
      const lx = (cx + ((outerR + innerR) / 2) * Math.cos(am)).toFixed(2);
      const ly = (cy + ((outerR + innerR) / 2) * Math.sin(am)).toFixed(2);
      const d = `M ${x0o} ${y0o} A ${outerR} ${outerR} 0 0 1 ${x1o} ${y1o} L ${x1i} ${y1i} A ${innerR} ${innerR} 0 0 0 ${x0i} ${y0i} Z`;
      return `
        <g class="tcw-slice" data-color-id="${sw.id}" data-color-name="${sw.name}">
          <path d="${d}" fill="${sw.hex}" stroke="var(--bg-elevated)" stroke-width="2.2" />
          <text x="${lx}" y="${ly}" class="tcw-num" text-anchor="middle" dominant-baseline="central">${sw.id}</text>
        </g>
      `;
    }).join('');

    const margin = size / 2 + 12;
    const rawX = this.lastMouseX > 0 ? this.lastMouseX : window.innerWidth / 2;
    const rawY = this.lastMouseY > 0 ? this.lastMouseY : window.innerHeight / 2;
    const px = Math.max(margin, Math.min(window.innerWidth - margin, rawX));
    const py = Math.max(margin, Math.min(window.innerHeight - margin, rawY));

    el.style.left = `${px}px`;
    el.style.top = `${py}px`;
    el.innerHTML = `
      <svg class="tcw-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="menu" aria-label="涂色轮盘">
        <circle cx="${cx}" cy="${cy}" r="${outerR + 3}" class="tcw-ring-bg" />
        ${slicesSvg}
        <g class="tcw-center" data-color-id="0" data-color-name="清除涂色">
          <circle cx="${cx}" cy="${cy}" r="${innerR - 2}" class="tcw-hub" />
          <text x="${cx}" y="${cy - 5}" class="tcw-hub-title" id="tcw-hub-label" text-anchor="middle" dominant-baseline="central">选色</text>
          <text x="${cx}" y="${cy + 9}" class="tcw-hub-sub" text-anchor="middle" dominant-baseline="central">点中心清色</text>
        </g>
      </svg>
    `;

    const hubLabel = el.querySelector('#tcw-hub-label');
    el.querySelectorAll<SVGGElement>('.tcw-slice, .tcw-center').forEach((node) => {
      node.addEventListener('pointerenter', () => {
        if (hubLabel) hubLabel.textContent = node.dataset.colorName || '选色';
      });
      node.addEventListener('pointerleave', () => {
        if (hubLabel) hubLabel.textContent = '选色';
      });
      node.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const id = Number(node.dataset.colorId || 0);
        this.pickTabBrushColor(id);
      });
    });

    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
  }

  private pickTabBrushColor(colorId: number): void {
    this.tabWheelOpen = false;
    this.renderTabColorWheel();

    if (colorId === 0) {
      this.tabBrushEraseMode = true;
      this.setTabBrushCursor('#ffffff', '#b84b36');
    } else {
      const sw = CELL_SWATCHES.find((s) => s.id === colorId) ?? CELL_SWATCHES[0];
      this.tabBrushEraseMode = false;
      this.activeCellColor = sw.id;
      this.setTabBrushCursor(sw.hex, sw.stroke);
    }

    this.entryMode = 'color';
    this.landscapeInputMode = 'color';
    this.activeDrawTool = null;
    this.activeJointKey = null;
    soundEngine.tap();
    this.renderBoard();
    this.renderWorkbench();
    this.renderMobileDock();
    this.renderStatusOverlay();
  }

  private endTabColorBrush(): void {
    if (this.tabHoldTimer !== null) {
      window.clearTimeout(this.tabHoldTimer);
      this.tabHoldTimer = null;
    }
    this.tabHoldPending = false;
    if (!this.tabBrushActive && !this.tabWheelOpen) return;

    this.tabBrushActive = false;
    this.tabWheelOpen = false;
    this.tabBrushEraseMode = false;
    this.dragPaintValue = null;
    this.dragPaintBit = 0;
    this.renderTabColorWheel();
    this.clearTabBrushCursor();
    this.setEntryMode('value');
  }

  private activateAltJointHold(): void {
    this.altHoldActive = true;
    this.restoreValueAfterJointCommit = false;
    if (this.activeDrawTool !== 'joint-note') {
      if (this.activeJointKey) this.boardRenderer.commitActiveJointEditor();
      this.activeDrawTool = 'joint-note';
      this.activeJointKey = null;
      this.candPadKind = 'joint';
      this.landscapeInputMode = 'joint';
      this.activeMarginNote = null;
      this.activeEdgeScratchKey = null;
      soundEngine.tap();
      this.renderBoard();
      this.renderWorkbench();
      this.renderMobileDock();
      this.renderStatusOverlay();
    }
  }

  private endAltJointHold(): void {
    if (!this.altHoldActive) return;
    this.altHoldActive = false;
    if (this.activeJointKey) {
      this.restoreValueAfterJointCommit = true;
      return;
    }
    this.setEntryMode('value');
  }

  private openShortcutsModal(): void {
    const body = document.createElement('div');
    body.className = 'shortcuts-modal-body';
    body.innerHTML = `
      <div class="sc-group">
        <div class="sc-group-title">核心填写与高亮</div>
        <div class="sc-grid">
          <div class="sc-row"><span class="sc-keys"><kbd>1</kbd> ~ <kbd>9</kbd></span><span class="sc-desc">填入数字（十二宫另含 <kbd>A</kbd><kbd>B</kbd><kbd>C</kbd>）</span></div>
          <div class="sc-row"><span class="sc-keys"><kbd>Shift</kbd> + <kbd>1~9</kbd></span><span class="sc-desc">填入 / 清除格内候选数</span></div>
          <div class="sc-row"><span class="sc-keys"><kbd>Ctrl</kbd> + <kbd>1~9</kbd></span><span class="sc-desc">开关对应数字全局高亮</span></div>
          <div class="sc-row"><span class="sc-keys"><kbd>Backspace</kbd> / <kbd>Del</kbd></span><span class="sc-desc">逐层擦除当前格（数→候选→符号→涂色）</span></div>
        </div>
      </div>

      <div class="sc-group">
        <div class="sc-group-title">按住瞬切工具（松开自动恢复数字）</div>
        <div class="sc-grid">
          <div class="sc-row"><span class="sc-keys">按住 <kbd>Alt</kbd></span><span class="sc-desc">切换边角微标模式，松开自动恢复数字</span></div>
          <div class="sc-row"><span class="sc-keys">长按 <kbd>Tab</kbd></span><span class="sc-desc">鼠标处弹出九色轮盘并变身小画笔，选色后点击/拖动涂色，松开恢复数字</span></div>
        </div>
      </div>

      <div class="sc-group">
        <div class="sc-group-title">选格、撤销与画布操作</div>
        <div class="sc-grid">
          <div class="sc-row"><span class="sc-keys">左键拖动 / 单击</span><span class="sc-desc">拖拽多选蓝框、双击同类全选</span></div>
          <div class="sc-row"><span class="sc-keys"><kbd>Ctrl</kbd> + <kbd>A</kbd> / <kbd>I</kbd></span><span class="sc-desc">全选 / 反选所有有效格</span></div>
          <div class="sc-row"><span class="sc-keys"><kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Y</kbd></span><span class="sc-desc">撤销 / 重做</span></div>
          <div class="sc-row"><span class="sc-keys"><kbd>↑↓←→</kbd> / <kbd>WASD</kbd></span><span class="sc-desc">移动焦点格（配 <kbd>Shift</kbd> 连续框选）</span></div>
          <div class="sc-row"><span class="sc-keys"><kbd>Space</kbd> / <kbd>Esc</kbd></span><span class="sc-desc">循环切模式（巨盘按住拖动） / 退出当前工具或清选框</span></div>
          <div class="sc-row"><span class="sc-keys"><kbd>Z</kbd> / <kbd>X</kbd> / <kbd>V</kbd> / <kbd>P</kbd></span><span class="sc-desc">数字 / 候选 / 涂色画笔 / 暂停</span></div>
        </div>
      </div>
    `;
    this.modals.openCustom({
      title: '电脑端快捷键指南',
      subtitle: '高效推演与按住瞬切操作一览',
      body,
    });
  }

  private bindKeyboard(): void {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') {
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });

    window.addEventListener('blur', () => {
      if (this.altHoldActive) this.endAltJointHold();
      if (this.tabHoldPending || this.tabBrushActive || this.tabWheelOpen) this.endTabColorBrush();
      if (this.spacePanHeld) {
        this.spacePanHeld = false;
        this.spaceDownDidPan = false;
        this.applyCanvasTransform();
        this.renderBoard();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') {
        if (this.altHoldActive) {
          e.preventDefault();
          this.endAltJointHold();
        }
        return;
      }
      if (e.key === 'Tab' || e.code === 'Tab') {
        if (this.tabHoldPending || this.tabBrushActive || this.tabWheelOpen) {
          e.preventDefault();
          this.endTabColorBrush();
        }
        return;
      }
      if (e.code === 'Space' && this.spacePanHeld) {
        const didPan = this.spaceDownDidPan;
        this.spacePanHeld = false;
        this.spaceDownDidPan = false;
        this.applyCanvasTransform();
        this.renderBoard();
        if (!didPan) {
          this.cycleEntryMode(1);
        }
      }
    });

    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') target.blur();
        return;
      }
      if (document.querySelector('.omni-modal-backdrop.open')) return;
      if (this.inHomeScreen) return;

      if (this.activeMarginNote) {
        this.handleMarginNoteKeydown(e);
        return;
      }

      if (this.activeEdgeScratchKey) {
        this.handleEdgeScratchKeydown(e);
        return;
      }

      // Hold Alt -> temporary edge/corner joint-note mode; release Alt -> restore Value mode
      if ((e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) this.activateAltJointHold();
        return;
      }

      // Long-press Tab -> radial color wheel at mouse + paintbrush cursor; release Tab -> restore Value mode
      if (e.key === 'Tab' || e.code === 'Tab') {
        e.preventDefault();
        if (!e.repeat && !this.tabHoldPending && !this.tabBrushActive) {
          this.tabHoldPending = true;
          this.tabHoldTimer = window.setTimeout(() => {
            this.activateTabColorWheel();
          }, 120);
        }
        return;
      }

      if (e.key === 'Escape') {
        if (this.tabHoldPending || this.tabBrushActive || this.tabWheelOpen) {
          this.endTabColorBrush();
          return;
        }
        if (this.altHoldActive) {
          this.endAltJointHold();
          return;
        }
        if (this.variantMenuOpen) {
          this.toggleVariantMenu(false);
          return;
        }
        if (this.assistMenuOpen) {
          this.toggleAssistMenu(false);
          return;
        }
        if (this.panHandMode) {
          this.togglePanHandMode(false);
          return;
        }
        if (this.activeDrawTool) {
          this.setDrawTool(null);
          return;
        }
        if (this.pinnedCells.size > 0) {
          this.clearPinnedCells();
          return;
        }
        if (this.activeHint) {
          this.activeHint = null;
          this.renderBoard();
          this.renderWorkbench();
          this.renderStatusOverlay();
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
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (code === 'KeyA' || lowerKey === 'a')) {
        e.preventDefault();
        this.selectAllActiveCells();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (code === 'KeyI' || lowerKey === 'i')) {
        e.preventDefault();
        this.invertCellSelection();
        return;
      }

      const n = this.session.puzzle.size;
      const maxD = getPuzzleMaxDigit(this.session.puzzle);
      const digit = parseDigitFromKeyboardEvent(e, maxD);
      if (digit >= 1 && digit <= maxD) {
        e.preventDefault();
        // Desktop shortcuts:
        // Ctrl + Digit -> Toggle Digit Highlight (数字高亮)
        // Shift + Digit -> Center Candidate (格内候选)
        // Plain Digit -> Current Entry Mode (数字)
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
          this.toggleHighlightDigit(digit);
        } else if (e.shiftKey && !e.altKey) {
          this.handleDigitAction(digit, 'center');
        } else if (!e.altKey) {
          this.handleDigitAction(digit);
        }
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete' || isZeroKey(e)) {
        e.preventDefault();
        this.eraseSelected();
        return;
      }

      // Space: cycle input mode forward (Ctrl/Shift+Space backward); Space+Drag still pans giant/zoomed canvas!
      if (code === 'Space' && !e.altKey) {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          if (!e.repeat) this.cycleEntryMode(-1);
          return;
        }
        const isGiant = Boolean(VARIANT_MAP[this.session.puzzle.variant]?.isGiant);
        if (isGiant || Math.abs(this.canvasZoom - 1) > 0.03) {
          if (!this.spacePanHeld) {
            this.spacePanHeld = true;
            this.spaceDownDidPan = false;
            this.applyCanvasTransform();
            this.renderBoard();
          }
        } else if (!e.repeat) {
          this.cycleEntryMode(1);
        }
        return;
      }

      if (code === 'KeyN' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        this.setEntryMode(this.entryMode === 'center' ? 'value' : 'center');
        return;
      }

      let dr = 0;
      let dc = 0;
      const allowWASD = maxD < 12; // On 12x12, A/B/C enter symbols 10/11/12
      if (e.key === 'ArrowUp' || (allowWASD && !e.ctrlKey && !e.metaKey && !e.altKey && code === 'KeyW')) dr = -1;
      else if (e.key === 'ArrowDown' || (allowWASD && !e.ctrlKey && !e.metaKey && !e.altKey && code === 'KeyS')) dr = 1;
      else if (e.key === 'ArrowLeft' || (allowWASD && !e.ctrlKey && !e.metaKey && !e.altKey && code === 'KeyA')) dc = -1;
      else if (e.key === 'ArrowRight' || (allowWASD && !e.ctrlKey && !e.metaKey && !e.altKey && code === 'KeyD')) dc = 1;

      if (dr !== 0 || dc !== 0) {
        e.preventDefault();
        if (this.focusedCell < 0) this.focusedCell = this.findFirstEditableCell();
        const prevCell = this.focusedCell;
        const active = this.session.puzzle.activeCells;
        let r = Math.floor(this.focusedCell / n);
        let c = this.focusedCell % n;
        let nextIdx = this.focusedCell;
        for (let step = 0; step < n; step++) {
          r = (r + dr + n) % n;
          c = (c + dc + n) % n;
          const cand = r * n + c;
          if (!active || active[cand]) {
            nextIdx = cand;
            break;
          }
        }
        this.focusedCell = nextIdx;
        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          if (prevCell >= 0) this.pinnedCells.add(prevCell);
          this.pinnedCells.add(nextIdx);
          this.batchTargetActive = this.pinnedCells.size > 1;
        } else {
          this.pinnedCells.clear();
          this.batchTargetActive = false;
        }
        soundEngine.tap();
        this.renderBoard();
        this.renderWorkbench();
        this.renderStatusOverlay();
        return;
      }

      // Mode keys: Z (Value), X/C (Center Candidate), V (Color), Q (Toggle Candidate)
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (code === 'KeyZ') this.setEntryMode('value');
        else if (code === 'KeyX') this.setEntryMode('center');
        else if (code === 'KeyC' && maxD < 12) this.setEntryMode('center');
        else if (code === 'KeyV') this.setEntryMode('color');
        else if (code === 'KeyQ') this.setEntryMode(this.entryMode === 'center' ? 'value' : 'center');
        else if (code === 'KeyH') this.handleHintAction();
        else if (code === 'KeyP') this.togglePause();
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && code === 'KeyC') {
        // Fallback for mega12 where plain C enters hex digit C
        e.preventDefault();
        this.setEntryMode('center');
      }
    });
  }

  // ==================== RENDERING ====================

  private renderAll(): void {
    this.renderHeaderAndMeta();
    this.renderBoard();
    this.renderCanvasHud();
    this.renderWorkbench();
    this.renderLandscapeControls();
    this.renderMobileDock();
    this.renderStatusOverlay();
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

    const activeCat = VARIANT_MAP[this.session.puzzle.variant].category;
    if (this.openVariantCats.size === 0) this.openVariantCats.add(activeCat);
    const allCatsOpen = VARIANT_CATEGORIES.every((c) => this.openVariantCats.has(c.id));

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
        <button type="button" class="dd-toggle-all-btn" id="dd-toggle-all-cats">${allCatsOpen ? '折叠其余' : '展开全部'}</button>
      </div>
      <div class="dd-categories" id="dd-categories"></div>

      <div class="dd-section-label">
        <span>选择难度</span>
        <span class="rail-hint">当前：${safeDiffName(curDiff)}</span>
      </div>
      <div class="qp-seg cols-5 dd-diff-seg" id="dd-diff-row"></div>

      <div class="dd-section-label dd-mode-label">
        <span>提醒与查错模式</span>
        <span class="dd-mode-inline-desc">${(ERROR_CHECK_TIER_MAP[this.store.preferences.errorCheckMode] ?? ERROR_CHECK_TIER_MAP.conflict).desc}</span>
      </div>
      <div class="qp-seg cols-4 dd-err-seg" id="dd-err-seg">
        ${ERROR_CHECK_TIERS.map(
          (t) =>
            `<button type="button" class="qp-seg-btn${this.store.preferences.errorCheckMode === t.id ? ' active' : ''}" data-mode="${t.id}">${t.label}</button>`
        ).join('')}
      </div>
    `;

    this.dropdownPanelEl.querySelector('#dd-daily')?.addEventListener('click', () => {
      this.toggleVariantMenu(false);
      this.startOrResumeDaily();
    });

    this.dropdownPanelEl.querySelector('#dd-toggle-all-cats')?.addEventListener('click', () => {
      if (allCatsOpen) {
        this.openVariantCats = new Set<VariantCategory>([activeCat]);
      } else {
        this.openVariantCats = new Set<VariantCategory>(VARIANT_CATEGORIES.map((c) => c.id));
      }
      soundEngine.tap();
      this.renderVariantDropdownPanel();
    });

    const catHost = this.dropdownPanelEl.querySelector('#dd-categories')!;
    for (const cat of VARIANT_CATEGORIES) {
      const groupVars = VARIANTS.filter((v) => v.category === cat.id);
      const isOpen = this.openVariantCats.has(cat.id);
      const containsActive = !this.isDailyMode && activeCat === cat.id;
      const hasAnySaved = groupVars.some((v) => {
        const saved = this.store.sessions[v.id];
        return Boolean(saved && !saved.completed && hasSessionProgress(saved));
      });

      const sec = document.createElement('div');
      sec.className = `dd-cat-group${isOpen ? ' is-open' : ' is-collapsed'}`;
      sec.innerHTML = `
        <button type="button" class="dd-cat-header${containsActive ? ' has-active' : ''}" aria-expanded="${isOpen}">
          <span class="dd-cat-left">
            <span class="dd-cat-title">${cat.title}</span>
            <span class="dd-cat-count">${groupVars.length}</span>
            ${containsActive ? '<span class="dd-cat-cur">当前</span>' : ''}
            ${hasAnySaved ? '<span class="dd-cat-dot" aria-label="含未完残局"></span>' : ''}
          </span>
          <span class="dd-cat-caret">${isOpen ? '▾' : '▸'}</span>
        </button>
      `;

      sec.querySelector('.dd-cat-header')?.addEventListener('click', () => {
        if (this.openVariantCats.has(cat.id)) this.openVariantCats.delete(cat.id);
        else this.openVariantCats.add(cat.id);
        soundEngine.tap();
        this.renderVariantDropdownPanel();
      });

      if (isOpen) {
        const grid = document.createElement('div');
        grid.className = 'dd-variant-grid';
        for (const v of groupVars) {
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
        sec.appendChild(grid);
      }
      catHost.appendChild(sec);
    }

    const diffRow = this.dropdownPanelEl.querySelector('#dd-diff-row')!;
    for (const d of DIFFICULTIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `qp-seg-btn${curDiff === d.id ? ' active' : ''}`;
      btn.textContent = d.name;
      btn.addEventListener('click', () => void this.selectDifficulty(d.id));
      diffRow.appendChild(btn);
    }

    this.dropdownPanelEl.querySelectorAll('#dd-err-seg .qp-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = (btn as HTMLElement).dataset.mode as ErrorCheckMode;
        this.applyErrorCheckModeFromGame(nextMode);
        this.renderVariantDropdownPanel();
      });
    });
  }

  /**
   * Single unified floating status overlay mounted inside #board-viewport.
   * On mobile with .canvas-hud-bar active, status merges inline into .canvas-hud-bar
   * so there is NEVER a 2nd stacked floating pill!
   */
  private renderStatusOverlay(): void {
    const el = this.statusOverlayEl;
    if (!el) return;
    el.innerHTML = '';
    el.className = 'board-status-overlay';

    // Always keep mobile merged status chip inside .canvas-hud-bar live-synced!
    const syncHud = (): void => {
      if (this.boardViewportEl.classList.contains('has-canvas-hud')) {
        this.renderCanvasHud();
      }
    };

    // 0. Strict mode manual submit pill (appears ONLY when 100% of active cells are filled!)
    if (this.canStrictManualSubmit()) {
      el.classList.add('visible', 'bso-is-submit');
      el.innerHTML = `
        <div class="bso-pill bso-tone-submit">
          <span class="bso-text">${iconSvg('check', 'bso-ico')}<span>全盘已填满 · 盲解交卷</span></span>
          <button type="button" class="bso-btn primary" id="bso-strict-submit">提交判卷</button>
        </div>
      `;
      el.querySelector('#bso-strict-submit')?.addEventListener('click', () => {
        this.checkVictory(true);
      });
      syncHud();
      return;
    }

    // 1. Mobile global highlight mode (compact single-row with crisp ×)
    if (this.mobileHighlightMode || this.activeMobileExtraTool === 'highlight') {
      const hlCount = this.highlightedDigits.size;
      el.classList.add('visible', 'bso-mobile-only');
      el.innerHTML = `
        <div class="bso-pill bso-tone-hl">
          <span class="bso-text">${iconSvg('highlight', 'bso-ico')}<span>${hlCount > 0 ? `高亮 (${hlCount})` : '点数字高亮'}</span></span>
          <button type="button" class="bso-x-btn" id="bso-exit-hl" aria-label="${hlCount > 0 ? '清除高亮' : '退出高亮'}">${iconSvg('close')}</button>
        </div>
      `;
      el.querySelector('#bso-exit-hl')?.addEventListener('click', () => {
        if (this.highlightedDigits.size > 0) {
          this.highlightedDigits.clear();
          soundEngine.erase();
          this.renderBoard();
          this.renderWorkbench();
          this.renderMobileDock();
          this.renderStatusOverlay();
          return;
        }
        this.mobileHighlightMode = false;
        if (this.activeMobileExtraTool === 'highlight') this.activeMobileExtraTool = null;
        soundEngine.tap();
        this.renderMobileDock();
        this.renderStatusOverlay();
      });
      syncHud();
      return;
    }

    // 2. Active drawing / joint-note tool (compact single-row with crisp ×)
    if (this.activeDrawTool) {
      const label =
        this.activeDrawTool === 'joint-note'
          ? '边角标'
          : (DRAW_TOOLS.find((t) => t.id === this.activeDrawTool)?.label ?? '标线');
      el.classList.add('visible');
      el.innerHTML = `
        <div class="bso-pill bso-tone-draw">
          <span class="bso-text">${iconSvg('pencil', 'bso-ico')}<strong>${label}</strong></span>
          <button type="button" class="bso-x-btn primary" id="bso-exit-draw" aria-label="退出${label}">${iconSvg('close')}</button>
        </div>
      `;
      el.querySelector('#bso-exit-draw')?.addEventListener('click', () => this.setDrawTool(null));
      syncHud();
      return;
    }

    // 3. Teaching hint (mobile portrait & landscape; desktop displays its card in the workbench)
    if (this.activeHint) {
      const h = this.activeHint;
      el.classList.add('visible', 'bso-mobile-only', 'bso-is-hint');
      el.innerHTML = `
        <div class="bso-pill bso-tone-hint">
          <span class="bso-text bso-hint-msg">${iconSvg('assist', 'bso-ico')}<span><strong>${h.title}：</strong>${h.explanation}</span></span>
          <button type="button" class="bso-btn primary" id="bso-hint-apply">填入 ${formatSymbol(h.digit)}</button>
          <button type="button" class="bso-x-btn" id="bso-hint-close" aria-label="关闭提示">${iconSvg('close')}</button>
        </div>
      `;
      el.querySelector('#bso-hint-apply')?.addEventListener('click', () => this.handleHintAction());
      el.querySelector('#bso-hint-close')?.addEventListener('click', () => {
        this.activeHint = null;
        this.renderBoard();
        this.renderWorkbench();
        this.renderMobileDock();
        this.renderStatusOverlay();
      });
      syncHud();
      return;
    }

    // 4. Desktop brush indicator (mobile portrait renders 涂色 inline inside #mobile-numpad!)
    if (this.entryMode === 'color' && this.activeMobileExtraTool === null && window.innerWidth >= 1024) {
      el.classList.add('visible', 'bso-desktop-only');
      el.innerHTML = `
        <div class="bso-pill bso-tone-draw">
          <span class="bso-text">${iconSvg('palette', 'bso-ico')}<strong>涂色画笔</strong><span>(${this.multiColorMode ? '叠色' : '单色'})</span></span>
          <button type="button" class="bso-x-btn primary" id="bso-exit-brush" aria-label="退出涂色画笔">${iconSvg('close')}</button>
        </div>
      `;
      el.querySelector('#bso-exit-brush')?.addEventListener('click', () => this.setEntryMode('value'));
      syncHud();
      return;
    }

    // 5. Multi-cell selection / pinned cells (compact single-row with crisp × clear!)
    const isSticky = this.isStickySelectionActive();
    if (isSticky && this.pinnedCells.size > 0) {
      el.classList.add('visible');
      el.innerHTML = `
        <div class="bso-pill bso-tone-sel">
          <span class="bso-text">已选 <strong>${this.pinnedCells.size}</strong> 格</span>
          <button type="button" class="bso-btn" id="bso-batch-btn">${this.batchTargetActive ? '单格' : '批量'}</button>
          <button type="button" class="bso-x-btn primary" id="bso-clear-btn" aria-label="清空选框">${iconSvg('close')}</button>
        </div>
      `;
      el.querySelector('#bso-batch-btn')?.addEventListener('click', () => this.toggleBatchTarget());
      el.querySelector('#bso-clear-btn')?.addEventListener('click', () => this.clearPinnedCells());
      syncHud();
      return;
    }

    if (this.pinnedCells.size > 1) {
      el.classList.add('visible');
      el.innerHTML = `
        <div class="bso-pill bso-tone-sel">
          <span class="bso-text">已选 <strong>${this.pinnedCells.size}</strong> 格</span>
          <button type="button" class="bso-x-btn primary" id="bso-clear-btn" aria-label="清空选框">${iconSvg('close')}</button>
        </div>
      `;
      el.querySelector('#bso-clear-btn')?.addEventListener('click', () => this.clearPinnedCells());
    }
    syncHud();
  }

  private renderBoard(): void {
    this.boardRenderer.render({
      session: this.session,
      focusedCell: this.focusedCell,
      pinnedCells: this.pinnedCells,
      batchTargetActive: this.batchTargetActive,
      activeMarginNote: this.activeMarginNote,
      activeEdgeScratchKey: this.activeEdgeScratchKey,
      activeJointKey: this.activeJointKey,
      focusedSubgridIndex: this.focusedSubgridIndex,
      showRulers: this.store.preferences.showRulers,
      showMarginNotes: this.store.preferences.showMarginNotes,
      highlightedDigits: this.highlightedDigits,
      highlightPeers: this.store.preferences.highlightPeers,
      highlightSameDigit: this.store.preferences.highlightSameDigit,
      errorCheckMode: this.store.preferences.errorCheckMode,
      activeHint: this.activeHint,
      activeDrawTool: this.activeDrawTool,
      activeDrawColor: this.activeDrawColor,
      panModeActive: this.panHandMode || this.spacePanHeld,
      paused: this.paused,
    });
  }

  // ==================== MULTI-COLUMN 9-TILE COLLAPSIBLE PRO WORKBENCH ====================

  private buildWorkbenchPanels(
    container: HTMLElement,
    isMobileModal: boolean,
    onCloseModal?: () => void
  ): void {
    const scrollTop = container.scrollTop;
    const panels = this.store.preferences.toolPanels;
    const vMeta = VARIANT_MAP[this.session.puzzle.variant];

    const allExpanded = ALL_TOOL_PANEL_IDS.every((id) => panels[id]);
    const isMinimal =
      panels.input &&
      panels.candidates &&
      ALL_TOOL_PANEL_IDS.filter((id) => id !== 'input' && id !== 'candidates').every(
        (id) => !panels[id]
      );

    container.innerHTML = '';

    // Floating Draggable Window Header (or Minimized Pill) when Floating Mode is Active
    if (!isMobileModal && this.floatingTools) {
      if (this.floatingMinimized) {
        const pill = document.createElement('div');
        pill.className = 'wb-float-pill-drag';
        pill.innerHTML = `
          <span class="wfp-grip">⋮⋮</span>
          <button type="button" class="wfp-expand-btn" id="wb-float-expand">${iconSvg('toolbox')}<span>展开工具</span></button>
          <button type="button" class="wfp-dock-btn" id="wb-float-dock-min" aria-label="停靠回侧栏">${iconSvg('dock')}</button>
        `;
        pill.querySelector('#wb-float-expand')?.addEventListener('click', () => {
          this.floatingMinimized = false;
          soundEngine.tap();
          this.renderWorkbench();
          this.syncFloatingLayout();
          if (!this.floatUserDragged && this.focusedSubgridIndex === -1 && Math.abs(this.canvasZoom - 1) < 0.04) {
            this.canvasPanX = this.getDefaultFloatingPanX();
            this.boardTransformEl.classList.add('is-smooth-pan');
            this.applyCanvasTransform();
            window.setTimeout(() => this.boardTransformEl.classList.remove('is-smooth-pan'), 260);
          }
        });
        pill.querySelector('#wb-float-dock-min')?.addEventListener('click', () => this.toggleFloatingTools(false));
        container.appendChild(pill);
        return;
      }

      const handle = document.createElement('div');
      handle.className = 'wb-float-handle';
      handle.innerHTML = `
        <span class="wfh-title">⋮⋮ 悬浮工具窗</span>
        <div class="wfh-actions">
          <button type="button" class="wfh-btn" id="wb-float-min" aria-label="收起为浮标">— 收起</button>
          <button type="button" class="wfh-btn" id="wb-float-dock" aria-label="停靠回侧栏">${iconSvg('dock')}<span>停靠</span></button>
        </div>
      `;
      handle.querySelector('#wb-float-min')?.addEventListener('click', () => {
        this.floatingMinimized = true;
        soundEngine.tap();
        this.renderWorkbench();
        this.syncFloatingLayout();
        if (!this.floatUserDragged && this.focusedSubgridIndex === -1 && Math.abs(this.canvasZoom - 1) < 0.04) {
          this.canvasPanX = 0;
          this.boardTransformEl.classList.add('is-smooth-pan');
          this.applyCanvasTransform();
          window.setTimeout(() => this.boardTransformEl.classList.remove('is-smooth-pan'), 260);
        }
      });
      handle.querySelector('#wb-float-dock')?.addEventListener('click', () => this.toggleFloatingTools(false));
      container.appendChild(handle);
    }

    // Top Slim Control Bar: 2-Way Preset toggle (简洁模式 | 全部展开) + Quick Undo/Redo/Erase
    const topBar = document.createElement('div');
    topBar.className = 'wb-top-bar';
    const canUndo = this.session.undoStack.length > 0;
    const canRedo = this.session.redoStack.length > 0;

    topBar.innerHTML = `
      <div class="wb-preset-seg">
        <button type="button" class="wb-preset-btn${isMinimal ? ' active' : ''}" data-preset="minimal">简洁模式</button>
        <button type="button" class="wb-preset-btn${allExpanded ? ' active' : ''}" data-preset="expanded">全部展开</button>
      </div>
      ${
        !isMobileModal
          ? `<div class="wb-quick-ops">
              <button type="button" class="wb-op-btn" id="wb-top-undo" ${canUndo ? '' : 'disabled'}>${iconSvg('undo')}<span>撤销</span></button>
              <button type="button" class="wb-op-btn" id="wb-top-redo" ${canRedo ? '' : 'disabled'}>${iconSvg('redo')}<span>重做</span></button>
              <button type="button" class="wb-op-btn" id="wb-top-erase">${iconSvg('erase')}<span>擦除</span></button>
            </div>`
          : ''
      }
    `;

    topBar.querySelector('[data-preset="minimal"]')?.addEventListener('click', () => {
      this.setPanelPreset('minimal');
      if (isMobileModal) this.buildWorkbenchPanels(container, true, onCloseModal);
    });
    topBar.querySelector('[data-preset="expanded"]')?.addEventListener('click', () => {
      this.setPanelPreset('expanded');
      if (isMobileModal) this.buildWorkbenchPanels(container, true, onCloseModal);
    });
    topBar.querySelector('#wb-top-undo')?.addEventListener('click', () => this.undo());
    topBar.querySelector('#wb-top-redo')?.addEventListener('click', () => this.redo());
    topBar.querySelector('#wb-top-erase')?.addEventListener('click', () => this.eraseSelected());
    container.appendChild(topBar);

    // Active Teaching Hint Banner (always visible when triggered)
    if (this.activeHint && !isMobileModal) {
      const h = this.activeHint;
      const hintWrap = document.createElement('div');
      hintWrap.className = 'panel-card hint-banner-card';
      hintWrap.innerHTML = `
        <div class="hint-card">
          <div class="hint-header">
            <span class="hint-tag">${iconSvg('assist')}<span>${h.title}</span></span>
            <button type="button" class="omni-icon-btn xs" id="hint-dismiss-d" aria-label="关闭提示">${iconSvg('close')}</button>
          </div>
          <p class="hint-body">${h.explanation}</p>
          <div class="hint-actions">
            <button type="button" class="omni-btn primary xs" id="hint-apply-d">确认填入 ${formatSymbol(h.digit)}</button>
            <button type="button" class="omni-btn ghost xs" id="hint-cancel-d">我自己来</button>
          </div>
        </div>
      `;
      hintWrap.querySelector('#hint-apply-d')?.addEventListener('click', () => this.handleHintAction());
      const dismiss = () => {
        this.activeHint = null;
        this.renderBoard();
        this.renderWorkbench();
        this.renderMobileDock();
        this.renderStatusOverlay();
      };
      hintWrap.querySelector('#hint-dismiss-d')?.addEventListener('click', dismiss);
      hintWrap.querySelector('#hint-cancel-d')?.addEventListener('click', dismiss);
      container.appendChild(hintWrap);
    }

    const rerenderHost = (): void => {
      if (isMobileModal) this.buildWorkbenchPanels(container, true, onCloseModal);
      else this.renderWorkbench();
    };

    const maxD = getPuzzleMaxDigit(this.session.puzzle);

    interface ModuleDef {
      id: ToolPanelId;
      icon: string;
      title: string;
      keyHint?: string;
      buildBody: (bodyEl: HTMLElement) => void;
    }

    const modules: ModuleDef[] = [];

    if (!isMobileModal) {
      modules.push({
        id: 'input',
        icon: iconSvg('keypad'),
        title: '数字',
        keyHint: '1~9',
        buildBody: (body) => this.buildValuePadTile(body, maxD),
      });
      modules.push({
        id: 'candidates',
        icon: iconSvg('candidates'),
        title: '候选',
        keyHint: 'Shift+数 · Alt边角',
        buildBody: (body) => this.buildCandidatePadTile(body, maxD, rerenderHost),
      });
    }

    modules.push({
      id: 'highlight',
      icon: iconSvg('highlight'),
      title: '数字高亮',
      keyHint: 'Ctrl+数',
      buildBody: (body) => this.buildHighlightTile(body, maxD, rerenderHost),
    });

    modules.push({
      id: 'cellColor',
      icon: iconSvg('palette'),
      title: '整格涂色',
      keyHint: '长按Tab',
      buildBody: (body) => this.buildCellColorTile(body, rerenderHost, onCloseModal),
    });

    modules.push({
      id: 'marks',
      icon: iconSvg('marks'),
      title: '快速符号',
      buildBody: (body) => this.buildQuickMarksTile(body, rerenderHost),
    });

    modules.push({
      id: 'drawing',
      icon: iconSvg('drawing'),
      title: '画链 / 标线',
      buildBody: (body) => this.buildDrawingTile(body, rerenderHost, onCloseModal),
    });

    modules.push({
      id: 'calc45',
      icon: iconSvg('calc'),
      title: '计算',
      buildBody: (body) => this.buildCalcTile(body),
    });

    const openMods = modules.filter((m) => panels[m.id]);
    const collapsedMods = modules.filter((m) => !panels[m.id]);

    // 1. Multi-column Open Modules Grid (计算 ALWAYS spans full width in docked 3-col, narrow 2-col, and floating 2-col!)
    if (openMods.length > 0) {
      const openGrid = document.createElement('div');
      const isNarrowDesktop = window.innerWidth >= 1024 && window.innerWidth < 1240;
      const cols = isMobileModal
        ? 1
        : this.floatingTools || isNarrowDesktop
          ? Math.min(2, openMods.length)
          : openMods.length <= 2
            ? 2
            : 3;
      openGrid.className = `wb-open-grid cols-${cols}`;

      for (const mod of openMods) {
        const tile = document.createElement('div');
        const spanFull = !isMobileModal && mod.id === 'calc45';
        tile.className = `panel-card wb-tile tile-${mod.id}${spanFull ? ' span-full' : ''}`;

        const head = document.createElement('button');
        head.type = 'button';
        head.className = 'wb-tile-head';
        head.setAttribute('aria-expanded', 'true');
        head.innerHTML = `
          <span class="wb-sec-title"><span class="wb-sec-icon">${mod.icon}</span>${mod.title}</span>
          <span class="wb-head-right">${!isMobileModal && mod.keyHint ? `<span class="wb-key-hint">${mod.keyHint}</span>` : ''}<span class="wb-sec-caret">▾</span></span>
        `;
        head.addEventListener('click', () => {
          this.toggleToolPanel(mod.id);
          if (isMobileModal) this.buildWorkbenchPanels(container, true, onCloseModal);
        });

        const body = document.createElement('div');
        body.className = 'wb-tile-body';
        mod.buildBody(body);

        tile.appendChild(head);
        tile.appendChild(body);
        openGrid.appendChild(tile);
      }
      container.appendChild(openGrid);
    }

    // 2. Compact Collapsed Modules Tray (zero noisy pills, zero wasted vertical space!)
    if (collapsedMods.length > 0) {
      const tray = document.createElement('div');
      tray.className = 'wb-collapsed-tray';
      for (const mod of collapsedMods) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'wb-collapsed-chip';
        chip.setAttribute('aria-expanded', 'false');
        chip.innerHTML = `
          <span class="wb-sec-icon">${mod.icon}</span>
          <span class="wcc-name">${mod.title}</span>
          <span class="wb-sec-caret">▸</span>
        `;
        chip.addEventListener('click', () => {
          this.toggleToolPanel(mod.id);
          if (isMobileModal) this.buildWorkbenchPanels(container, true, onCloseModal);
        });
        tray.appendChild(chip);
      }
      container.appendChild(tray);
    }

    // Desktop shortcut quick reference (always visible in both 简洁模式 and 全部展开)
    if (!isMobileModal) {
      const tip = document.createElement('div');
      tip.className = 'wb-minimal-tip';
      const panNote = vMeta.isGiant
        ? ' · <strong>拖空白处 / 中键</strong>平移画布'
        : '';
      tip.innerHTML = `
        <span><kbd>1-9</kbd> 填数字 · <kbd>Shift+数</kbd> 格内候选 · <kbd>Ctrl+数</kbd> 数字高亮 · <kbd>Backspace</kbd> 逐层擦除</span>
        <span>按住 <kbd>Alt</kbd> 切边角（松开回数字） · 长按 <kbd>Tab</kbd> 呼出轮盘画笔涂色（松开回数字）</span>
        <span><strong>单点</strong>选单格 · <strong>拖拽</strong>多选 · <strong>双击</strong>同类全选${panNote}</span>
      `;
      container.appendChild(tip);
    }

    container.scrollTop = scrollTop;
  }

  private buildValuePadTile(body: HTMLElement, maxD: number): void {
    const active = this.session.puzzle.activeCells;
    const totalExpectedPerSymbol = this.session.puzzle.subgrids
      ? Math.round(
          (active ? active.filter(Boolean).length : this.session.values.length) / maxD
        )
      : maxD;
    const placed = new Array<number>(maxD + 1).fill(0);
    for (let i = 0; i < this.session.values.length; i++) {
      if (active && !active[i]) continue;
      const v = this.session.values[i];
      if (v >= 1 && v <= maxD) placed[v]++;
    }

    const hideRem = this.store.preferences.errorCheckMode === 'strict';
    const pad = document.createElement('div');
    pad.className = `tile-pad-3x3 pad-max-${maxD}`;
    for (let d = 1; d <= maxD; d++) {
      const rem = totalExpectedPerSymbol - placed[d];
      const remCls = rem < 0 ? 'tnk-r rem-over' : rem === 0 ? 'tnk-r rem-zero' : 'tnk-r';
      const btn = document.createElement('button');
      btn.type = 'button';
      if (hideRem) {
        btn.className = 'tile-num-key is-strict-key';
        btn.innerHTML = `<span class="tnk-d">${formatSymbol(d)}</span>`;
      } else {
        btn.className = `tile-num-key${rem < 0 ? ' over-placed' : rem === 0 ? ' zero-rem' : ''}`;
        btn.innerHTML = `<span class="tnk-d">${formatSymbol(d)}</span><span class="${remCls}">${rem}</span>`;
      }
      btn.addEventListener('click', () => this.handleDigitAction(d, 'value'));
      pad.appendChild(btn);
    }
    body.appendChild(pad);
  }

  private buildCandidatePadTile(body: HTMLElement, maxD: number, rerender: () => void): void {
    if (this.candPadKind === 'corner') this.candPadKind = 'center';
    const isJointActive = this.candPadKind === 'joint' && this.activeDrawTool === 'joint-note';
    const seg = document.createElement('div');
    seg.className = 'tile-seg-2';
    seg.innerHTML = `
      <button type="button" class="tile-seg-btn${!isJointActive ? ' active' : ''}" data-k="center">格内</button>
      <button type="button" class="tile-seg-btn${isJointActive ? ' active' : ''}" data-k="joint">边角</button>
    `;
    seg.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextKind = (btn as HTMLElement).dataset.k as 'center' | 'joint';
        if (nextKind === 'joint') {
          this.candPadKind = 'joint';
          if (this.activeDrawTool !== 'joint-note') {
            this.setDrawTool('joint-note');
          } else {
            rerender();
          }
        } else {
          this.candPadKind = 'center';
          if (this.activeDrawTool === 'joint-note') {
            this.setDrawTool(null);
          } else {
            soundEngine.tap();
            rerender();
          }
        }
      });
    });
    body.appendChild(seg);

    if (isJointActive) {
      const inkRow = document.createElement('div');
      inkRow.className = 'ink-bar';
      const dots = document.createElement('div');
      dots.className = 'ink-dots';
      for (const c of INK_COLORS) {
        const dotBtn = document.createElement('button');
        dotBtn.type = 'button';
        dotBtn.className = `ink-dot sm ink-${c.id}${this.activeDrawColor === c.id ? ' active' : ''}`;
        dotBtn.setAttribute('aria-label', c.name);
        dotBtn.addEventListener('click', () => {
          this.activeDrawColor = c.id;
          soundEngine.tap();
          this.renderBoard();
          rerender();
        });
        dots.appendChild(dotBtn);
      }
      inkRow.appendChild(dots);

      const clrJointBtn = document.createElement('button');
      clrJointBtn.type = 'button';
      clrJointBtn.className = 'wb-mini-btn';
      clrJointBtn.textContent = '清空边角';
      clrJointBtn.disabled = Object.keys(this.session.jointNotes).length === 0;
      clrJointBtn.addEventListener('click', () => {
        this.clearAllJointNotes();
        rerender();
      });
      inkRow.appendChild(clrJointBtn);
      body.appendChild(inkRow);
    }

    const pad = document.createElement('div');
    pad.className = `tile-pad-3x3 pad-max-${maxD}`;
    for (let d = 1; d <= maxD; d++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tile-num-key cand-style';
      btn.innerHTML = `<span class="tnk-d">${formatSymbol(d)}</span>`;
      btn.addEventListener('click', () => {
        if (isJointActive) {
          if (this.activeJointKey) {
            this.handleDigitAction(d);
          } else {
            this.modals.toast('请先点击棋盘格边中点或四角交点展开输入框', 'info', 1600);
          }
        } else {
          this.handleDigitAction(d, this.candPadKind === 'corner' ? 'corner' : 'center');
        }
      });
      pad.appendChild(btn);
    }
    body.appendChild(pad);
  }

  private buildHighlightTile(
    body: HTMLElement,
    maxD: number,
    rerender: () => void
  ): void {
    const grid = document.createElement('div');
    grid.className = `tile-pad-3x3 compact-hl pad-max-${maxD}`;
    for (let d = 1; d <= maxD; d++) {
      const on = this.highlightedDigits.has(d);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hl-digit-btn${on ? ' active' : ''}`;
      btn.textContent = formatSymbol(d);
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

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'wb-mini-btn full-w';
    clearBtn.textContent = '✕ 清除高亮';
    clearBtn.disabled = this.highlightedDigits.size === 0;
    clearBtn.addEventListener('click', () => {
      this.highlightedDigits.clear();
      soundEngine.erase();
      this.renderBoard();
      rerender();
    });
    body.appendChild(clearBtn);
  }

  private buildCellColorTile(
    body: HTMLElement,
    rerender: () => void,
    onCloseModal?: () => void
  ): void {
    const modeSeg = document.createElement('div');
    modeSeg.className = 'tile-seg-2';
    modeSeg.innerHTML = `
      <button type="button" class="tile-seg-btn${!this.multiColorMode ? ' active' : ''}" data-cmode="single">单色</button>
      <button type="button" class="tile-seg-btn${this.multiColorMode ? ' active' : ''}" data-cmode="multi">叠色</button>
    `;
    modeSeg.querySelectorAll('.tile-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.multiColorMode = (btn as HTMLElement).dataset.cmode === 'multi';
        soundEngine.tap();
        rerender();
      });
    });
    body.appendChild(modeSeg);

    const grid = document.createElement('div');
    grid.className = 'swatch-grid-3x3';
    for (const sw of CELL_SWATCHES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cell-swatch swatch-${sw.id}${this.activeCellColor === sw.id ? ' active' : ''}`;
      btn.setAttribute('aria-label', sw.name);
      btn.addEventListener('click', () => {
        this.activeCellColor = sw.id;
        const targets = this.getInputTargets();
        if (targets.length > 0) this.applyBatchColor(targets, sw.id);
        rerender();
      });
      grid.appendChild(btn);
    }
    body.appendChild(grid);

    const actions = document.createElement('div');
    actions.className = 'tile-action-bar';
    actions.innerHTML = `
      <button type="button" class="wb-chip-toggle${this.entryMode === 'color' ? ' active' : ''}" id="col-brush">画笔</button>
      <button type="button" class="wb-mini-btn" id="col-clr-sel">清格</button>
      <button type="button" class="wb-mini-btn" id="col-clr-all">清全</button>
    `;
    actions.querySelector('#col-brush')?.addEventListener('click', () => {
      const activating = this.entryMode !== 'color';
      this.setEntryMode(activating ? 'color' : 'value');
      if (activating && onCloseModal) onCloseModal();
      else rerender();
    });
    actions.querySelector('#col-clr-sel')?.addEventListener('click', () => {
      this.clearCellColors('selected');
      rerender();
    });
    actions.querySelector('#col-clr-all')?.addEventListener('click', () => {
      this.clearCellColors('all');
      rerender();
    });
    body.appendChild(actions);
  }

  private buildQuickMarksTile(body: HTMLElement, rerender: () => void): void {
    const grid = document.createElement('div');
    grid.className = 'marks-grid-3x2';
    for (const m of QUICK_MARKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mark-btn ink-text-${this.activeMarkColor}`;
      btn.innerHTML = `<span class="mk-sym">${m.icon}</span>`;
      btn.setAttribute('aria-label', m.label);
      btn.addEventListener('click', () => {
        this.stampQuickMark(m.id);
        rerender();
      });
      grid.appendChild(btn);
    }
    body.appendChild(grid);

    const inkRow = document.createElement('div');
    inkRow.className = 'ink-bar centered';
    const lbl = document.createElement('span');
    lbl.className = 'ink-bar-lbl';
    lbl.textContent = '颜色';
    inkRow.appendChild(lbl);
    const dots = document.createElement('div');
    dots.className = 'ink-dots';
    for (const c of INK_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ink-dot sm ink-${c.id}${this.activeMarkColor === c.id ? ' active' : ''}`;
      btn.setAttribute('aria-label', c.name);
      btn.addEventListener('click', () => {
        this.activeMarkColor = c.id;
        soundEngine.tap();
        rerender();
      });
      dots.appendChild(btn);
    }
    inkRow.appendChild(dots);
    body.appendChild(inkRow);

    const actions = document.createElement('div');
    actions.className = 'tile-action-bar cols-2';
    const clrSel = document.createElement('button');
    clrSel.type = 'button';
    clrSel.className = 'wb-mini-btn';
    clrSel.textContent = '清本格';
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
    body.appendChild(actions);
  }

  private buildDrawingTile(
    body: HTMLElement,
    rerender: () => void,
    onCloseModal?: () => void
  ): void {
    const toolsRow = document.createElement('div');
    toolsRow.className = 'draw-tool-grid compact';
    for (const t of DRAW_TOOLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `draw-tool-btn${this.activeDrawTool === t.id ? ' active' : ''}`;
      btn.innerHTML = `<span class="dt-ico">${t.icon}</span><span class="dt-lbl">${t.label}</span>`;
      btn.addEventListener('click', () => {
        const activating = this.activeDrawTool !== t.id;
        this.setDrawTool(t.id);
        if (activating && onCloseModal) onCloseModal();
        else rerender();
      });
      toolsRow.appendChild(btn);
    }
    body.appendChild(toolsRow);

    const inkRow = document.createElement('div');
    inkRow.className = 'ink-bar';
    const dots = document.createElement('div');
    dots.className = 'ink-dots';
    for (const c of INK_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ink-dot sm ink-${c.id}${this.activeDrawColor === c.id ? ' active' : ''}`;
      btn.setAttribute('aria-label', c.name);
      btn.addEventListener('click', () => {
        this.activeDrawColor = c.id;
        soundEngine.tap();
        this.renderBoard();
        rerender();
      });
      dots.appendChild(btn);
    }
    inkRow.appendChild(dots);

    const actions = document.createElement('div');
    actions.className = 'wb-sub-actions';
    if (this.activeDrawTool) {
      const exitBtn = document.createElement('button');
      exitBtn.type = 'button';
      exitBtn.className = 'wb-mini-btn active';
      exitBtn.textContent = '退出';
      exitBtn.addEventListener('click', () => {
        this.setDrawTool(null);
        rerender();
      });
      actions.appendChild(exitBtn);
    }
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'wb-mini-btn';
    clearBtn.textContent = '清空';
    clearBtn.disabled = this.session.links.length === 0 && this.session.edgeWalls.length === 0;
    clearBtn.addEventListener('click', () => {
      this.clearAllDrawingAnnotations();
      rerender();
    });
    actions.appendChild(clearBtn);
    inkRow.appendChild(actions);
    body.appendChild(inkRow);
  }

  /**
   * Pure board-selection calculator + optional manual combination lookup (凑数拆分):
   * Shows ONLY selected board cells' live Sum + custom-minuend Difference, plus an optional manual combo list (never auto-fills!).
   */
  private buildCalcTile(body: HTMLElement): void {
    const { values, puzzle } = this.session;
    const maxD = getPuzzleMaxDigit(puzzle);

    const refCells =
      this.pinnedCells.size > 0
        ? Array.from(this.pinnedCells)
        : this.focusedCell >= 0
          ? [this.focusedCell]
          : [];

    let filledSum = 0;
    let filledCount = 0;
    for (const c of refCells) {
      const v = values[c];
      if (v > 0) {
        filledSum += v;
        filledCount++;
      }
    }
    const emptySelected = Math.max(0, refCells.length - filledCount);

    const computeDiffText = (raw: string): { text: string; tone: string } => {
      const trimmed = raw.trim();
      if (!trimmed) return { text: '—', tone: '' };
      const num = Number(trimmed);
      if (!Number.isFinite(num)) return { text: '—', tone: '' };
      const diff = num - filledSum;
      return {
        text: String(diff),
        tone: diff < 0 ? ' warn' : diff === 0 ? ' ok' : '',
      };
    };

    const initialDiff = computeDiffText(this.calcMinuend);
    const defaultComboCount =
      this.calcComboCount ||
      (emptySelected >= 2 && emptySelected <= maxD ? String(emptySelected) : '2');
    const defaultComboSum =
      this.calcComboSum ||
      (this.calcMinuend.trim() && Number.isFinite(Number(this.calcMinuend))
        ? String(Math.max(0, Number(this.calcMinuend) - filledSum))
        : '');

    body.innerHTML = `
      <div class="calc-simple-wrap">
        <div class="calc-sum-line">
          <span class="calc-sel-meta">选中 <strong>${refCells.length}</strong> 格（已填 ${filledCount} 格）</span>
          <span class="calc-sum-pill">求和 <strong class="calc-accent">${filledSum}</strong></span>
        </div>
        <div class="calc-diff-line">
          <span class="calc-diff-lbl">差值</span>
          <input type="text" inputmode="numeric" maxlength="4" class="calc-minuend-input" id="calc-minuend-inp" placeholder="输入数" value="${this.calcMinuend}" />
          <span class="calc-op">− <strong>${filledSum}</strong> =</span>
          <strong class="calc-accent calc-diff-res${initialDiff.tone}" id="calc-diff-res">${initialDiff.text}</strong>
          <button type="button" class="calc-combo-toggle${this.calcComboOpen ? ' active' : ''}" id="calc-combo-toggle">
            凑数拆分 <span>${this.calcComboOpen ? '▴' : '▾'}</span>
          </button>
        </div>
      </div>
      <div class="calc-combo-box${this.calcComboOpen ? ' open' : ''}" id="calc-combo-box">
        <div class="calc-combo-inputs">
          <label class="cci-item">
            <span>几格</span>
            <input type="text" inputmode="numeric" maxlength="2" class="calc-mini-inp" id="calc-c-cnt" placeholder="2" value="${defaultComboCount}" />
          </label>
          <label class="cci-item">
            <span>凑成</span>
            <input type="text" inputmode="numeric" maxlength="3" class="calc-mini-inp" id="calc-c-sum" placeholder="如 13" value="${defaultComboSum}" />
          </label>
          <span class="cci-hint">点组合可划掉排除</span>
        </div>
        <div class="calc-combo-list" id="calc-combo-list"></div>
      </div>
    `;

    const inp = body.querySelector('#calc-minuend-inp') as HTMLInputElement | null;
    const resEl = body.querySelector('#calc-diff-res') as HTMLElement | null;
    const comboToggle = body.querySelector('#calc-combo-toggle') as HTMLButtonElement | null;
    const comboBox = body.querySelector('#calc-combo-box') as HTMLElement | null;
    const cntInp = body.querySelector('#calc-c-cnt') as HTMLInputElement | null;
    const sumInp = body.querySelector('#calc-c-sum') as HTMLInputElement | null;
    const listEl = body.querySelector('#calc-combo-list') as HTMLElement | null;

    const renderComboList = (): void => {
      if (!listEl) return;
      const cVal = Number(cntInp?.value.trim() || 0);
      const sVal = Number(sumInp?.value.trim() || 0);
      if (!Number.isInteger(cVal) || cVal < 1 || cVal > Math.min(9, maxD) || !Number.isInteger(sVal) || sVal < 1) {
        listEl.innerHTML = '<span class="cci-empty">输入格数（1~9）与目标和，自动列出不重复组合</span>';
        return;
      }
      const combos = getKillerCombinations(cVal, sVal, Math.min(9, maxD));
      if (combos.length === 0) {
        listEl.innerHTML = `<span class="cci-empty">无合法不重复组合（${cVal} 格凑 ${sVal}）</span>`;
        return;
      }
      listEl.innerHTML = '';
      if (combos.length === 1) {
        const badge = document.createElement('span');
        badge.className = 'cci-unique-tag';
        badge.textContent = '唯一';
        listEl.appendChild(badge);
      }
      for (const combo of combos) {
        const label = combo.join('+');
        const key = `${cVal}:${sVal}:${label}`;
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `combo-pill sm${this.calcComboStruck.has(key) ? ' eliminated' : ''}`;
        pill.textContent = label;
        pill.addEventListener('click', () => {
          if (this.calcComboStruck.has(key)) this.calcComboStruck.delete(key);
          else this.calcComboStruck.add(key);
          soundEngine.tap();
          renderComboList();
        });
        listEl.appendChild(pill);
      }
    };

    inp?.addEventListener('input', () => {
      const cleaned = inp.value.replace(/[^\d-]/g, '').slice(0, 4);
      if (inp.value !== cleaned) inp.value = cleaned;
      this.calcMinuend = cleaned;
      if (resEl) {
        const next = computeDiffText(cleaned);
        resEl.textContent = next.text;
        resEl.className = `calc-accent calc-diff-res${next.tone}`;
      }
      if (!this.calcComboSum && sumInp && cleaned.trim() && Number.isFinite(Number(cleaned))) {
        const rem = Number(cleaned) - filledSum;
        sumInp.value = rem > 0 ? String(rem) : '';
        if (this.calcComboOpen) renderComboList();
      }
    });

    comboToggle?.addEventListener('click', () => {
      this.calcComboOpen = !this.calcComboOpen;
      comboToggle.classList.toggle('active', this.calcComboOpen);
      const caret = comboToggle.querySelector('span:last-child');
      if (caret) caret.textContent = this.calcComboOpen ? '▴' : '▾';
      comboBox?.classList.toggle('open', this.calcComboOpen);
      soundEngine.tap();
      if (this.calcComboOpen) renderComboList();
    });

    cntInp?.addEventListener('input', () => {
      const cleaned = cntInp.value.replace(/[^\d]/g, '').slice(0, 2);
      if (cntInp.value !== cleaned) cntInp.value = cleaned;
      this.calcComboCount = cleaned;
      renderComboList();
    });

    sumInp?.addEventListener('input', () => {
      const cleaned = sumInp.value.replace(/[^\d]/g, '').slice(0, 3);
      if (sumInp.value !== cleaned) sumInp.value = cleaned;
      this.calcComboSum = cleaned;
      renderComboList();
    });

    if (this.calcComboOpen) renderComboList();
  }

  private renderWorkbench(): void {
    this.buildWorkbenchPanels(this.rightWorkbenchEl, false);
    this.renderLandscapeControls();
  }

  /**
   * Compact Landscape Mobile Console:
   * Zero duplicate mode-switch icons between far-right vertical rail and keypad panel!
   * Rail: 变体 | 键盘 | 高亮 | 标线 | 计算 | 设置 (with safe-area bottom inset)
   * Keypad panel: unified 4 input modes (数字 | 候选 | 边角 | 涂色) + quick tool ops
   */
  private renderLandscapeControls(): void {
    if (!this.landscapePanelEl || !this.landscapeRailEl) return;
    const maxD = getPuzzleMaxDigit(this.session.puzzle);
    const canUndo = this.session.undoStack.length > 0;
    const canRedo = this.session.redoStack.length > 0;
    const vMeta = VARIANT_MAP[this.session.puzzle.variant];

    // 1. Far-Right Vertical Icon Rail (7 clean, non-redundant top-level tools including 符号)
    const railItems: Array<{ id: LandscapeTabId; icon: string; label: string }> = [
      { id: 'keypad', icon: iconSvg('keypad'), label: '键盘' },
      { id: 'marks', icon: iconSvg('marks'), label: '符号' },
      { id: 'highlight', icon: iconSvg('highlight'), label: '高亮' },
      { id: 'drawing', icon: iconSvg('drawing'), label: '标线' },
      { id: 'calc45', icon: iconSvg('calc'), label: '计算' },
    ];

    this.landscapeRailEl.innerHTML = '';

    const varBtn = document.createElement('button');
    varBtn.type = 'button';
    varBtn.className = 'lrail-btn lrail-meta';
    varBtn.innerHTML = `<span class="lrb-ico">${iconSvg('menu')}</span><span class="lrb-lbl">变体</span>`;
    varBtn.addEventListener('click', () => this.openVariantDrawerModal());
    this.landscapeRailEl.appendChild(varBtn);

    for (const item of railItems) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lrail-btn${this.landscapeTab === item.id ? ' active' : ''}`;
      btn.innerHTML = `<span class="lrb-ico">${item.icon}</span><span class="lrb-lbl">${item.label}</span>`;
      btn.addEventListener('click', () => {
        this.landscapeTab = item.id;
        soundEngine.tap();
        this.renderLandscapeControls();
      });
      this.landscapeRailEl.appendChild(btn);
    }

    const setBtn = document.createElement('button');
    setBtn.type = 'button';
    setBtn.className = 'lrail-btn lrail-meta';
    setBtn.innerHTML = `<span class="lrb-ico">${iconSvg('settings')}</span><span class="lrb-lbl">设置</span>`;
    setBtn.addEventListener('click', () => this.openSettingsModal());
    this.landscapeRailEl.appendChild(setBtn);

    // 2. Compact Landscape Active Panel
    this.landscapePanelEl.innerHTML = '';

    const fsSupported = isFullscreenSupported();
    const fsActive = fsSupported && isFullscreen();
    const head = document.createElement('div');
    head.className = 'lpanel-head';
    head.innerHTML = `
      <span class="lph-left">
        <button type="button" class="lph-pause lph-home" id="lp-home" aria-label="返回主页">${iconSvg('home')}</button>
        <button type="button" class="lph-pause lph-levels" id="lp-levels" aria-label="返回选关">${iconSvg('keypad')}</button>
        <span class="lph-title">${vMeta.shortName} · ${safeDiffName(this.session.puzzle.difficulty)}</span>
      </span>
      <span class="lph-right">
        <span class="lph-timer">${formatDuration(this.session.elapsedSeconds)}</span>
        <button type="button" class="lph-pause" id="lp-pause" aria-label="暂停或继续">${iconSvg(this.paused ? 'play' : 'pause')}</button>
        <button type="button" class="lph-pause${fsActive ? ' active' : ''}" id="lp-fs" aria-label="${fsActive ? '退出全屏' : '进入全屏'}">${iconSvg(fsActive ? 'exitFullscreen' : 'fullscreen')}</button>
      </span>
    `;
    head.querySelector('#lp-home')?.addEventListener('click', () => this.enterHomeScreen('landing'));
    head.querySelector('#lp-levels')?.addEventListener('click', () => this.enterHomeScreen('levels'));
    head.querySelector('#lp-pause')?.addEventListener('click', () => this.togglePause());
    head.querySelector('#lp-fs')?.addEventListener('click', () => void this.handleFullscreenToggle());
    this.landscapePanelEl.appendChild(head);

    const ops = document.createElement('div');
    ops.className = 'lpanel-ops';
    ops.innerHTML = `
      <button type="button" class="lpop-btn" id="lp-undo" aria-label="撤销" ${canUndo ? '' : 'disabled'}>${iconSvg('undo')}</button>
      <button type="button" class="lpop-btn" id="lp-redo" aria-label="重做" ${canRedo ? '' : 'disabled'}>${iconSvg('redo')}</button>
      <button type="button" class="lpop-btn" id="lp-erase" aria-label="擦除">${iconSvg('erase')}</button>
      <button type="button" class="lpop-btn" id="lp-rule" aria-label="玩法规则">${iconSvg('help')}</button>
      <button type="button" class="lpop-btn" id="lp-assist" aria-label="辅助功能">${iconSvg('assist')}</button>
    `;
    ops.querySelector('#lp-undo')?.addEventListener('click', () => this.undo());
    ops.querySelector('#lp-redo')?.addEventListener('click', () => this.redo());
    ops.querySelector('#lp-erase')?.addEventListener('click', () => this.eraseSelected());
    ops.querySelector('#lp-rule')?.addEventListener('click', () => this.openRuleModal());
    ops.querySelector('#lp-assist')?.addEventListener('click', () => this.openAssistModal());
    this.landscapePanelEl.appendChild(ops);

    const body = document.createElement('div');
    body.className = 'lpanel-body';
    const rerender = () => this.renderLandscapeControls();
    if (this.landscapeTab === 'keypad') {
      this.buildLandscapeDigitPad(body, maxD, rerender);
    } else if (this.landscapeTab === 'marks') {
      this.buildQuickMarksTile(body, rerender);
    } else if (this.landscapeTab === 'highlight') {
      this.buildHighlightTile(body, maxD, rerender);
    } else if (this.landscapeTab === 'drawing') {
      this.buildDrawingTile(body, rerender);
    } else {
      this.buildCalcTile(body);
    }
    this.landscapePanelEl.appendChild(body);
  }

  /**
   * Unified 1-tap 4-mode keypad for Mobile Landscape (数字 | 候选 | 边角 | 涂色)
   * Matches portrait's exact input mode model with zero duplicate icons on the right rail.
   */
  private buildLandscapeDigitPad(body: HTMLElement, maxD: number, rerender: () => void): void {
    if (this.candPadKind === 'corner') this.candPadKind = 'center';
    const activeKey: 'value' | 'center' | 'joint' | 'color' =
      this.activeDrawTool === 'joint-note'
        ? 'joint'
        : this.landscapeInputMode === 'color' || this.entryMode === 'color'
          ? 'color'
          : this.landscapeInputMode === 'center'
            ? 'center'
            : 'value';

    const seg = document.createElement('div');
    seg.className = 'tile-seg-4 lp-mode-seg';
    seg.innerHTML = `
      <button type="button" class="tile-seg-btn${activeKey === 'value' ? ' active' : ''}" data-m="value">数字</button>
      <button type="button" class="tile-seg-btn${activeKey === 'center' ? ' active' : ''}" data-m="center">候选</button>
      <button type="button" class="tile-seg-btn${activeKey === 'joint' ? ' active' : ''}" data-m="joint">边角</button>
      <button type="button" class="tile-seg-btn${activeKey === 'color' ? ' active' : ''}" data-m="color">涂色</button>
    `;
    seg.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = (btn as HTMLElement).dataset.m as 'value' | 'center' | 'joint' | 'color';
        this.landscapeInputMode = m;
        if (m === 'joint') {
          this.candPadKind = 'joint';
          if (this.activeDrawTool !== 'joint-note') this.setDrawTool('joint-note');
          else {
            soundEngine.tap();
            rerender();
          }
        } else {
          if (this.activeDrawTool === 'joint-note') this.setDrawTool(null);
          if (m === 'color') {
            this.setEntryMode('color');
          } else if (m === 'center') {
            this.candPadKind = 'center';
            this.setEntryMode('center');
          } else {
            this.setEntryMode('value');
          }
        }
      });
    });
    body.appendChild(seg);

    if (activeKey === 'value') {
      this.buildValuePadTile(body, maxD);
      return;
    }

    if (activeKey === 'color') {
      this.buildCellColorTile(body, rerender);
      return;
    }

    if (activeKey === 'joint') {
      const inkRow = document.createElement('div');
      inkRow.className = 'ink-bar';
      const dots = document.createElement('div');
      dots.className = 'ink-dots';
      for (const c of INK_COLORS) {
        const dotBtn = document.createElement('button');
        dotBtn.type = 'button';
        dotBtn.className = `ink-dot sm ink-${c.id}${this.activeDrawColor === c.id ? ' active' : ''}`;
        dotBtn.setAttribute('aria-label', c.name);
        dotBtn.addEventListener('click', () => {
          this.activeDrawColor = c.id;
          soundEngine.tap();
          this.renderBoard();
          rerender();
        });
        dots.appendChild(dotBtn);
      }
      inkRow.appendChild(dots);
      const clrBtn = document.createElement('button');
      clrBtn.type = 'button';
      clrBtn.className = 'wb-mini-btn';
      clrBtn.textContent = '清空边角';
      clrBtn.disabled = Object.keys(this.session.jointNotes).length === 0;
      clrBtn.addEventListener('click', () => {
        this.clearAllJointNotes();
        rerender();
      });
      inkRow.appendChild(clrBtn);
      body.appendChild(inkRow);
    }

    const pad = document.createElement('div');
    pad.className = `tile-pad-3x3 pad-max-${maxD}`;
    for (let d = 1; d <= maxD; d++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tile-num-key cand-style';
      btn.innerHTML = `<span class="tnk-d">${formatSymbol(d)}</span>`;
      btn.addEventListener('click', () => {
        if (activeKey === 'joint') {
          if (this.activeJointKey) this.handleDigitAction(d);
          else this.modals.toast('请先轻点棋盘格边中点或四角交点展开输入框', 'info', 1600);
        } else {
          this.handleDigitAction(d, 'center');
        }
      });
      pad.appendChild(btn);
    }
    body.appendChild(pad);
  }

  private renderMobileDock(): void {
    const coreModes: Array<{ id: 'value' | 'center'; label: string }> = [
      { id: 'value', label: '数字' },
      { id: 'center', label: '候选' },
    ];
    const jointOn = this.activeDrawTool === 'joint-note';
    const hasManyTabs = this.pinnedMobileTools.length > 2;
    this.modeSwitchMobileEl.innerHTML = '';
    this.modeSwitchMobileEl.classList.toggle('is-scrollable', hasManyTabs);

    for (const m of coreModes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active =
        this.activeMobileExtraTool === null &&
        !this.mobileHighlightMode &&
        !jointOn &&
        this.entryMode === m.id;
      btn.className = `mode-tab${active ? ' active' : ''}`;
      btn.textContent = m.label;
      btn.addEventListener('click', () => {
        this.activeMobileExtraTool = null;
        this.mobileHighlightMode = false;
        this.landscapeInputMode = m.id;
        this.setEntryMode(m.id);
      });
      this.modeSwitchMobileEl.appendChild(btn);
    }

    for (const toolId of this.pinnedMobileTools) {
      const meta = MOBILE_EXTRA_TOOLS.find((t) => t.id === toolId);
      if (!meta) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      const active =
        toolId === 'joint'
          ? this.activeMobileExtraTool === null && !this.mobileHighlightMode && jointOn
          : toolId === 'color'
            ? this.activeMobileExtraTool === null && !this.mobileHighlightMode && !jointOn && this.entryMode === 'color'
            : this.activeMobileExtraTool === toolId;
      btn.className = `mode-tab is-pinned-extra${active ? ' active' : ''}`;
      btn.textContent = meta.label;
      btn.addEventListener('click', () => this.activateMobileExtraTool(toolId));
      this.modeSwitchMobileEl.appendChild(btn);
    }

    const canUndo = this.session.undoStack.length > 0;
    const canRedo = this.session.redoStack.length > 0;
    this.mobileUndoBtnEl.disabled = !canUndo;
    this.mobileRedoBtnEl.disabled = !canRedo;
    this.mobileToolboxBtnEl.classList.toggle(
      'active',
      this.activeMobileExtraTool !== null && this.activeMobileExtraTool !== 'highlight'
    );

    const maxD = getPuzzleMaxDigit(this.session.puzzle);
    this.numpadMobileEl.innerHTML = '';
    this.numpadMobileEl.dataset.size = String(maxD);

    // Non-blocking inline tool panels swap cleanly into the fixed-height keypad slot (0px board jump!)
    if (this.activeMobileExtraTool === null && this.entryMode === 'color' && this.activeDrawTool !== 'joint-note') {
      this.numpadMobileEl.classList.remove('is-hl-mode');
      this.numpadMobileEl.classList.add('is-inline-tool');
      this.renderMobileInlineColor(this.numpadMobileEl);
      return;
    }
    if (this.activeMobileExtraTool === 'marks') {
      this.numpadMobileEl.classList.remove('is-hl-mode');
      this.numpadMobileEl.classList.add('is-inline-tool');
      this.renderMobileInlineMarks(this.numpadMobileEl);
      return;
    }
    if (this.activeMobileExtraTool === 'draw') {
      this.numpadMobileEl.classList.remove('is-hl-mode');
      this.numpadMobileEl.classList.add('is-inline-tool');
      this.renderMobileInlineDraw(this.numpadMobileEl);
      return;
    }
    if (this.activeMobileExtraTool === 'calc') {
      this.numpadMobileEl.classList.remove('is-hl-mode');
      this.numpadMobileEl.classList.add('is-inline-tool');
      this.renderMobileInlineCalc(this.numpadMobileEl, maxD);
      return;
    }

    this.numpadMobileEl.classList.remove('is-inline-tool');
    const isHlPad = this.mobileHighlightMode || this.activeMobileExtraTool === 'highlight';
    this.numpadMobileEl.classList.toggle('is-hl-mode', isHlPad);

    const active = this.session.puzzle.activeCells;
    const totalExpectedPerSymbol = this.session.puzzle.subgrids
      ? Math.round(
          (active ? active.filter(Boolean).length : this.session.values.length) / maxD
        )
      : maxD;
    const placed = new Array<number>(maxD + 1).fill(0);
    for (let i = 0; i < this.session.values.length; i++) {
      if (active && !active[i]) continue;
      const v = this.session.values[i];
      if (v >= 1 && v <= maxD) placed[v]++;
    }

    const hideRem = !isHlPad && this.store.preferences.errorCheckMode === 'strict';
    for (let d = 1; d <= maxD; d++) {
      const rem = totalExpectedPerSymbol - placed[d];
      const remCls = rem < 0 ? 'nk-rem rem-over' : rem === 0 ? 'nk-rem rem-zero' : 'nk-rem';
      const isHlOn = this.highlightedDigits.has(d);
      const btn = document.createElement('button');
      btn.type = 'button';
      if (hideRem) {
        btn.className = 'num-key is-strict-key';
        btn.innerHTML = `<span class="nk-digit">${formatSymbol(d)}</span>`;
      } else {
        btn.className = `num-key${
          isHlPad && isHlOn
            ? ' is-hl-on'
            : !isHlPad && rem < 0
              ? ' over-placed'
              : !isHlPad && rem === 0
                ? ' zero-rem'
                : ''
        }`;
        btn.innerHTML = `
          <span class="nk-digit">${formatSymbol(d)}</span>
          <span class="${remCls}">${isHlPad ? (isHlOn ? '已亮' : '高亮') : rem}</span>
        `;
      }
      btn.addEventListener('click', () => {
        if (isHlPad) {
          if (this.highlightedDigits.has(d)) this.highlightedDigits.delete(d);
          else this.highlightedDigits.add(d);
          soundEngine.tap();
          this.renderBoard();
          this.renderWorkbench();
          this.renderMobileDock();
          this.renderStatusOverlay();
          return;
        }
        if (this.activeDrawTool === 'joint-note' && !this.activeJointKey) {
          this.modals.toast('请先轻点棋盘格边中点或四角交点展开输入框', 'info', 1600);
          return;
        }
        this.handleDigitAction(d);
      });
      this.numpadMobileEl.appendChild(btn);
    }

    // Single Erase / Clear-Highlight key built cleanly into EVERY keypad size (4x4, 6x6, 9x9, 12x12)!
    const eraseKey = document.createElement('button');
    eraseKey.type = 'button';
    eraseKey.className = `num-key erase-key${maxD === 12 ? ' span-2' : ''}`;
    eraseKey.setAttribute('aria-label', isHlPad ? '清除高亮' : '擦除');
    eraseKey.innerHTML = `
      <span class="nk-erase-ico">${iconSvg(isHlPad ? 'close' : 'erase')}</span>
      <span class="nk-rem">${isHlPad ? '清亮' : '擦除'}</span>
    `;
    eraseKey.addEventListener('click', () => {
      if (isHlPad) {
        this.highlightedDigits.clear();
        soundEngine.erase();
        this.renderBoard();
        this.renderWorkbench();
        this.renderMobileDock();
        this.renderStatusOverlay();
        return;
      }
      this.eraseSelected();
    });
    this.numpadMobileEl.appendChild(eraseKey);
  }

  private renderMobileInlineColor(host: HTMLElement): void {
    const wrap = document.createElement('div');
    wrap.className = 'mob-inline-wrap';

    const row1 = document.createElement('div');
    row1.className = 'mob-inline-swatches';
    for (const sw of CELL_SWATCHES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cell-swatch mob-swatch-key swatch-${sw.id}${this.activeCellColor === sw.id ? ' active' : ''}`;
      btn.setAttribute('aria-label', sw.name);
      btn.addEventListener('click', () => {
        this.activeCellColor = sw.id;
        const targets = this.getInputTargets();
        if (targets.length > 0) {
          this.applyBatchColor(targets, sw.id);
        } else {
          soundEngine.tap();
          this.renderMobileDock();
        }
      });
      row1.appendChild(btn);
    }
    wrap.appendChild(row1);

    const row2 = document.createElement('div');
    row2.className = 'mob-inline-ctrl';

    const modeSeg = document.createElement('div');
    modeSeg.className = 'mob-calc-tabs';
    modeSeg.innerHTML = `
      <button type="button" class="mob-calc-tab${!this.multiColorMode ? ' active' : ''}" data-cm="single">单色</button>
      <button type="button" class="mob-calc-tab${this.multiColorMode ? ' active' : ''}" data-cm="multi">叠色</button>
    `;
    modeSeg.querySelectorAll('.mob-calc-tab').forEach((b) => {
      b.addEventListener('click', () => {
        this.multiColorMode = (b as HTMLElement).dataset.cm === 'multi';
        soundEngine.tap();
        this.renderWorkbench();
        this.renderMobileDock();
      });
    });
    row2.appendChild(modeSeg);

    const acts = document.createElement('div');
    acts.className = 'mob-inline-acts';
    const clrSel = document.createElement('button');
    clrSel.type = 'button';
    clrSel.className = 'mob-act-pill';
    clrSel.textContent = '清格';
    clrSel.addEventListener('click', () => {
      this.clearCellColors('selected');
      this.renderMobileDock();
    });
    const clrAll = document.createElement('button');
    clrAll.type = 'button';
    clrAll.className = 'mob-act-pill';
    clrAll.textContent = '清全';
    clrAll.addEventListener('click', () => {
      this.clearCellColors('all');
      this.renderMobileDock();
    });
    acts.appendChild(clrSel);
    acts.appendChild(clrAll);
    row2.appendChild(acts);

    wrap.appendChild(row2);
    host.appendChild(wrap);
  }

  private renderMobileInlineMarks(host: HTMLElement): void {
    const wrap = document.createElement('div');
    wrap.className = 'mob-inline-wrap';

    const row1 = document.createElement('div');
    row1.className = 'mob-inline-symbols';
    for (const m of QUICK_MARKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mob-sym-btn ink-text-${this.activeMarkColor}`;
      btn.setAttribute('aria-label', m.label);
      btn.innerHTML = `<span class="mk-sym">${m.icon}</span>`;
      btn.addEventListener('click', () => {
        this.stampQuickMark(m.id);
        this.renderMobileDock();
      });
      row1.appendChild(btn);
    }
    wrap.appendChild(row1);

    const row2 = document.createElement('div');
    row2.className = 'mob-inline-ctrl';
    const dots = document.createElement('div');
    dots.className = 'ink-dots';
    for (const c of INK_COLORS) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `ink-dot ink-${c.id}${this.activeMarkColor === c.id ? ' active' : ''}`;
      dot.setAttribute('aria-label', c.name);
      dot.addEventListener('click', () => {
        this.activeMarkColor = c.id;
        soundEngine.tap();
        this.renderWorkbench();
        this.renderMobileDock();
      });
      dots.appendChild(dot);
    }
    row2.appendChild(dots);

    const acts = document.createElement('div');
    acts.className = 'mob-inline-acts';
    const clrSel = document.createElement('button');
    clrSel.type = 'button';
    clrSel.className = 'mob-act-pill';
    clrSel.textContent = '清本格';
    clrSel.addEventListener('click', () => {
      this.clearSelectedQuickMarks();
      this.renderMobileDock();
    });
    const clrAll = document.createElement('button');
    clrAll.type = 'button';
    clrAll.className = 'mob-act-pill';
    clrAll.textContent = '清全盘';
    clrAll.disabled = Object.keys(this.session.cellMarks).length === 0;
    clrAll.addEventListener('click', () => {
      this.clearAllQuickMarks();
      this.renderMobileDock();
    });
    acts.appendChild(clrSel);
    acts.appendChild(clrAll);
    row2.appendChild(acts);

    wrap.appendChild(row2);
    host.appendChild(wrap);
  }

  private renderMobileInlineDraw(host: HTMLElement): void {
    const wrap = document.createElement('div');
    wrap.className = 'mob-inline-wrap';

    const row1 = document.createElement('div');
    row1.className = 'mob-inline-draw-row';
    for (const t of DRAW_TOOLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mob-draw-btn${this.activeDrawTool === t.id ? ' active' : ''}`;
      btn.innerHTML = `<span class="dt-ico">${t.icon}</span><span class="dt-lbl">${t.label}</span>`;
      btn.addEventListener('click', () => {
        this.setDrawTool(t.id);
      });
      row1.appendChild(btn);
    }
    wrap.appendChild(row1);

    const row2 = document.createElement('div');
    row2.className = 'mob-inline-ctrl';
    const dots = document.createElement('div');
    dots.className = 'ink-dots';
    for (const c of INK_COLORS) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `ink-dot ink-${c.id}${this.activeDrawColor === c.id ? ' active' : ''}`;
      dot.setAttribute('aria-label', c.name);
      dot.addEventListener('click', () => {
        this.activeDrawColor = c.id;
        soundEngine.tap();
        this.renderBoard();
        this.renderWorkbench();
        this.renderMobileDock();
      });
      dots.appendChild(dot);
    }
    row2.appendChild(dots);

    const acts = document.createElement('div');
    acts.className = 'mob-inline-acts';
    if (this.activeDrawTool && this.activeDrawTool !== 'joint-note') {
      const stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.className = 'mob-act-pill active';
      stopBtn.textContent = '暂停画笔';
      stopBtn.addEventListener('click', () => this.setDrawTool(null));
      acts.appendChild(stopBtn);
    }
    const clrAll = document.createElement('button');
    clrAll.type = 'button';
    clrAll.className = 'mob-act-pill';
    clrAll.textContent = '清空标线';
    clrAll.disabled = this.session.links.length === 0 && this.session.edgeWalls.length === 0;
    clrAll.addEventListener('click', () => {
      this.clearAllDrawingAnnotations();
      this.renderMobileDock();
    });
    acts.appendChild(clrAll);
    row2.appendChild(acts);

    wrap.appendChild(row2);
    host.appendChild(wrap);
  }

  private renderMobileInlineCalc(host: HTMLElement, maxD: number): void {
    const { values } = this.session;
    const refCells =
      this.pinnedCells.size > 0
        ? Array.from(this.pinnedCells)
        : this.focusedCell >= 0
          ? [this.focusedCell]
          : [];
    let filledSum = 0;
    let filledCount = 0;
    for (const c of refCells) {
      const v = values[c];
      if (v > 0) {
        filledSum += v;
        filledCount++;
      }
    }
    const emptySelected = Math.max(0, refCells.length - filledCount);

    const computeDiff = (raw: string): { text: string; tone: string } => {
      const t = raw.trim();
      if (!t) return { text: '—', tone: '' };
      const num = Number(t);
      if (!Number.isFinite(num)) return { text: '—', tone: '' };
      const diff = num - filledSum;
      return { text: String(diff), tone: diff < 0 ? ' warn' : diff === 0 ? ' ok' : '' };
    };
    const initDiff = computeDiff(this.calcMinuend);
    const defCnt =
      this.calcComboCount ||
      (emptySelected >= 2 && emptySelected <= maxD ? String(emptySelected) : '2');
    const defSum =
      this.calcComboSum ||
      (this.calcMinuend.trim() && Number.isFinite(Number(this.calcMinuend))
        ? String(Math.max(0, Number(this.calcMinuend) - filledSum))
        : '');

    const wrap = document.createElement('div');
    wrap.className = 'mob-inline-wrap mob-inline-calc';
    wrap.innerHTML = `
      <div class="mob-calc-top">
        <span class="mob-calc-meta">已选 <strong>${refCells.length}</strong> 格 · 填 <strong>${filledCount}</strong></span>
        <span class="calc-sum-pill sm">求和 <strong class="calc-accent">${filledSum}</strong></span>
        <div class="mob-calc-tabs">
          <button type="button" class="mob-calc-tab${!this.mobileCalcComboTab ? ' active' : ''}" data-ct="diff">差值</button>
          <button type="button" class="mob-calc-tab${this.mobileCalcComboTab ? ' active' : ''}" data-ct="combo">凑数</button>
        </div>
      </div>
      ${
        !this.mobileCalcComboTab
          ? `<div class="mob-calc-diff">
              <span class="calc-diff-lbl">差值</span>
              <input type="text" inputmode="numeric" maxlength="4" class="calc-minuend-input sm" id="m-calc-minuend" placeholder="输入数" value="${this.calcMinuend}" />
              <span class="calc-op">− <strong>${filledSum}</strong> =</span>
              <strong class="calc-accent calc-diff-res${initDiff.tone}" id="m-calc-diff-res">${initDiff.text}</strong>
            </div>`
          : `<div class="mob-calc-combo">
              <input type="text" inputmode="numeric" maxlength="2" class="calc-mini-inp sm" id="m-calc-cnt" placeholder="格" aria-label="格数" value="${defCnt}" />
              <span class="mob-calc-x">格凑</span>
              <input type="text" inputmode="numeric" maxlength="3" class="calc-mini-inp sm" id="m-calc-sum" placeholder="和" aria-label="目标和" value="${defSum}" />
              <div class="mob-calc-pills" id="m-calc-pills"></div>
            </div>`
      }
    `;

    wrap.querySelectorAll('.mob-calc-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mobileCalcComboTab = (btn as HTMLElement).dataset.ct === 'combo';
        soundEngine.tap();
        this.renderMobileDock();
      });
    });

    if (!this.mobileCalcComboTab) {
      const inp = wrap.querySelector('#m-calc-minuend') as HTMLInputElement | null;
      const resEl = wrap.querySelector('#m-calc-diff-res') as HTMLElement | null;
      inp?.addEventListener('input', () => {
        const cleaned = inp.value.replace(/[^\d-]/g, '').slice(0, 4);
        if (inp.value !== cleaned) inp.value = cleaned;
        this.calcMinuend = cleaned;
        if (resEl) {
          const next = computeDiff(cleaned);
          resEl.textContent = next.text;
          resEl.className = `calc-accent calc-diff-res${next.tone}`;
        }
      });
    } else {
      const cntInp = wrap.querySelector('#m-calc-cnt') as HTMLInputElement | null;
      const sumInp = wrap.querySelector('#m-calc-sum') as HTMLInputElement | null;
      const listEl = wrap.querySelector('#m-calc-pills') as HTMLElement | null;
      const renderPills = (): void => {
        if (!listEl) return;
        const cVal = Number(cntInp?.value.trim() || 0);
        const sVal = Number(sumInp?.value.trim() || 0);
        if (!Number.isInteger(cVal) || cVal < 1 || cVal > Math.min(9, maxD) || !Number.isInteger(sVal) || sVal < 1) {
          listEl.innerHTML = '<span class="cci-empty">输格数与和</span>';
          return;
        }
        const combos = getKillerCombinations(cVal, sVal, Math.min(9, maxD));
        if (combos.length === 0) {
          listEl.innerHTML = '<span class="cci-empty">无组合</span>';
          return;
        }
        listEl.innerHTML = '';
        for (const combo of combos) {
          const label = combo.join('+');
          const key = `${cVal}:${sVal}:${label}`;
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = `combo-pill xs${this.calcComboStruck.has(key) ? ' eliminated' : ''}`;
          pill.textContent = label;
          pill.addEventListener('click', () => {
            if (this.calcComboStruck.has(key)) this.calcComboStruck.delete(key);
            else this.calcComboStruck.add(key);
            soundEngine.tap();
            renderPills();
          });
          listEl.appendChild(pill);
        }
      };
      cntInp?.addEventListener('input', () => {
        const cleaned = cntInp.value.replace(/[^\d]/g, '').slice(0, 2);
        if (cntInp.value !== cleaned) cntInp.value = cleaned;
        this.calcComboCount = cleaned;
        renderPills();
      });
      sumInp?.addEventListener('input', () => {
        const cleaned = sumInp.value.replace(/[^\d]/g, '').slice(0, 3);
        if (sumInp.value !== cleaned) sumInp.value = cleaned;
        this.calcComboSum = cleaned;
        renderPills();
      });
      renderPills();
    }

    host.appendChild(wrap);
  }

  // ==================== MODALS ====================

  private openMobileToolboxModal(): void {
    const body = document.createElement('div');
    body.className = 'mobile-dock-customizer';

    let closeModal: () => void = () => {};

    const renderList = (): void => {
      body.innerHTML = '';
      const quickBar = document.createElement('div');
      quickBar.className = 'mdc-quick-row';
      quickBar.innerHTML = `
        <button type="button" class="omni-btn ghost sm" id="mdc-minimal-only" ${this.pinnedMobileTools.length === 0 ? 'disabled' : ''}>仅留数字与候选</button>
        <button type="button" class="omni-btn ghost sm" id="mdc-restore-default">恢复默认</button>
      `;
      quickBar.querySelector('#mdc-minimal-only')?.addEventListener('click', () => {
        this.setPinnedMobileTools([]);
        renderList();
      });
      quickBar.querySelector('#mdc-restore-default')?.addEventListener('click', () => {
        this.setPinnedMobileTools(DEFAULT_PINNED_MOBILE_TOOLS);
        renderList();
      });
      body.appendChild(quickBar);

      for (const tool of MOBILE_EXTRA_TOOLS) {
        const pinned = this.pinnedMobileTools.includes(tool.id);
        const card = document.createElement('div');
        card.className = `mdc-item${pinned ? ' is-pinned' : ''}`;
        card.innerHTML = `
          <div class="mdc-info">
            <span class="mdc-ico">${iconSvg(tool.icon)}</span>
            <div class="mdc-text">
              <div class="mdc-title">${tool.title}</div>
              <div class="mdc-desc">${tool.desc}</div>
            </div>
          </div>
          <div class="mdc-actions">
            <button type="button" class="mdc-pin-btn${pinned ? ' active' : ''}" data-pin="${tool.id}">
              ${pinned ? `${iconSvg('check')}<span>已添加</span>` : '+ 添加到底部'}
            </button>
            <button type="button" class="mdc-use-btn" data-use="${tool.id}">立即使用</button>
          </div>
        `;
        card.querySelector('[data-pin]')?.addEventListener('click', () => {
          this.togglePinMobileTool(tool.id);
          renderList();
        });
        card.querySelector('[data-use]')?.addEventListener('click', () => {
          closeModal();
          this.activateMobileExtraTool(tool.id);
        });
        body.appendChild(card);
      }

      const footNote = document.createElement('p');
      footNote.className = 'mdc-footnote';
      footNote.textContent = '仅「数字 / 候选」固定常驻，其余 6 项均可自由收起或固定到底部栏，点按即原地切换、绝不遮挡棋盘。';
      body.appendChild(footNote);
    };

    closeModal = this.modals.openCustom({
      title: '定制底部工具栏',
      subtitle: '选择需要常驻的推理工具，边看盘面边操作',
      body,
    });
    renderList();
  }

  private openRuleModal(): void {
    const body = renderVariantRuleSheet(this.session.puzzle.variant);
    this.modals.openCustom({ title: '玩法规则图解', body });
  }

  private openVariantDrawerModal(): void {
    const body = document.createElement('div');
    body.className = 'drawer-modal-body';

    const today = getTodayDateString();
    const spec = getDailyChallengeSpec(today);
    const dailyDone = Boolean(this.store.dailyCompleted[today]);

    let selectedVariant = this.session.puzzle.variant;
    let selectedDiff = this.session.puzzle.difficulty;
    const activeCat = VARIANT_MAP[selectedVariant].category;
    const drawerOpenCats = new Set<VariantCategory>([activeCat]);

    const renderDrawer = (): void => {
      const allOpen = VARIANT_CATEGORIES.every((c) => drawerOpenCats.has(c.id));
      body.innerHTML = `
        <button type="button" class="drawer-levels-btn" id="dr-levels-btn">
          <span>${iconSvg('keypad')}<span>返回选关页面</span></span>
          <span class="dr-levels-arrow">全部 40 玩法 →</span>
        </button>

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

        <div class="dd-section-label">
          <span class="drawer-label">选择变体（共 ${VARIANTS.length} 种）</span>
          <button type="button" class="dd-toggle-all-btn" id="dr-toggle-all-cats">${allOpen ? '折叠其余' : '展开全部'}</button>
        </div>
        <div class="drawer-categories" id="dr-variants"></div>

        <div class="drawer-label">选择难度并开新局（当前：${safeDiffName(selectedDiff)}）</div>
        <div class="qp-seg cols-5 drawer-diff" id="dr-diffs"></div>

        <div class="drawer-label">提醒与查错模式（当前：${(ERROR_CHECK_TIER_MAP[this.store.preferences.errorCheckMode] ?? ERROR_CHECK_TIER_MAP.conflict).label}）</div>
        <div class="qp-seg cols-4 dd-err-seg" id="dr-err-seg">
          ${ERROR_CHECK_TIERS.map(
            (t) =>
              `<button type="button" class="qp-seg-btn${this.store.preferences.errorCheckMode === t.id ? ' active' : ''}" data-mode="${t.id}">${t.label}</button>`
          ).join('')}
        </div>
        <div class="dd-mode-desc">${(ERROR_CHECK_TIER_MAP[this.store.preferences.errorCheckMode] ?? ERROR_CHECK_TIER_MAP.conflict).desc}</div>

        <div class="drawer-actions">
          <button type="button" class="omni-btn primary flex-1" id="dr-new">新开一局</button>
          <button type="button" class="omni-btn ghost flex-1" id="dr-restart">重开本盘</button>
        </div>
      `;

      body.querySelector('#dr-levels-btn')?.addEventListener('click', () => {
        close();
        this.enterHomeScreen('levels');
      });

      body.querySelector('#dr-daily')?.addEventListener('click', () => {
        close();
        this.startOrResumeDaily();
      });

      body.querySelector('#dr-toggle-all-cats')?.addEventListener('click', () => {
        drawerOpenCats.clear();
        if (allOpen) drawerOpenCats.add(activeCat);
        else for (const c of VARIANT_CATEGORIES) drawerOpenCats.add(c.id);
        soundEngine.tap();
        renderDrawer();
      });

      const vCatHost = body.querySelector('#dr-variants')!;
      for (const cat of VARIANT_CATEGORIES) {
        const groupVars = VARIANTS.filter((v) => v.category === cat.id);
        const isOpen = drawerOpenCats.has(cat.id);
        const containsActive = !this.isDailyMode && activeCat === cat.id;
        const hasAnySaved = groupVars.some((v) => {
          const saved = this.store.sessions[v.id];
          return Boolean(saved && !saved.completed && hasSessionProgress(saved));
        });

        const sec = document.createElement('div');
        sec.className = `dd-cat-group${isOpen ? ' is-open' : ' is-collapsed'}`;
        sec.innerHTML = `
          <button type="button" class="dd-cat-header${containsActive ? ' has-active' : ''}" aria-expanded="${isOpen}">
            <span class="dd-cat-left">
              <span class="dd-cat-title">${cat.title}</span>
              <span class="dd-cat-count">${groupVars.length}</span>
              ${containsActive ? '<span class="dd-cat-cur">当前</span>' : ''}
              ${hasAnySaved ? '<span class="dd-cat-dot" aria-label="含未完残局"></span>' : ''}
            </span>
            <span class="dd-cat-caret">${isOpen ? '▾' : '▸'}</span>
          </button>
        `;
        sec.querySelector('.dd-cat-header')?.addEventListener('click', () => {
          if (drawerOpenCats.has(cat.id)) drawerOpenCats.delete(cat.id);
          else drawerOpenCats.add(cat.id);
          soundEngine.tap();
          renderDrawer();
        });

        if (isOpen) {
          const vGrid = document.createElement('div');
          vGrid.className = 'drawer-variant-grid';
          for (const v of groupVars) {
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
          sec.appendChild(vGrid);
        }
        vCatHost.appendChild(sec);
      }

      const dRow = body.querySelector('#dr-diffs')!;
      for (const d of DIFFICULTIES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `qp-seg-btn${selectedDiff === d.id ? ' active' : ''}`;
        btn.textContent = d.name;
        btn.addEventListener('click', () => {
          selectedDiff = d.id;
          renderDrawer();
        });
        dRow.appendChild(btn);
      }

      body.querySelectorAll('#dr-err-seg .qp-seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextMode = (btn as HTMLElement).dataset.mode as ErrorCheckMode;
          this.applyErrorCheckModeFromGame(nextMode);
          renderDrawer();
        });
      });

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
          <div class="setting-label">多选框选规则</div>
          <div class="qp-seg" id="st-sel-seg">
            <button type="button" class="qp-seg-btn${(p.selectionMode ?? 'auto') === 'auto' ? ' active' : ''}" data-sel="auto">自动（电脑叠加/手机替换）</button>
            <button type="button" class="qp-seg-btn${p.selectionMode === 'sticky' ? ' active' : ''}" data-sel="sticky">叠加保留</button>
            <button type="button" class="qp-seg-btn${p.selectionMode === 'sudokupad' ? ' active' : ''}" data-sel="sudokupad">自动替换</button>
          </div>
        </div>

        <div class="setting-group">
          <div class="setting-label">进度存档与跨端迁移</div>
          <button type="button" class="omni-btn ghost sm full-w-btn" id="st-open-transfer">⇄ 跨端存档导入 / 导出（OMNI2: / OMNI1: / JSON）</button>
        </div>

        <div class="setting-switches">
          <label class="switch-row">
            <span>显示行列坐标 (A~I / 1~9)</span>
            <input type="checkbox" id="st-rulers" ${p.showRulers ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>显示棋盘四边数字手记框</span>
            <input type="checkbox" id="st-margins" ${p.showMarginNotes ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>大字护眼模式（放大盘面与键盘字号）</span>
            <input type="checkbox" id="st-large" ${p.largeFont ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>温润木石 WebAudio 音效</span>
            <input type="checkbox" id="st-sound" ${p.soundEnabled ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>横竖行列定位框架与变体关联高亮</span>
            <input type="checkbox" id="st-peers" ${p.highlightPeers ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>全局高亮相同数字及对应草稿候选</span>
            <input type="checkbox" id="st-same" ${p.highlightSameDigit ? 'checked' : ''} />
          </label>
          <label class="switch-row">
            <span>右键拖动画布（开启前建议在浏览器鼠标手势中排除本站）</span>
            <input type="checkbox" id="st-right-drag" ${p.allowRightDragPan ? 'checked' : ''} />
          </label>
        </div>

        <div class="setting-footer-note">
          万象数独 · Omni Sudoku ${APP_VERSION} · ${APP_AUTHOR}
        </div>
      `;

      body.querySelectorAll('.theme-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.setTheme((btn as HTMLElement).dataset.theme as ThemeId, true);
          renderSettings();
        });
      });

      body.querySelectorAll('#st-sel-seg .qp-seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const raw = (btn as HTMLElement).dataset.sel;
          const mode = raw === 'sticky' || raw === 'sudokupad' ? raw : 'auto';
          this.store.preferences.selectionMode = mode;
          saveStore(this.store);
          soundEngine.tap();
          this.renderStatusOverlay();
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

      bindChk('#st-rulers', 'showRulers');
      bindChk('#st-margins', 'showMarginNotes');
      bindChk('#st-large', 'largeFont', () => this.applyAppearance());
      bindChk('#st-sound', 'soundEnabled', () => soundEngine.setEnabled(this.store.preferences.soundEnabled));
      bindChk('#st-peers', 'highlightPeers');
      bindChk('#st-same', 'highlightSameDigit');
      bindChk('#st-right-drag', 'allowRightDragPan');
      body.querySelector('#st-open-transfer')?.addEventListener('click', () => {
        this.openSaveTransferModal();
      });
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
                      <th>查错 / 辅助标记</th>
                      <th>日期</th>
                      <th class="rk-act-col">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${list
                      .map((r, i) => {
                        const dt = new Date(r.completedAt);
                        const ds = `${dt.getMonth() + 1}/${dt.getDate()}`;
                        const canReplay = Boolean(r.boardSnap && r.moveLog && r.moveLog.length > 0);
                        const audit = auditRunIntegrity({
                          hintsUsed: r.hintsUsed,
                          peakErrorCheckMode: r.peakErrorCheckMode,
                          usedAutoCandidates: r.usedAutoCandidates,
                          usedBookmarkRestore: r.usedBookmarkRestore,
                        });
                        const pillsHtml = audit.assistBadges
                          .map((b) => `<span class="audit-pill tone-${b.tone}">${b.label}</span>`)
                          .join('');
                        return `<tr>
                          <td class="rk-num">${i + 1}</td>
                          <td>${VARIANT_MAP[r.variant].shortName}${r.dailyDate ? ' ✦' : ''}</td>
                          <td><span class="rk-diff">${safeDiffName(r.difficulty)}</span></td>
                          <td class="rk-time">${formatDuration(r.elapsedSeconds)}</td>
                          <td class="rk-audit-cell">
                            <div class="rk-honor-tag${audit.isPureHardcore ? ' is-pure' : ''}">${audit.honorTag}</div>
                            <div class="rk-audit-badges">${pillsHtml}${r.mistakes > 0 ? `<span class="audit-pill tone-warn">错 ${r.mistakes}</span>` : ''}</div>
                          </td>
                          <td class="rk-date">${ds}</td>
                          <td class="rk-act-col">
                            <div class="rk-act-btns">
                              ${canReplay ? `<button type="button" class="rk-poster-btn rk-replay-btn" data-replay-id="${r.id}">回放</button>` : ''}
                              <button type="button" class="rk-poster-btn" data-rec-id="${r.id}">存图</button>
                            </div>
                          </td>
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
      body.querySelectorAll('.rk-replay-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const recId = (btn as HTMLElement).dataset.replayId;
          const rec = list.find((item) => item.id === recId);
          if (rec && rec.boardSnap && rec.moveLog && rec.moveLog.length > 0) {
            this.openReplayModal({
              variant: rec.variant,
              difficulty: rec.difficulty,
              size: rec.boardSnap.size,
              givens: Array.from(rec.boardSnap.givens, (ch) => (ch === '.' ? -1 : parseSymbolChar(ch))),
              moveLog: rec.moveLog,
              elapsedSeconds: rec.elapsedSeconds,
              onBack: () => this.openLeaderboardModal(),
            });
          }
        });
      });
      body.querySelectorAll('.rk-poster-btn[data-rec-id]').forEach((btn) => {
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
    let saveCode = '';
    const body = document.createElement('div');
    body.className = 'transfer-modal-body';

    body.innerHTML = `
      <div class="transfer-section">
        <div class="ts-title">导出精简存档（活跃残局 + 画链/墙/边角标/涂色 + 四边手记 + Top 50 + 设置）</div>
        <div class="ts-meta" id="tr-export-meta" style="font-size:12px;color:var(--text-muted);margin:-2px 0 6px;">正在压缩生成 OMNI2: 精简存档码…</div>
        <textarea class="omni-textarea" id="tr-export-code" readonly rows="3" placeholder="正在生成存档码…"></textarea>
        <div class="ts-actions">
          <button type="button" class="omni-btn primary sm" id="tr-copy-btn">复制 OMNI2: 存档码</button>
          <button type="button" class="omni-btn ghost sm" id="tr-dl-json-btn">下载 .json 完整备份</button>
        </div>
      </div>

      <div class="transfer-divider"></div>

      <div class="transfer-section">
        <div class="ts-title">导入跨端存档（支持 OMNI2: / 兼容旧版 OMNI1: 存档码或 .json 备份文件）</div>
        <textarea class="omni-textarea" id="tr-import-input" rows="3" placeholder="在此粘贴 OMNI2:... 或旧版 OMNI1:... 单行存档码"></textarea>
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
      subtitle: 'OMNI2 压缩存档码（兼容 OMNI1）· 含 FNV-1a 防篡改校验与跨游戏识别',
      wide: true,
      body,
    });

    const exportTextarea = body.querySelector('#tr-export-code') as HTMLTextAreaElement;
    const exportMeta = body.querySelector('#tr-export-meta') as HTMLElement;
    const copyBtn = body.querySelector('#tr-copy-btn') as HTMLButtonElement;
    const previewBox = body.querySelector('#tr-preview-box') as HTMLElement;

    const exportReadyPromise = exportSaveCode(this.store).then((code) => {
      saveCode = code;
      exportTextarea.value = code;
      const prefix = code.startsWith('OMNI2:') ? 'OMNI2:' : 'OMNI1:';
      copyBtn.textContent = `复制 ${prefix} 存档码`;
      exportMeta.textContent = `已生成精简存档码（共 ${code.length} 字符 · ${prefix === 'OMNI2:' ? 'deflate-raw 压缩' : '兼容模式'}）`;
      return code;
    });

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
        if (this.store.preferences.toolPreset === 'recommended') {
          this.store.preferences.toolPreset = 'expanded';
          for (const id of ALL_TOOL_PANEL_IDS) this.store.preferences.toolPanels[id] = true;
        }
        saveStore(this.store);
        soundEngine.setEnabled(this.store.preferences.soundEnabled);
        this.applyAppearance();
        close();
        this.enterGameScreen();
        this.loadOrStartVariant(
          this.store.preferences.lastVariant,
          this.store.preferences.lastDifficulty,
          false
        );
        soundEngine.chime();
        this.modals.toast('存档已核验并成功导入！', 'success', 2600);
      });
    };

    copyBtn?.addEventListener('click', async () => {
      const code = saveCode || (await exportReadyPromise);
      const prefix = code.startsWith('OMNI2:') ? 'OMNI2:' : 'OMNI1:';
      try {
        await navigator.clipboard.writeText(code);
        this.modals.toast(`已复制 ${prefix} 精简存档码（共 ${code.length} 字符）`, 'success', 2200);
      } catch {
        exportTextarea.select();
        document.execCommand('copy');
        this.modals.toast(`已选中并复制存档码（共 ${code.length} 字符）`, 'success', 2200);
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

    body.querySelector('#tr-verify-code-btn')?.addEventListener('click', async () => {
      const val = (body.querySelector('#tr-import-input') as HTMLTextAreaElement).value;
      showParseResult(await parseSaveCode(val));
    });

    body.querySelector('#tr-file-input')?.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        showParseResult(await parseSaveJson(String(reader.result ?? '')));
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

    const audit = auditRunIntegrity({
      hintsUsed: this.session.hintsUsed,
      peakErrorCheckMode: this.session.peakErrorCheckMode ?? this.store.preferences.errorCheckMode,
      usedAutoCandidates: Boolean(this.session.usedAutoCandidates || this.session.autoCandidatesUsed),
      usedBookmarkRestore: Boolean(this.session.usedBookmarkRestore),
    });

    const extraPills: string[] = [];
    if (this.session.mistakes === 0 && audit.errorCheckTier !== 'off') {
      extraPills.push('<span class="audit-pill tone-pure">零错通关</span>');
    }
    if (puzzle.dailyDate) {
      extraPills.push(`<span class="audit-pill tone-pure">✦ 每日精选 ${puzzle.dailyDate}</span>`);
    }

    const body = document.createElement('div');
    body.className = 'victory-modal-body';
    body.innerHTML = `
      <div class="victory-honor-banner${audit.isPureHardcore ? ' is-pure' : ''}">
        <span class="vhb-mark">${audit.isPureHardcore ? '✦' : '◈'}</span>
        <span class="vhb-text">${audit.honorTag}</span>
      </div>
      <div class="victory-stats-strip">
        <div class="vs-item"><small>变体</small><strong>${vMeta.name}</strong></div>
        <div class="vs-item"><small>难度</small><strong>${diffLabel}级</strong></div>
        <div class="vs-item"><small>用时</small><strong>${formatDuration(this.session.elapsedSeconds)}</strong></div>
        <div class="vs-item"><small>提示 / 错</small><strong>${this.session.hintsUsed} / ${this.session.mistakes}</strong></div>
      </div>
      <div class="victory-badges-row">
        ${audit.assistBadges.map((b) => `<span class="audit-pill tone-${b.tone}">${b.label}</span>`).join('')}
        ${extraPills.join('')}
      </div>
      <p class="victory-note">本局成绩与最高查错/辅助记录已诚实记入「极速榜 Top 50」，如需导出战绩图可在极速榜点击「存图」。</p>
    `;

    const hasReplay = (this.session.moveLog?.length ?? 0) > 0;
    const footer = document.createElement('div');
    footer.className = 'omni-modal-actions victory-actions';
    footer.innerHTML = `
      <button type="button" class="omni-btn ghost" id="vic-close">关闭</button>
      ${hasReplay ? '<button type="button" class="omni-btn ghost" id="vic-replay">▶ 解题回放</button>' : ''}
      <button type="button" class="omni-btn ghost" id="vic-rank">极速榜</button>
      <button type="button" class="omni-btn primary" id="vic-next">新开一局</button>
    `;

    const close = this.modals.openCustom({
      title: '✦ 恭喜通关！',
      subtitle: `${vMeta.name} · ${diffLabel}级 唯一解完美达成`,
      body,
      footer,
    });

    footer.querySelector('#vic-close')?.addEventListener('click', () => close());
    footer.querySelector('#vic-replay')?.addEventListener('click', () => {
      const active = puzzle.activeCells;
      const givensArr = puzzle.givens.map((v, idx) => (active && !active[idx] ? -1 : v));
      this.openReplayModal({
        variant: puzzle.variant,
        difficulty: puzzle.difficulty,
        size: puzzle.size,
        givens: givensArr,
        moveLog: (this.session.moveLog ?? []).slice(),
        elapsedSeconds: this.session.elapsedSeconds,
      });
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

  private openReplayModal(opts: {
    variant: VariantId;
    difficulty: Difficulty;
    size: number;
    givens: number[];
    moveLog: MoveLogEntry[];
    elapsedSeconds: number;
    onBack?: () => void;
  }): void {
    const vMeta = VARIANT_MAP[opts.variant];
    const diffLabel = safeDiffName(opts.difficulty);
    const total = opts.moveLog.length;
    const n = opts.size;
    let step = 0;
    let playing = true;
    let speed: 1 | 4 | 10 = 4;
    let timerId: number | null = null;

    const body = document.createElement('div');
    body.className = 'replay-modal-body';
    body.innerHTML = `
      <div class="replay-board-wrap">
        <div class="replay-board" id="rp-board" data-size="${n}"></div>
      </div>
      <div class="replay-meta-row">
        <span id="rp-step-label">第 0 / ${total} 步</span>
        <span id="rp-time-label">00:00 / ${formatDuration(opts.elapsedSeconds)}</span>
      </div>
      <input type="range" class="replay-scrubber" id="rp-scrubber" min="0" max="${total}" value="0" aria-label="回放进度" />
      <div class="replay-controls">
        <div class="rp-transport">
          <button type="button" class="omni-btn ghost xs" id="rp-start" aria-label="回到开头">⏮</button>
          <button type="button" class="omni-btn ghost xs" id="rp-prev" aria-label="上一步">◀</button>
          <button type="button" class="omni-btn primary xs" id="rp-play">⏸ 暂停</button>
          <button type="button" class="omni-btn ghost xs" id="rp-next" aria-label="下一步">▶</button>
          <button type="button" class="omni-btn ghost xs" id="rp-end" aria-label="跳至终盘">⏭</button>
        </div>
        <div class="rp-speed-seg" id="rp-speed-seg">
          <button type="button" class="wb-preset-btn" data-spd="1">1×</button>
          <button type="button" class="wb-preset-btn active" data-spd="4">4×</button>
          <button type="button" class="wb-preset-btn" data-spd="10">10×</button>
        </div>
      </div>
    `;

    const boardEl = body.querySelector('#rp-board') as HTMLElement;
    boardEl.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    boardEl.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;
    const boxR = vMeta.boxRows;
    const boxC = vMeta.boxCols;
    const cellEls: HTMLElement[] = [];
    for (let i = 0; i < n * n; i++) {
      const cell = document.createElement('div');
      const r = Math.floor(i / n);
      const c = i % n;
      const isVoid = opts.givens[i] === -1;
      cell.className = `rp-cell${isVoid ? ' is-void' : ''}${opts.givens[i] > 0 ? ' is-given' : ''}`;
      if (!isVoid && !vMeta.isComposite) {
        if ((c + 1) % boxC === 0 && c + 1 < n) cell.classList.add('box-r');
        if ((r + 1) % boxR === 0 && r + 1 < n) cell.classList.add('box-b');
      }
      boardEl.appendChild(cell);
      cellEls.push(cell);
    }

    const stepLbl = body.querySelector('#rp-step-label') as HTMLElement;
    const timeLbl = body.querySelector('#rp-time-label') as HTMLElement;
    const scrubber = body.querySelector('#rp-scrubber') as HTMLInputElement;
    const playBtn = body.querySelector('#rp-play') as HTMLButtonElement;

    const renderFrame = (): void => {
      const board = opts.givens.slice();
      let lastCell = -1;
      let curTime = 0;
      for (let k = 0; k < step; k++) {
        const m = opts.moveLog[k];
        if (m.c >= 0 && m.c < board.length && opts.givens[m.c] === 0) {
          board[m.c] = m.v;
          lastCell = m.c;
          curTime = m.t;
        }
      }
      for (let i = 0; i < cellEls.length; i++) {
        const el = cellEls[i];
        if (opts.givens[i] === -1) continue;
        const v = board[i];
        el.textContent = v > 0 ? formatSymbol(v) : '';
        el.classList.toggle('is-user', opts.givens[i] === 0 && v > 0);
        el.classList.toggle('is-active-step', i === lastCell);
      }
      stepLbl.textContent = `第 ${step} / ${total} 步`;
      timeLbl.textContent = `${formatDuration(step === total ? opts.elapsedSeconds : curTime)} / ${formatDuration(opts.elapsedSeconds)}`;
      scrubber.value = String(step);
      playBtn.textContent = playing ? '⏸ 暂停' : step >= total ? '↻ 重播' : '▶ 播放';
    };

    const stopTimer = (): void => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const startTimer = (): void => {
      stopTimer();
      if (!playing || total === 0) return;
      const intervalMs = speed === 1 ? 420 : speed === 4 ? 120 : 45;
      timerId = window.setInterval(() => {
        if (step < total) {
          step++;
          renderFrame();
        } else {
          playing = false;
          stopTimer();
          renderFrame();
        }
      }, intervalMs);
    };

    playBtn.addEventListener('click', () => {
      if (playing) {
        playing = false;
        stopTimer();
      } else {
        if (step >= total) step = 0;
        playing = true;
        startTimer();
      }
      renderFrame();
    });
    body.querySelector('#rp-start')?.addEventListener('click', () => {
      playing = false;
      stopTimer();
      step = 0;
      renderFrame();
    });
    body.querySelector('#rp-prev')?.addEventListener('click', () => {
      playing = false;
      stopTimer();
      if (step > 0) step--;
      renderFrame();
    });
    body.querySelector('#rp-next')?.addEventListener('click', () => {
      playing = false;
      stopTimer();
      if (step < total) step++;
      renderFrame();
    });
    body.querySelector('#rp-end')?.addEventListener('click', () => {
      playing = false;
      stopTimer();
      step = total;
      renderFrame();
    });
    scrubber.addEventListener('input', () => {
      playing = false;
      stopTimer();
      step = Number(scrubber.value);
      renderFrame();
    });
    body.querySelectorAll('#rp-speed-seg .wb-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        speed = Number((btn as HTMLElement).dataset.spd) as 1 | 4 | 10;
        body.querySelectorAll('#rp-speed-seg .wb-preset-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        if (playing) startTimer();
      });
    });

    const footer = document.createElement('div');
    footer.className = 'omni-modal-actions';
    footer.innerHTML = opts.onBack
      ? `<button type="button" class="omni-btn ghost sm" id="rp-back-btn">返回极速榜</button><button type="button" class="omni-btn primary sm" id="rp-done-btn">完成</button>`
      : `<button type="button" class="omni-btn primary sm" id="rp-done-btn">关闭</button>`;

    const close = this.modals.openCustom({
      title: `▶ 解题回放 · ${vMeta.name}`,
      subtitle: `${diffLabel}级 · 共 ${total} 步 · 用时 ${formatDuration(opts.elapsedSeconds)}`,
      body,
      footer,
      onClose: stopTimer,
    });

    footer.querySelector('#rp-back-btn')?.addEventListener('click', () => {
      stopTimer();
      opts.onBack?.();
    });
    footer.querySelector('#rp-done-btn')?.addEventListener('click', () => close());

    renderFrame();
    startTimer();
  }
}
