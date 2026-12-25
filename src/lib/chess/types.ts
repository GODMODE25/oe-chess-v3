export type Side = "w" | "b";
export type Difficulty = "beginner" | "intermediate" | "advanced" | "expert";
export type Objective = "checkmate" | "promote" | "draw" | "win";
export type LineStatus = "new" | "learning" | "review" | "mastered";
export type Grade = "fail" | "slow" | "good" | "perfect";
export type SyncStatus =
  "offline" | "signed-out" | "signed-in" | "syncing" | "up-to-date" | "conflict" | "error";
export type NavId =
  "home" | "play" | "openings" | "endgames" | "endgame-badges" | "puzzles" | "profile" | "about" | "settings";
/** `theme` leaves the squares to whichever app theme is selected. */
export type BoardTheme = "theme" | "walnut" | "ink" | "stone";
export type PieceSet = "standard" | "merida" | "alpha" | "staunty" | "maestro";
export type AppTheme = "brass" | "print" | "graphite" | "atelier" | "cyber" | "glass";

/** Picker order, and the whitelist the settings loader validates against. */
export const PIECE_SET_LABELS: Record<PieceSet, string> = {
  standard: "Standard",
  merida: "Merida",
  alpha: "Alpha",
  staunty: "Staunty",
  maestro: "Maestro",
};

/** `brass` is what `@theme` already declares, so styles.css restyles the other five. */
export const APP_THEME_LABELS: Record<AppTheme, string> = {
  brass: "Brass & Ink",
  print: "Printed Line",
  graphite: "Graphite Studio",
  atelier: "Atelier",
  cyber: "Cyber",
  glass: "Glassmorphism",
};
export type PieceGroup = "pawn" | "knight" | "bishop" | "rook" | "queen" | "mixed" | "basic";
export type EndgameFamily = "basic" | "pawn" | "bishop" | "knight" | "minor" | "rook" | "queen" | "rook-minor" | "practical";
export type EndgameTarget = "checkmate" | "win" | "draw" | "promote" | "hold" | "best-line";
export type EndgameSourceKind = "syzygy" | "lichess-study" | "lichess-puzzle" | "curated-lesson" | "engine-generated" | "reference";

/** Soundness band from the build-time engine pass; undefined behaves like "c". */
export type LineTier = "s" | "a" | "b" | "c" | "d" | "trash";

export type OpeningLine = {
  id: string;
  eco: string;
  name: string;
  family: string;
  popularity: number;
  tags: string[];
  note: string;
  moves: string[];
  source: "builtin" | "user";
  updatedAt: number;
  deleted?: boolean;
  tier?: LineTier;
  /** Games behind the tier; only a Lichess refresh fills this in. */
  games?: number;
  /** Owner's expected score, in percent. */
  scorePct?: number;
};

export type Review = {
  id: string;
  lineId: string;
  side: Side;
  status: LineStatus;
  ease: number;
  intervalDays: number;
  dueAt: number;
  reps: number;
  lapses: number;
  lastMs: number | null;
  updatedAt: number;
  /** Consecutive mistake-free replays; progress banks on the third. */
  perfectStreak?: number;
};

export type EndgamePos = {
  id: string;
  title: string;
  fen: string;
  category: string;
  pieceGroup: PieceGroup;
  difficulty: Difficulty;
  userSide: Side;
  objective: Objective;
  mateIn: number | null;
  maxMoves: number | null;
  holdMoves: number | null;
  notes: string;
  solution: string[];
  source: "builtin" | "user";
  /** Public source study or reference for a curated lesson. */
  sourceUrl?: string;
  /** Human-readable provenance shown in the lesson panel. */
  sourceName?: string;
  /** Lichess puzzle identity and public difficulty signals, when sourced from a puzzle. */
  sourceId?: string;
  sourceRating?: number;
  sourcePopularity?: number;
  themes?: string[];
  /** Explicit syllabus label such as lucena, queen-vs-rook, or bishop-and-knight-mate. */
  subtype?: string;
  /** Material signature used to audit exact-family coverage. */
  materialClass?: string;
  /** Hierarchical curriculum family and subcategory. */
  family?: EndgameFamily;
  subcategory?: string;
  /** Provenance class, separate from the legacy builtin/user storage flag. */
  sourceKind?: EndgameSourceKind;
  /** Exact Syzygy/tablebase result when the position is covered. */
  tablebase?: {
    supported: boolean;
    wdl: -2 | -1 | 0 | 1 | 2;
    dtz?: number;
    precise: boolean;
    queriedFen: string;
    url: string;
  };
  updatedAt: number;
  deleted?: boolean;
};

