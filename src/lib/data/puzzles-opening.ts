import { Chess } from "chess.js";
import { OPENINGS } from "./openings.ts";
import type { Puzzle, PuzzleDifficulty } from "../chess/types.ts";

const SET_SIZE = 100;
const MIN_LINE_PLIES = 4;
const OPENING_THEMES = ["opening", "lines", "files", "ranks", "squares"];
const RATING_BY_DIFFICULTY: Record<PuzzleDifficulty, number> = {
  easy: 950,
  normal: 1400,
  hard: 1850,
};

// Very short rows produce a one-move quiz rather than a useful opening drill.
const SOURCE_LINES = OPENINGS.filter(
  (line) => line.moves.length >= MIN_LINE_PLIES,
);

/**
 * Opening drills reuse the shipped opening book rather than a second database.
 * Each drill starts after the opponent's first move (or after two plies on
 * alternating rows), then asks the player to continue the named line.
 */
function buildOpeningSet(difficulty: PuzzleDifficulty): Puzzle[] {
  const puzzles: Puzzle[] = [];

  for (let index = 0; index < SOURCE_LINES.length && puzzles.length < SET_SIZE; index += 1) {
    const line = SOURCE_LINES[index];
    const setupPly = index % 2 === 1 ? 2 : 1;
    const chess = new Chess();

    try {
      for (const san of line.moves.slice(0, setupPly)) chess.move(san);
      const moves = line.moves.slice(setupPly);
      if (!moves.length) continue;

      puzzles.push({
        id: `opening-${difficulty}-${line.id}-${setupPly}-${puzzles.length}`,
        fen: chess.fen(),
        side: chess.turn(),
        moves: moves.map((san) => {
          const move = chess.move(san);
          if (!move) throw new Error(`Invalid opening move ${san} in ${line.id}`);
          return move.lan;
        }),
        rating: RATING_BY_DIFFICULTY[difficulty],
        category: "opening",
        difficulty,
        themes: [...OPENING_THEMES],
      });
    } catch (error) {
      throw new Error(`Invalid opening source line ${line.id}`, { cause: error });
    }
  }

  if (puzzles.length !== SET_SIZE) {
    throw new Error(
      `Expected ${SET_SIZE} opening drills for ${difficulty}, got ${puzzles.length}`,
    );
  }

  return puzzles;
}

export const PUZZLES_OPENING: Record<PuzzleDifficulty, Puzzle[]> = {
  easy: buildOpeningSet("easy"),
  normal: buildOpeningSet("normal"),
  hard: buildOpeningSet("hard"),
};
