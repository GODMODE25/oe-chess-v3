import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Chess } from "chess.js";
import { PUZZLES_EASY } from "./puzzles-easy.ts";
import { PUZZLES_HARD } from "./puzzles-hard.ts";
import { PUZZLES_NORMAL } from "./puzzles-normal.ts";
import type { PuzzleDifficulty } from "../chess/types.ts";

const difficulties: PuzzleDifficulty[] = ["easy", "normal", "hard"];

function playUci(chess: Chess, uci: string): void {
  chess.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    ...(uci[4] ? { promotion: uci[4] } : {}),
  });
}

describe("Lichess opening puzzles", () => {
  it("contains 100 legal, replayable drills at every difficulty", () => {
    const sets = { easy: PUZZLES_EASY, normal: PUZZLES_NORMAL, hard: PUZZLES_HARD };
    for (const difficulty of difficulties) {
      const puzzles = sets[difficulty].filter((puzzle) => puzzle.category === "opening");
      assert.equal(puzzles.length, 100);
      assert.equal(new Set(puzzles.map((puzzle) => puzzle.id)).size, 100);

      for (const puzzle of puzzles) {
        assert.equal(puzzle.category, "opening");
        assert.ok(puzzle.themes.includes("opening"));
        const chess = new Chess(puzzle.fen);
        assert.equal(chess.turn(), puzzle.side);
        for (const move of puzzle.moves) playUci(chess, move);
      }
    }
  });
});
