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
import { computeAchievements, type AchievementIconId } from "@/lib/chess/achievements";
import { useOe } from "@/lib/chess/store";
import { Panel, Pill, cn } from "./ui";

export const ACHIEVEMENT_ICONS: Record<AchievementIconId, typeof Trophy> = {
  book: BookOpen,
  crown: Crown,
  crosshair: Crosshair,
  flame: Flame,
  layers: Layers,
  puzzle: Puzzle,
  repeat: Repeat,
  sparkles: Sparkles,
  swords: Swords,
  target: Target,
  trophy: Trophy,
  zap: Zap,
};

export function AchievementsView() {
  const profile = useOe((s) => s.profile);
  const allGames = useOe((s) => s.games);
  const reviews = useOe((s) => s.reviews);
  const attempts = useOe((s) => s.attempts);
  const puzzleSets = useOe((s) => s.puzzleSets);

  const achievements = useMemo(
    () =>
      computeAchievements({
        profile,
        games: allGames,
        reviews,
        attempts,
        puzzleSets,
      }),
    [allGames, reviews, attempts, profile, puzzleSets],
  );

  const unlocked = achievements.filter((row) => row.unlocked).length;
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
          const done = row.unlocked;
          const percent = row.goal ? Math.min(100, Math.round((row.progress / row.goal) * 100)) : 0;
          const Icon = ACHIEVEMENT_ICONS[row.icon];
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
