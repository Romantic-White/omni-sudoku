export type VariantId =
  | 'mini4'
  | 'mini6'
  | 'mega12'
  | 'twin'
  | 'staircase'
  | 'flower'
  | 'sohei'
  | 'samurai'
  | 'classic'
  | 'diagonal'
  | 'jigsaw'
  | 'windoku'
  | 'disjoint'
  | 'antiknight'
  | 'antiking'
  | 'nonconsecutive'
  | 'fortress'
  | 'whisper'
  | 'dutchwhisper'
  | 'nabner'
  | 'renban'
  | 'palindrome'
  | 'between'
  | 'lockout'
  | 'entropic'
  | 'modular'
  | 'thermo'
  | 'arrow'
  | 'kropki'
  | 'fog'
  | 'oddeven'
  | 'greater'
  | 'killer'
  | 'littlekiller'
  | 'regionsum'
  | 'xv'
  | 'quadruple'
  | 'skyscraper'
  | 'sandwich'
  | 'xsum';

export type VariantCategory = 'classic' | 'composite' | 'region' | 'lines' | 'math';

export type GridSize = 4 | 6 | 9 | 12 | 15 | 21;

export type MaxDigit = 4 | 6 | 9 | 12;

export type Difficulty = 'beginner' | 'intermediate' | 'expert' | 'master' | 'grandmaster';

export type ThemeId = 'paper' | 'bamboo' | 'night';

export type ErrorCheckMode = 'strict' | 'off' | 'conflict' | 'solution';

export type SelectionMode = 'auto' | 'sudokupad' | 'sticky';

export type InputDirection = 'cell-first' | 'digit-first';

export type EntryMode = 'value' | 'center' | 'corner' | 'color';

export type ToolPanelId =
  | 'input'
  | 'candidates'
  | 'highlight'
  | 'cellColor'
  | 'marks'
  | 'drawing'
  | 'calc45';

export type ToolPresetMode = 'minimal' | 'recommended' | 'expanded' | 'custom';

export type MarginSide = 'top' | 'bottom' | 'left' | 'right';

export type DrawToolId =
  | 'solid-arrow'
  | 'dashed-arrow'
  | 'solid-link'
  | 'dashed-link'
  | 'edge-wall'
  | 'joint-note';

export type DrawInkColor = 'red' | 'blue' | 'green' | 'amber';

export interface JointNoteItem {
  text: string;
  color: DrawInkColor;
}

export type QuickMarkSymbol = 'circle' | 'cross' | 'box' | 'diamond' | 'slash' | 'star';

export interface SubgridSpec {
  r0: number;
  c0: number;
}

export interface ChainLink {
  kind: 'solid-arrow' | 'dashed-arrow' | 'solid-link' | 'dashed-link';
  from: number;
  to: number;
  color: DrawInkColor;
}

export interface EdgeWall {
  /** Smaller cell index */
  a: number;
  /** Larger orthogonally adjacent cell index */
  b: number;
  color: DrawInkColor;
}

export interface CellMark {
  symbol: QuickMarkSymbol;
  color: DrawInkColor;
}

export interface SkyscraperClues {
  /** Visible building counts looking down each column (0 = hidden) */
  top: number[];
  /** Visible building counts looking up each column (0 = hidden) */
  bottom: number[];
  /** Visible building counts looking right along each row (0 = hidden) */
  left: number[];
  /** Visible building counts looking left along each row (0 = hidden) */
  right: number[];
}

export interface SandwichClues {
  /** Sum strictly between 1 and 9 in each column (-1 = hidden, 0 = adjacent) */
  top: number[];
  /** Sum strictly between 1 and 9 in each row (-1 = hidden, 0 = adjacent) */
  left: number[];
}

export interface KillerCage {
  id: number;
  cells: number[];
  sum: number;
}

export interface KropkiDot {
  /** First cell index (smaller index) */
  a: number;
  /** Second cell index (adjacent orthogonally, larger index) */
  b: number;
  /** 'white' = |a-b| == 1, 'black' = 2x ratio */
  kind: 'white' | 'black';
}

export interface GreaterSign {
  /** First cell index (smaller index) */
  a: number;
  /** Second cell index (adjacent orthogonally, larger index) */
  b: number;
  /** Relation from a to b: 'gt' means val[a] > val[b], 'lt' means val[a] < val[b] */
  rel: 'gt' | 'lt';
}