export type EndgameAttempt = {
  id: string;
  endgameId: string;
  startedAt: number;
  finishedAt: number | null;
  success: boolean | null;
  moves: number;
  hints: number;
  timeMs: number;
  updatedAt: number;
};

export type PuzzleDifficulty = "easy" | "normal" | "hard";

/**
 * Woodpecker set categories: two direction mates, four depth mates, then the
 * tactic motifs in assignment order, with the Lichess opening set last. The union mirrors the generated
 * metadata in `@/lib/data/puzzle-index`; categories with no full set in the
 * Lichess snapshot are dropped there and must not appear here.
 */
export type PuzzleCategory =
  | "opening"
  | "diagonal-mate"
  | "vertical-mate"
  | "mate-in-1"
  | "mate-in-2"
  | "mate-in-3"
  | "mate-in-4-plus"
  | "fork"
  | "skewer"
  | "x-ray"
  | "discovered-attack"
  | "deflection"
  | "attraction"
  | "clearance"
  | "attacking-f2f7"
  | "sacrifice"
  | "destruction-of-guard"
  | "pinning";

/** One generated puzzle: player to move, UCI solution (player, opponent, player...). */
export type Puzzle = {
  id: string;
  fen: string;
  side: Side;
  moves: string[];
  rating: number;
  category: PuzzleCategory;
  difficulty: PuzzleDifficulty;
  themes: string[];
};

/** Banked Woodpecker progress for one `${difficulty}:${category}` set of 100. */
export type PuzzleSet = {
  id: string;
  difficulty: PuzzleDifficulty;
  category: PuzzleCategory;
  cycles: number;
  bestTimeMs: number | null;
  lastTimeMs: number | null;
  lastMisses: number | null;
  flawlessCycles: number;
  solvedTotal: number;
  updatedAt: number;
};

/** One completed Woodpecker cycle. */
export type PuzzleAttempt = {
  id: string;
  setId: string;
  difficulty: PuzzleDifficulty;
  category: PuzzleCategory;
  puzzles: number;
  startedAt: number;
  finishedAt: number;
  timeMs: number;
  misses: number;
  flawless: boolean;
  solved: boolean;
  updatedAt: number;
};

export type SavedGame = {
  id: string;
  white: string;
  black: string;
  result: string;
  startFen: string;
  sans: string[];
  event: string;
  playerColor: Side | "either";
  timeControl: string;
  finished: boolean;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
  /** Strength the engine seat was capped at, so a review can anchor its rating estimate. */
  engineElo?: number | "max";
  /** The completed engine pass over this game; absent until someone reviews it. */
  review?: GameReview;
  /** Earlier passes, newest last, so Re-analyze adds a run instead of erasing one. */
  reviewRuns?: ReviewPass[];
};

/** How a move compares with the engine's choice, in win-chance points lost. */
export type MoveGrade = "best" | "good" | "inaccuracy" | "mistake" | "blunder";

export type ReviewedMove = {
  /** Eval after the move, centipawns from White's view; a mate is encoded near ±10000. */
  cp: number;
  mate: number | null;
  /** Centipawns the mover gave up, capped at 1000 so one mate does not skew the average. */
  loss: number;
  /** Win-chance points the mover gave up, before the cap; the grade and accuracy come from this. */
  lossWin: number;
  grade: MoveGrade;
  /** The engine's choice in the position before this move, UCI and SAN. */
  bestUci: string;
  bestSan: string;
  /** The engine's preferred continuation from that position, up to six plies of SAN. */
  bestLine: string;
  depth: number;
  /** The mover had exactly one legal reply: no choice to grade, so accuracy skips it. */
  forced?: boolean;
  /** Nodes and selective depth the search reached for the position before this move. */
  nodes?: number;
  seldepth?: number;
};

export type SideReview = {
  accuracy: number;
  acpl: number;
  /** A heuristic performance estimate, from this seat's accuracy against the opponent. */
  rating: number;
  /** False only in older saved reports, where an engine seat echoed its set strength. */
  estimated: boolean;
  counts: Record<MoveGrade, number>;
  /** Moves left out of accuracy and ACPL because only one reply was legal. */
  forced?: number;
};

export type GameReview = {
  depth: number;
  analyzedAt: number;
  /** Eval of the starting position, centipawns from White's view. */
  startCp: number;
  /** One entry per ply, aligned with the game's sans. */
  moves: ReviewedMove[];
  w: SideReview;
  b: SideReview;
  /** UCI identity plus the build that searched, so a report says who graded it. */
  engine?: string;
  /** Which arithmetic produced the grades; absent in reports stored before provenance. */
  formulas?: string;
  config?: { depth: number; movetimeMs: number };
};

