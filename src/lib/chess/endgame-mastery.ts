import type { EndgameAttempt, EndgamePos } from "./types";

export const ENDGAME_MASTERY_RANKS = [
  "Beginner",
  "Novice",
  "Apprentice",
  "Intermediate",
  "Expert",
  "Master",
  "Grandmaster",
] as const;

export const ENDGAME_MASTERY_GOALS = [25, 100, 300, 750, 1500, 3000] as const;

export const ENDGAME_HOME_BADGE_FILES = [
  "1-beginner.png",
  "2-novice.png",
  "3-apprentice.png",
  "4-intermediate.png",
  "5-expert.png",
  "6-master.png",
  "7-grandmaster.png",
] as const;

export function endgameMasterySolvedCount(
  positions: EndgamePos[],
  attempts: EndgameAttempt[],
): number {
  const positionIds = new Set(positions.map((position) => position.id));
  const solvedIds = new Set(
    attempts
      .filter((attempt) => attempt.success === true && positionIds.has(attempt.endgameId))
      .map((attempt) => attempt.endgameId),
  );
  return solvedIds.size;
}

export function endgameMasteryTier(solvedCount: number): number {
  return 1 + ENDGAME_MASTERY_GOALS.filter((goal) => solvedCount >= goal).length;
}

export function endgameMasteryProgress(solvedCount: number): number {
  if (solvedCount <= 0) return 0;
  const tier = endgameMasteryTier(solvedCount);
  if (tier === ENDGAME_MASTERY_RANKS.length) return 100;

  const start = tier === 1 ? 0 : ENDGAME_MASTERY_GOALS[tier - 2];
  const end = ENDGAME_MASTERY_GOALS[tier - 1];
  const withinTier = Math.max(0, Math.min(1, (solvedCount - start) / (end - start)));
  return ((tier - 1 + withinTier) / (ENDGAME_MASTERY_RANKS.length - 1)) * 100;
}

export function endgameHomeBadgeUrl(tier: number, assetUrl: (path: string) => string): string {
  const file = ENDGAME_HOME_BADGE_FILES[tier - 1];
  if (!file) throw new RangeError(`Unknown endgame mastery tier: ${tier}`);
  return assetUrl(`/endgame-badges-home/${file}`);
}