export interface ArrowSpec {
  /** Bulb cell whose digit equals the sum of stem cells */
  bulb: number;
  /** Ordered stem cells starting adjacent to bulb */
  stem: number[];
}

export interface XvMark {
  /** First cell index (smaller index) */
  a: number;
  /** Second orthogonally adjacent cell index (larger index) */
  b: number;
  /** 'V' means a + b = 5, 'X' means a + b = 10 */
  kind: 'V' | 'X';
}

export interface QuadrupleClue {
  /** Top-left cell row (0..size-2) of the 2x2 quad */
  r: number;
  /** Top-left cell col (0..size-2) of the 2x2 quad */
  c: number;
  /** Required sorted multiset of 2..4 digits appearing among the 4 surrounding cells */
  digits: number[];
}

export interface LittleKillerClue {
  /** Outer edge where clue sits */
  edge: 'top' | 'bottom' | 'left' | 'right';
  /** Slot index along that edge (0..size-1) */
  index: number;
  /** Diagonal step direction pointing inward */
  dr: 1 | -1;
  dc: 1 | -1;
  /** Target sum along the entire diagonal (digits may repeat) */
  sum: number;
  /** Ordered cell indices along that diagonal */
  cells: number[];
}

export interface PuzzleConstraints {
  /** Jigsaw region id (0..8) for each cell (length 81) */
  jigsawRegions?: number[];
  /** Killer cages partitioning all cells */
  killerCages?: KillerCage[];
  /** Odd/Even marks: 0 = none, 1 = odd (circle), 2 = even (square) */
  oddEven?: number[];
  /** Kropki dots between adjacent cells */
  kropkiDots?: KropkiDot[];
  /** Thermometers: ordered arrays of cell indices from bulb to tip (strictly increasing) */
  thermos?: number[][];
  /** Arrows: bulb + stem cells */
  arrows?: ArrowSpec[];
  /** Greater/Less inequality signs between adjacent cells */
  greaterSigns?: GreaterSign[];
  /** Skyscraper outside visibility clues */
  skyscraper?: SkyscraperClues;
  /** Sandwich outside between-1-and-9 sum clues */
  sandwich?: SandwichClues;
  /** German Whispers: ordered paths where adjacent cells differ by >= 5 */
  whispers?: number[][];
  /** Renban: ordered paths containing distinct consecutive digits in any order */
  renbans?: number[][];
  /** Palindrome: ordered paths that read identically forwards & backwards */
  palindromes?: number[][];
  /** XV marks: V (sum 5) and X (sum 10) between adjacent cells */
  xvMarks?: XvMark[];
  /** Quadruple intersection circles listing digits required in surrounding 4 cells */
  quadruples?: QuadrupleClue[];
  /** Little Killer outer diagonal sum clues */
  littleKillers?: LittleKillerClue[];
  /** Dutch Whispers: ordered paths where adjacent cells differ by >= 4 */
  dutchWhispers?: number[][];
  /** Nabner lines: ordered paths where ANY two cells on the line differ by >= 2 */
  nabners?: number[][];
  /** Region Sum Lines: ordered paths whose sum within each visited 3x3 box is equal */
  regionSumLines?: number[][];
  /** Between Lines: interior cells strictly between endpoints (line[0] and line[len-1]) */
  betweenLines?: number[][];
  /** Lockout Lines: endpoints differ by >= 4 and interior cells lie strictly outside endpoints */
  lockoutLines?: number[][];
  /** Entropic Lines: every 3 consecutive cells contain one low {1,2,3}, mid {4,5,6}, high {7,8,9} */
  entropicLines?: number[][];
  /** Modular Lines: every 3 consecutive cells have distinct remainders mod 3 */
  modularLines?: number[][];
  /** X-Sums outer 4-edge clues (sum of first X cells where X is the edge cell) */
  xSums?: SkyscraperClues;
  /** Fortress cells mask (1 = shaded fortress cell > orthogonal plain neighbors, 0 = plain) */
  fortressMask?: number[];
}

