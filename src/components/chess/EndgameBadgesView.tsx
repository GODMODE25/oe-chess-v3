import { useMemo } from "react";
import { BookOpen, Crown, Crosshair, Flame, Layers, Puzzle, Repeat, Sparkles, Swords, Target, Trophy, Zap } from "lucide-react";
import { computeAchievements, type AchievementIconId } from "@/lib/chess/achievements";
import { useOe } from "@/lib/chess/store";
import { Panel, Pill, cn } from "./ui";

const ENDGAME_BADGE_ICONS: Record<AchievementIconId, typeof Trophy> = {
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

const TIER_BADGES = [
  { id: "endgame-beginner-badge", rank: "Beginner", tier: 1 },
  { id: "endgame-novice-badge", rank: "Novice", tier: 2 },
  { id: "endgame-apprentice-badge", rank: "Apprentice", tier: 3 },
  { id: "endgame-intermediate-badge", rank: "Intermediate", tier: 4 },
  { id: "endgame-expert-badge", rank: "Expert", tier: 5 },
  { id: "endgame-master-badge", rank: "Master", tier: 6 },
  { id: "endgame-grandmaster-badge", rank: "Grandmaster", tier: 7 },
] as const;

export function EndgameBadgesView() {
  const profile = useOe((s) => s.profile);
  const attempts = useOe((s) => s.attempts);

  const achievements = useMemo(
    () =>
      computeAchievements({
        profile,
        games: [],
        reviews: [],
        attempts,
        puzzleSets: [],
      }),
    [profile, attempts],
  );

  const solvedEndgames = new Set(attempts.filter((a) => a.success === true).map((a) => a.endgameId)).size;

  const TIER_GOALS = [1, 5, 15, 40, 100, 250, 500];
  const currentTier = TIER_GOALS.reduce((tier, goal) => (solvedEndgames >= goal ? tier + 1 : tier), 0) || 1;
  const nextBadge = TIER_BADGES.find((b) => b.tier > currentTier);
  const currentBadge = TIER_BADGES[currentTier - 1];

  return (
    <div className="grid gap-4">
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-brass" aria-hidden />
              <h3 className="text-2xl">Endgame Badges</h3>
            </div>
            <p className="mt-1 text-sm text-mist">
              Rank up by solving endgame drills. Collect all seven badges to reach Grandmaster.
            </p>
          </div>
          <Pill tone="brass">
            {solvedEndgames} solved
          </Pill>
        </div>
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs text-mist">
            <span>Mastery tier</span>
            <span className="font-semibold text-ivory">{currentBadge.rank}</span>
          </div>
          <div className="flex gap-1">
            {TIER_BADGES.map((badge) => {
              const done = achievements.some((a) => a.id === badge.id && a.unlocked);
              const current = badge.tier === currentTier;
              const Icon = ENDGAME_BADGE_ICONS[achievements.find((a) => a.id === badge.id)?.icon ?? "puzzle"];
              return (
                <div
                  key={badge.id}
                  className={cn(
                    "flex-1 flex flex-col items-center gap-2",
                    done ? "opacity-100" : "opacity-50",
                  )}
                >
                  <div
                    className={cn(
                      "h-14 w-14 rounded-full flex flex-col items-center justify-center gap-1 text-[10px] font-bold border",
                      done
                        ? "bg-brass border-brass text-ink"
                        : current
                          ? "bg-surface border-brass text-ivory"
                          : "bg-surface-2 border-line text-mist",
                    )}
                  >
                    <span className={cn("z-10", done || current ? "" : "")}>
                      <Icon className="h-6 w-6" aria-hidden />
                    </span>
                    <span className="absolute inset-0 flex items-center justify-center text-[9px] opacity-60">{badge.tier}</span>
                  </div>
                  <span className="text-[10px] leading-none">{badge.rank}</span>
                </div>
              );
            })}
          </div>
          {nextBadge && (
            <div className="mt-3 text-xs text-mist">
              Solve <span className="font-semibold tabular-nums text-ivory">{nextBadge.tier === 7 ? "500" : String(nextBadge.tier * 5)} more</span>{" "}
              to reach <span className="font-semibold text-brass">{nextBadge.rank}</span>.
            </div>
          )}
        </div>
      </Panel>

      <Panel>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl">Badge progress</h3>
            <p className="mt-1 text-sm text-mist">
              Earned {achievements.filter((a) => TIER_BADGES.some((b) => b.id === a.id) && a.unlocked).length} of {TIER_BADGES.length}
              endgame badges.
            </p>
          </div>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {TIER_BADGES.map((badge) => {
            const row = achievements.find((a) => a.id === badge.id);
            const done = row?.unlocked ?? false;
            const percent = row ? Math.min(100, Math.round((row.progress / row.goal) * 100)) : 0;
            const Icon = ENDGAME_BADGE_ICONS[row?.icon ?? "puzzle"];
            return (
              <Panel key={badge.id} className={cn("flex gap-3", done ? "border-brass/60" : "opacity-75")}>
                <div
                  className={cn(
                    "grid h-12 w-12 shrink-0 place-items-center rounded-xl border",
                    done
                      ? "border-brass/60 bg-brass/15 text-brass"
                      : "border-line bg-surface-2 text-mist",
                  )}
                >
                  <Icon className="h-6 w-6" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <h4 className="truncate text-sm font-medium">{badge.rank}</h4>
                    </span>
                    {done ? <Pill tone="ok">Earned</Pill> : <span className="shrink-0 text-xs tabular-nums text-mist">{row?.progress ?? 0}/{row?.goal}</span>}
                  </div>
                  <p className="mt-0.5 text-xs leading-5 text-mist">{done ? "Badge earned." : `Solve ${(row?.goal ?? 0) - (row?.progress ?? 0)} more.`}</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div className={cn("h-full rounded-full", done ? "bg-brass" : "bg-brass/50")} style={{ width: `${percent}%` }} />
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
