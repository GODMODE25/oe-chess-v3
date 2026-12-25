import type { EndgameAttempt, Profile, PuzzleSet, Review, SavedGame } from "./types";

export type AchievementIconId =
  | "book"
  | "crown"
  | "crosshair"
  | "flame"
  | "layers"
  | "puzzle"
  | "repeat"
  | "sparkles"
  | "swords"
  | "target"
  | "trophy"
  | "zap";

export type Achievement = {
  id: string;
  title: string;
  description: string;
  icon: AchievementIconId;
  progress: number;
  goal: number;
  unlocked: boolean;
  beta?: boolean;
};

type AchievementSource = {
  profile: Pick<Profile, "bestStreak">;
  games: SavedGame[];
  reviews: Review[];
  attempts: EndgameAttempt[];
  puzzleSets: PuzzleSet[];
};

function humanWon(game: SavedGame): boolean {
  if (!game.finished) return false;
  if (game.playerColor === "w") return game.result === "1-0";
  if (game.playerColor === "b") return game.result === "0-1";
  return false;
}

/** Computes all achievement progress and unlock states from current store data. */
export function computeAchievements({
  profile,
  games: allGames,
  reviews,
  attempts,
  puzzleSets,
}: AchievementSource): Achievement[] {
  const games = allGames.filter((game) => !game.deleted);
  const finished = games.filter((game) => game.finished);
  const wins = finished.filter(humanWon);
  const reviewed = games.filter((game) => game.review);
  const bestAccuracy = reviewed.reduce((best, game) => {
    const side =
      game.playerColor === "w" ? game.review?.w : game.playerColor === "b" ? game.review?.b : undefined;
    return side ? Math.max(best, side.accuracy) : best;
  }, 0);
  const solvedEndgames = new Set(
    attempts.filter((attempt) => attempt.success === true).map((attempt) => attempt.endgameId),
  );
  const masteredLines = reviews.filter((review) => review.status === "mastered").length;
  const bankedPuzzleSets = puzzleSets.filter((row) => row.cycles > 0);

  const stats = {
    games: games.length,
    wins: wins.length,
    maxEloWin: wins.filter((game) => game.engineElo === "max").length,
    reviewed: reviewed.length,
    bestAccuracy: Math.min(100, Math.round(bestAccuracy)),
    solvedEndgames: solvedEndgames.size,
    masteredLines,
    bestStreak: profile.bestStreak,
    puzzlesSolved: puzzleSets.reduce((sum, row) => sum + row.solvedTotal, 0),
    puzzleSetsBanked: bankedPuzzleSets.length,
    flawlessPuzzleCycles: puzzleSets.reduce((sum, row) => sum + row.flawlessCycles, 0),
    puzzleDifficultiesCovered: new Set(bankedPuzzleSets.map((row) => row.difficulty)).size,
    puzzleCategoriesCovered: new Set(bankedPuzzleSets.map((row) => row.category)).size,
  };

  const rows: Omit<Achievement, "unlocked">[] = [
    {
      id: "first-game",
      title: "First move",
      description: "Play your first game.",
      icon: "swords",
      progress: stats.games,
      goal: 1,
    },
    {
      id: "ten-games",
      title: "Club player",
      description: "Play 10 games.",
      icon: "trophy",
      progress: stats.games,
      goal: 10,
    },
    {
      id: "fifty-games",
      title: "Seasoned",
      description: "Play 50 games.",
      icon: "crown",
      progress: stats.games,
      goal: 50,
    },
    {
      id: "first-win",
      title: "First win",
      description: "Win a finished game.",
      icon: "sparkles",
      progress: stats.wins,
      goal: 1,
    },
    {
      id: "giant-slayer",
      title: "Giant slayer",
      description: "Beat Stockfish at maximum strength.",
      icon: "crosshair",
      progress: stats.maxEloWin,
      goal: 1,
    },
    {
      id: "first-review",
      title: "Under the microscope",
      description: "Analyze a game with the engine.",
      icon: "target",
      progress: stats.reviewed,
      goal: 1,
    },
    {
      id: "sharp-shooter",
      title: "Sharpshooter",
      description: "Score 90% accuracy in an analyzed game.",
      icon: "target",
      progress: stats.bestAccuracy,
      goal: 90,
    },
    {
      id: "first-endgame",
      title: "Endgame apprentice",
      description: "Solve an endgame drill.",
      icon: "puzzle",
      progress: stats.solvedEndgames,
      goal: 1,
    },
    {
      id: "ten-endgames",
      title: "Endgame master",
      description: "Solve 10 different endgame positions.",
      icon: "puzzle",
      progress: stats.solvedEndgames,
      goal: 10,
    },
    {
      id: "endgame-beginner-badge",
      title: "Endgame Beginner",
      description: "Solve your first endgame position.",
      icon: "puzzle",
      progress: stats.solvedEndgames,
      goal: 1,
    },
    {
      id: "endgame-novice-badge",
      title: "Endgame Novice",
      description: "Solve 5 endgame positions.",
      icon: "target",
      progress: stats.solvedEndgames,
      goal: 5,
    },
    {
      id: "endgame-apprentice-badge",
      title: "Endgame Apprentice",
      description: "Solve 15 endgame positions.",
      icon: "book",
      progress: stats.solvedEndgames,
      goal: 15,
    },
    {
      id: "endgame-intermediate-badge",
      title: "Endgame Intermediate",
      description: "Solve 40 endgame positions.",
      icon: "layers",
      progress: stats.solvedEndgames,
      goal: 40,
    },
    {
      id: "endgame-expert-badge",
      title: "Endgame Expert",
      description: "Solve 100 endgame positions.",
      icon: "zap",
      progress: stats.solvedEndgames,
      goal: 100,
    },
    {
      id: "endgame-master-badge",
      title: "Endgame Master",
      description: "Solve 250 endgame positions.",
      icon: "crown",
      progress: stats.solvedEndgames,
      goal: 250,
    },
    {
      id: "endgame-grandmaster-badge",
      title: "Endgame Grandmaster",
      description: "Solve 500 endgame positions.",
      icon: "trophy",
      progress: stats.solvedEndgames,
      goal: 500,
    },
    {
      id: "first-line",
      title: "Line learned",
      description: "Master an opening line.",
      icon: "book",
      progress: stats.masteredLines,
      goal: 1,
    },
    {
      id: "ten-lines",
      title: "Repertoire builder",
      description: "Master 10 opening lines.",
      icon: "book",
      progress: stats.masteredLines,
      goal: 10,
    },
    {
      id: "week-streak",
      title: "Week warrior",
      description: "Train on seven days in a row.",
      icon: "flame",
      progress: stats.bestStreak,
      goal: 7,
    },
    {
      id: "first-puzzle-set",
      title: "First set banked",
      description: "Finish a Woodpecker puzzle set of 100.",
      icon: "puzzle",
      progress: stats.puzzleSetsBanked,
      goal: 1,
      beta: true,
    },
    {
      id: "hundred-puzzles",
      title: "Century solver",
      description: "Solve 100 puzzles across your sets.",
      icon: "zap",
      progress: stats.puzzlesSolved,
      goal: 100,
      beta: true,
    },
    {
      id: "thousand-puzzles",
      title: "Thousand tactics",
      description: "Solve 1,000 puzzles across your sets.",
      icon: "zap",
      progress: stats.puzzlesSolved,
      goal: 1000,
      beta: true,
    },
    {
      id: "ten-puzzle-sets",
      title: "Set racer",
      description: "Bank 10 puzzle sets.",
      icon: "repeat",
      progress: stats.puzzleSetsBanked,
      goal: 10,
      beta: true,
    },
    {
      id: "flawless-set",
      title: "Flawless run",
      description: "Complete a puzzle set with no misses.",
      icon: "sparkles",
      progress: stats.flawlessPuzzleCycles,
      goal: 1,
      beta: true,
    },
    {
      id: "five-flawless",
      title: "Untouchable",
      description: "Complete 5 puzzle sets with no misses.",
      icon: "crown",
      progress: stats.flawlessPuzzleCycles,
      goal: 5,
      beta: true,
    },
    {
      id: "all-puzzle-difficulties",
      title: "Every gear",
      description: "Bank a puzzle set at Easy, Normal, and Hard.",
      icon: "layers",
      progress: stats.puzzleDifficultiesCovered,
      goal: 3,
      beta: true,
    },
    {
      id: "motif-hunter",
      title: "Motif hunter",
      description: "Bank puzzle sets in 10 different motifs.",
      icon: "crosshair",
      progress: stats.puzzleCategoriesCovered,
      goal: 10,
      beta: true,
    },
  ];

  return rows.map((row) => ({ ...row, unlocked: row.progress >= row.goal }));
}