export interface PuzzleData {
  id: string;
  variant: VariantId;
  difficulty: Difficulty;
  /** Total grid rows/columns: 4, 6, 9, 12, 15 (twin), 21 (samurai) */
  size: GridSize;
  /** Maximum symbol value (4, 6, 9, 12). Defaults to size for legacy saves */
  maxDigit?: MaxDigit;
  boxRows: 2 | 3;
  boxCols: 2 | 3 | 4;
  /** Optional mask for composite grids (false = void cell) */
  activeCells?: boolean[];
  /** Optional subgrid origins for composite 9x9 grids (twin / samurai) */
  subgrids?: SubgridSpec[];
  /** 0 = empty or void cell, 1..maxDigit = given clue */
  givens: number[];
  /** Complete unique solution (0 for void cells) */
  solution: number[];
  constraints: PuzzleConstraints;
  /** Optional daily date key YYYY-MM-DD */
  dailyDate?: string;
  /** Deterministic PRNG seed used to generate solution & constraints */
  seed?: string | number;
  createdAt: number;
}

export interface MoveLogEntry {
  /** Elapsed solve seconds when move happened */
  t: number;
  /** Cell index */
  c: number;
  /** Placed digit (0 = cleared, 1..maxDigit = value) */
  v: number;
}

export interface BoardSnapshot {
  values: number[];
  /** Bitmask per cell: bit d (1 << d) indicates candidate d */
  centerNotes: number[];
  /** Bitmask per cell: bit d (1 << d) indicates Snyder corner note d */
  cornerNotes: number[];
  /** Legacy/primary single color index 0..9 */
  colors: number[];
  /** 9-bit multi-color surface mask per cell: bit (1 << (colorId - 1)) for colors 1..9 */
  colorMasks?: number[];
  /** Individual candidate color map: "${cellIdx}:${digit}" -> 1..8 */
  candidateColors?: Record<string, number>;
  /** Drawn chains & arrows */
  links?: ChainLink[];
  /** Drawn cell-edge walls */
  edgeWalls?: EdgeWall[];
  /** Edge midpoint & corner intersection tiny note pins keyed by half-grid "gy,gx" */
  jointNotes?: Record<string, JointNoteItem>;
  /** Quick-draw cell marks keyed by cell index */
  cellMarks?: Record<number, CellMark>;
  /** Killer combo strikethrough state: cageId -> array of combo key strings e.g. "1+2+4" */
  killerEliminated?: Record<number, string[]>;
}

export interface BookmarkSnapshot {
  snapshot: BoardSnapshot;
  savedAt: number;
  stepCount: number;
}

export interface LineScratchNote {
  /** Bitmask of player-selected digits (bit d = 1 << d) */
  digitsMask: number;
  /** Lightweight free memo e.g. "B4+E4=11" */
  memo: string;
}

export interface ScratchpadData {
  rows: LineScratchNote[];
  cols: LineScratchNote[];
}

export interface GameSession {
  puzzle: PuzzleData;
  values: number[];
  centerNotes: number[];
  cornerNotes: number[];
  colors: number[];
  /** 9-bit multi-color surface mask per cell (bit 0..8 = color 1..9) */
  colorMasks: number[];
  /** Compact chronological move history for step-by-step solve replay */
  moveLog: MoveLogEntry[];
  /** Individual candidate color map: "${cellIdx}:${digit}" -> 1..8 */
  candidateColors: Record<string, number>;
  /** Drawn chains & arrows between cell centers */
  links: ChainLink[];
  /** Drawn bold walls along edges between adjacent cells */
  edgeWalls: EdgeWall[];
  /** Edge midpoint & corner intersection tiny note pins keyed by half-grid "gy,gx" */
  jointNotes: Record<string, JointNoteItem>;
  /** Translucent quick-draw symbols stamped onto cells */
  cellMarks: Record<number, CellMark>;
  killerEliminated: Record<number, string[]>;
  /** Direct-editable margin notes on all 4 outer sides (length = puzzle.size for non-composite) */
  topNotes: string[];
  bottomNotes: string[];
  leftNotes: string[];
  rightNotes: string[];
  /** Perimeter & concave-slot direct-input scratch notes for composite grids (key = "r,c") */
  edgeScratchNotes: Record<string, string>;
  /** Legacy optional fields kept for backwards-compatible save loading */
  scratchpadText?: string;
  rowNotes?: string[];
  colNotes?: string[];
  scratchpad?: ScratchpadData;
  undoStack: BoardSnapshot[];
  redoStack: BoardSnapshot[];
  bookmark: BookmarkSnapshot | null;
  elapsedSeconds: number;
  mistakes: number;
  hintsUsed: number;
  autoCandidatesUsed: boolean;
  /** Monotonic highest error-check tier ever enabled during this run (off < conflict < solution) */
  peakErrorCheckMode?: ErrorCheckMode;
  /** Permanent flag: true once auto-fill candidates was triggered during this run */
  usedAutoCandidates?: boolean;
  /** Permanent flag: true once bookmark restore was triggered during this run */
  usedBookmarkRestore?: boolean;
  completed: boolean;
  completedAt?: number;
  updatedAt: number;
}