/** A finished pass, kept without its per-move rows so re-analysis never loses the old numbers. */
export type ReviewPass = {
  analyzedAt: number;
  depth: number;
  engine?: string;
  w: SideReview;
  b: SideReview;
};

export type Profile = {
  id: string;
  name: string;
  /** Square image as a data URL, set from an uploaded avatar. */
  avatar?: string;
  deviceId: string;
  createdAt: number;
  streak: number;
  bestStreak: number;
  lastSuccessDay: string | null;
  updatedAt: number;
};

export type Seat = "you" | "stockfish";

/** The choices the app remembers: what the last setup was, which shelf was open, which filters were on. */
export type Prefs = {
  timeId?: string;
  customMinutes?: string;
  customSeconds?: string;
  playSeats?: Record<Side, Seat>;
  orientation?: "white" | "black";
  playPaneTab?: "new" | "edit" | "moves" | "analysis";
  openingsTab?: "shelf" | "explorer";
  puzzleDifficulty?: PuzzleDifficulty;
  tierFilter?: "all" | LineTier;
  family?: string;
  trainSide?: Side;
  demoSpeedMs?: number;
  endgameAddCollapsed?: boolean;
  endgameFilters?: {
    difficulty?: Difficulty | "all";
    piece?: PieceGroup | EndgameFamily | "custom" | "all";
    status?: string;
    side?: "all" | Side;
  };
  /** Which Profile tab to open, so Home can link straight to the dashboard. */
  profileSection?: "profile" | "stats" | "achievements" | "games" | "sync" | "reset";
};

export type Settings = {
  id: string;
  updatedAt: number;
  coordinates: boolean;
  sound: boolean;
  boardTheme: BoardTheme;
  playStrength: number | "max";
  endgameMaximum: boolean;
  playThinkMs: number;
  endgameThinkMs: number;
  analysisDepth: number;
  pieceSet?: PieceSet;
  /** Slides, capture fades and the check flash on the board. Absent means on. */
  animations?: boolean;
  appTheme?: AppTheme;
  /** A backdrop preset path or uploaded JPEG data URL. Painted behind every theme when present. */
  shellArt?: string;
  /** How much of that backdrop shows through the theme's veil, 0–100. */
  shellArtStrength?: number;
  /** Whether cloud sync runs automatically in the background. Absent means on. */
  autoSync?: boolean;
  prefs?: Prefs;
};

export type ShellArtPreset = {
  id: string;
  label: string;
  path: string;
};

export const SHELL_ART_PRESETS: readonly ShellArtPreset[] = [
  { id: "walnut-study", label: "Walnut study", path: "/background.jpg" },
  { id: "grand-hall", label: "Grand hall", path: "/banner.jpg" },
];

export function isValidShellArt(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.startsWith("data:image/")) return true;
  return SHELL_ART_PRESETS.some((preset) => preset.path === value);
}

export type Repertoire = {
  id: string;
  w: string[];
  b: string[];
  seeded: boolean;
  updatedAt: number;
  carousel?: { w: string[]; b: string[] };
};

export type FavoriteSet = { id: string; ids: string[]; updatedAt: number };
export type TagSet = { id: string; map: Record<string, string[]>; updatedAt: number };

export type SyncQueueItem = {
  id: string;
  at: number;
  kind: string;
  summary: string;
};

export type SyncState = {
  id: string;
  status: SyncStatus;
  lastSyncedAt: number | null;
  lastError: string;
  notes: string[];
  dirty: boolean;
  updatedAt: number;
};

export type SyncEnvelope = {
  version: 1;
  deviceId: string;
  exportedAt: number;
  profile: Profile;
  settings: Settings;
  games: SavedGame[];
  openings: OpeningLine[];
  reviews: Review[];
  endgames: EndgamePos[];
  attempts: EndgameAttempt[];
  puzzleSets?: PuzzleSet[];
  puzzleAttempts?: PuzzleAttempt[];
  repertoire: Repertoire;
  favorites: FavoriteSet;
  extraTags: TagSet;
  queue: SyncQueueItem[];
};

export type EngineInfo = {
  depth: number;
  seldepth: number;
  score: string;
  cp: number | null;
  mate: number | null;
  nodes: number;
  nps: number;
  pv: string;
  pvUci: string[];
};
