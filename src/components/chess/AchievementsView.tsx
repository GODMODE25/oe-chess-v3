import { useMemo } from "react";
import {
  BookOpen,
  Crown,
  Crosshair,
  Flame,
  Layers,
  Puzzle,
  Repeat,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Zap,
} from "lucide-react";
import { useOe } from "@/lib/chess/store";
import type { SavedGame } from "@/lib/chess/types";
import { Panel, Pill, cn } from "./ui";

type Achievement = {
  id: string;
  title: string;
  description: string;
  icon: typeof Trophy;
  progress: number;
  goal: number;
  beta?: boolean;
};

function humanWon(game: SavedGame): boolean {
  if (!game.finished) return false;
  if (game.playerColor === "w") return game.result === "1-0";
  if (game.playerColor === "b") return game.result === "0-1";
  return false;
}

export function AchievementsView() {
  const profile = useOe((s) => s.profile);
  const allGames = useOe((s) => s.games);
  const reviews = useOe((s) => s.reviews);
  const attempts = useOe((s) => s.attempts);
  const puzzleSets = useOe((s) => s.puzzleSets);

  const stats = useMemo(() => {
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

    return {
      games: games.length,
      wins: wins.length,
      maxEloWin: wins.filter((game) => game.engineElo === "max").length,
      reviewed: reviewed.length,
      bestAccuracy,
      solvedEndgames: solvedEndgames.size,
      masteredLines,
      bestStreak: profile.bestStreak,
      puzzlesSolved: puzzleSets.reduce((sum, row) => sum + row.solvedTotal, 0),
      puzzleSetsBanked: bankedPuzzleSets.length,
      flawlessPuzzleCycles: puzzleSets.reduce((sum, row) => sum + row.flawlessCycles, 0),
      puzzleDifficultiesCovered: new Set(bankedPuzzleSets.map((row) => row.difficulty)).size,
      puzzleCategoriesCovered: new Set(bankedPuzzleSets.map((row) => row.category)).size,
    };
  }, [allGames, reviews, attempts, profile.bestStreak, puzzleSets]);

  const achievements: Achievement[] = [
    {
      id: "first-game",
      title: "First move",
      description: "Play your first game.",
      icon: Swords,
      progress: stats.games,
      goal: 1,
    },
    {
      id: "ten-games",
      title: "Club player",
      description: "Play 10 games.",
      icon: Trophy,
      progress: stats.games,
      goal: 10,
    },
    {
      id: "fifty-games",
      title: "Seasoned",
      description: "Play 50 games.",
      icon: Crown,
      progress: stats.games,
      goal: 50,
    },
    {
      id: "first-win",
      title: "First win",
      description: "Win a finished game.",
      icon: Sparkles,
      progress: stats.wins,
      goal: 1,
    },
    {
      id: "giant-slayer",
      title: "Giant slayer",
      description: "Beat Stockfish at maximum strength.",
      icon: Crosshair,
      progress: stats.maxEloWin,
      goal: 1,
    },
    {
      id: "first-review",
      title: "Under the microscope",
      description: "Analyze a game with the engine.",
      icon: Target,
      progress: stats.reviewed,
      goal: 1,
    },
    {
      id: "sharp-shooter",
      title: "Sharpshooter",
      description: "Score 90% accuracy in an analyzed game.",
      icon: Target,
      progress: Math.min(100, Math.round(stats.bestAccuracy)),
      goal: 90,
    },
    {
      id: "first-endgame",
      title: "Endgame apprentice",
      description: "Solve an endgame drill.",
      icon: Puzzle,
      progress: stats.solvedEndgames,
      goal: 1,
    },
    {
      id: "ten-endgames",
      title: "Endgame master",
      description: "Solve 10 different endgame positions.",
      icon: Puzzle,
      progress: stats.solvedEndgames,
      goal: 10,
    },
    {
      id: "first-line",
      title: "Line learned",
      description: "Master an opening line.",
      icon: BookOpen,
      progress: stats.masteredLines,
      goal: 1,
    },
    {
      id: "ten-lines",
      title: "Repertoire builder",
      description: "Master 10 opening lines.",
      icon: BookOpen,
      progress: stats.masteredLines,
      goal: 10,
    },
    {
      id: "week-streak",
      title: "Week warrior",
      description: "Train on seven days in a row.",
      icon: Flame,
      progress: stats.bestStreak,
      goal: 7,
    },
    {
      id: "first-puzzle-set",
      title: "First set banked",
      description: "Finish a Woodpecker puzzle set of 100.",
      icon: Puzzle,
      progress: stats.puzzleSetsBanked,
      goal: 1,
      beta: true,
    },
    {
      id: "hundred-puzzles",
      title: "Century solver",
      description: "Solve 100 puzzles across your sets.",
      icon: Zap,
      progress: stats.puzzlesSolved,
      goal: 100,
      beta: true,
    },
    {
      id: "thousand-puzzles",
      title: "Thousand tactics",
      description: "Solve 1,000 puzzles across your sets.",
      icon: Zap,
      progress: stats.puzzlesSolved,
      goal: 1000,
      beta: true,
    },
    {
      id: "ten-puzzle-sets",
      title: "Set racer",
      description: "Bank 10 puzzle sets.",
      icon: Repeat,
      progress: stats.puzzleSetsBanked,
      goal: 10,
      beta: true,
    },
    {
      id: "flawless-set",
      title: "Flawless run",
      description: "Complete a puzzle set with no misses.",
      icon: Sparkles,
      progress: stats.flawlessPuzzleCycles,
      goal: 1,
      beta: true,
    },
    {
      id: "five-flawless",
      title: "Untouchable",
      description: "Complete 5 puzzle sets with no misses.",
      icon: Crown,
      progress: stats.flawlessPuzzleCycles,
      goal: 5,
      beta: true,
    },
    {
      id: "all-puzzle-difficulties",
      title: "Every gear",
      description: "Bank a puzzle set at Easy, Normal, and Hard.",
      icon: Layers,
      progress: stats.puzzleDifficultiesCovered,
      goal: 3,
      beta: true,
    },
    {
      id: "motif-hunter",
      title: "Motif hunter",
      description: "Bank puzzle sets in 10 different motifs.",
      icon: Crosshair,
      progress: stats.puzzleCategoriesCovered,
      goal: 10,
      beta: true,
    },
  ];

  const unlocked = achievements.filter((row) => row.progress >= row.goal).length;
  const completion = achievements.length ? (unlocked / achievements.length) * 100 : 0;

  return (
    <div className="grid gap-4">
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-brass" aria-hidden />
              <h3 className="text-2xl">Achievements</h3>
            </div>
            <p className="mt-1 text-sm text-mist">
              Milestones earned from your games, reviews, drills, and streaks. They unlock as you
              train.
            </p>
          </div>
          <Pill tone={unlocked === achievements.length ? "ok" : "brass"}>
            {unlocked} of {achievements.length} unlocked
          </Pill>
        </div>
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs text-mist">
            <span>Collection progress</span>
            <span className="tabular-nums">{Math.round(completion)}%</span>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-valuenow={Math.round(completion)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Achievement collection progress"
          >
            <div className="h-full rounded-full bg-brass" style={{ width: `${completion}%` }} />
          </div>
        </div>
      </Panel>

      <div className="grid gap-3 sm:grid-cols-2">
        {achievements.map((row) => {
          const done = row.progress >= row.goal;
          const percent = row.goal ? Math.min(100, Math.round((row.progress / row.goal) * 100)) : 0;
          const Icon = row.icon;
          return (
            <Panel
              key={row.id}
              className={cn(
                "flex gap-3 transition",
                done ? "border-brass/60" : "opacity-75",
              )}
            >
              <span
                className={cn(
                  "grid h-11 w-11 shrink-0 place-items-center rounded-xl border",
                  done
                    ? "border-brass/60 bg-brass/15 text-brass"
                    : "border-line bg-surface-2 text-mist",
                )}
              >
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <h4 className="truncate text-sm font-medium">{row.title}</h4>
                    {row.beta && <Pill tone="brass">Beta</Pill>}
                  </span>
                  {done ? (
                    <Pill tone="ok">Unlocked</Pill>
                  ) : (
                    <span className="shrink-0 text-xs tabular-nums text-mist">
                      {row.progress}/{row.goal}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs leading-5 text-mist">{row.description}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className={cn("h-full rounded-full", done ? "bg-brass" : "bg-brass/50")}
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