export interface RecordEntry {
  id: string;
  variant: VariantId;
  difficulty: Difficulty;
  elapsedSeconds: number;
  mistakes: number;
  hintsUsed: number;
  errorCheckMode: ErrorCheckMode;
  /** Monotonic peak error-check tier during this run (undefined only on legacy records) */
  peakErrorCheckMode?: ErrorCheckMode;
  usedAutoCandidates?: boolean;
  usedBookmarkRestore?: boolean;
  dailyDate?: string;
  completedAt: number;
  /** Compact optional board snapshot (symbols joined) for rendering mini-board in leaderboard poster & replay */
  boardSnap?: {
    size: GridSize;
    maxDigit?: MaxDigit;
    givens: string;
    solution: string;
  };
  /** Optional chronological move log for step-by-step solve replay */
  moveLog?: MoveLogEntry[];
}

export interface DailyRecord {
  date: string;
  variant: VariantId;
  difficulty: Difficulty;
  elapsedSeconds: number;
  mistakes: number;
  hintsUsed: number;
  completedAt: number;
}

export interface UserPreferences {
  theme: ThemeId;
  largeFont: boolean;
  soundEnabled: boolean;
  errorCheckMode: ErrorCheckMode;
  inputDirection: InputDirection;
  autoCleanNotes: boolean;
  highlightPeers: boolean;
  highlightSameDigit: boolean;
  lastVariant: VariantId;
  lastDifficulty: Difficulty;
  /** Whether outer coordinate rulers are visible (default: false) */
  showRulers: boolean;
  /** Whether 4-side editable margin note boxes are visible (default: true) */
  showMarginNotes: boolean;
  /** Optional: allow right-mouse button drag to pan canvas (default: false to avoid browser mouse gestures) */
  allowRightDragPan?: boolean;
  /** Drag multi-selection mode: 'sudokupad' (single click clears old box) vs 'sticky' (additive drag & re-drag erase) */
  selectionMode?: SelectionMode;
  /** Whether portrait mobile landscape-tip pill was dismissed */
  dismissedLandscapeTip?: boolean;
  /** Active workbench preset ('minimal' | 'recommended' | 'expanded' | 'custom') */
  toolPreset?: ToolPresetMode;
  /** Per-panel collapsed/expanded persistence */
  toolPanels: Record<ToolPanelId, boolean>;
}

export interface PersistedStore {
  app: 'omni-sudoku';
  schemaVersion: 1;
  appVersion: string;
  exportedAt?: number;
  preferences: UserPreferences;
  /** Independent saved game session per variant */
  sessions: Partial<Record<VariantId, GameSession>>;
  /** Dedicated daily session if currently playing today's challenge */
  dailySession: GameSession | null;
  /** Fastest records (up to 50 per variant/difficulty bucket, displayed as Top 50) */
  records: RecordEntry[];
  /** Daily challenge completion history keyed by YYYY-MM-DD */
  dailyCompleted: Record<string, DailyRecord>;
}

export interface HintResult {
  cell: number;
  digit: number;
  technique: string;
  title: string;
  explanation: string;
  /** Cells that form the logical basis / evidence for this deduction */
  evidenceCells: number[];
}

export interface VariantMeta {
  id: VariantId;
  category: VariantCategory;
  name: string;
  shortName: string;
  enName: string;
  size: GridSize;
  maxDigit: MaxDigit;
  boxRows: 2 | 3;
  boxCols: 2 | 3 | 4;
  tag: string;
  ruleSummary: string;
  ruleDetail: string;
  accentIcon: string;
  /** Giant or multi-grid canvas that auto-enables pan/zoom + floating tool window */
  isGiant?: boolean;
  /** Composite multi-subgrid puzzle with void corners */
  isComposite?: boolean;
  /** Variant-tailored recommended workbench tools (all tools remain universally available) */
  recommendedTools: readonly ToolPanelId[];
  /** Concise tip explaining why these tools shine for this variant */
  recommendedNoteTip: string;
}

export interface DifficultyMeta {
  id: Difficulty;
  name: string;
  enName: string;
  badgeColor: string;
}
