import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyUserMove,
  createPuzzleSession,
  currentPuzzle,
  expectedUci,
  isFlawless,
  puzzleNumber,
  puzzleSetId,
} from "./puzzles.ts";
import type { Puzzle } from "./types.ts";

function puzzle(id: string, moves: string[], extra: Partial<Puzzle> = {}): Puzzle {
  return {
    id,
    fen: "8/8/8/8/8/8/8/K6k w - - 0 1",
    side: "w",
    moves,
    rating: 1200,
    category: "mate-in-1",
    difficulty: "normal",
    themes: ["mate", "mateIn1"],
    ...extra,
  };
}

describe("puzzle session", () => {
  it("starts on the first puzzle with the clock timestamps set", () => {
    const session = createPuzzleSession("normal:mate-in-1", [puzzle("a", ["a1a2"]), puzzle("b", ["b1b2"])], 1000);
    assert.equal(currentPuzzle(session)?.id, "a");
    assert.equal(expectedUci(session), "a1a2");
    assert.equal(session.startedAt, 1000);
    assert.equal(session.puzzleStartedAt, 1000);
    assert.equal(session.status, "playing");
    assert.equal(puzzleSetId("easy", "fork"), "easy:fork");
  });

  it("correct non-final move advances past the stored opponent reply", () => {
    const first = createPuzzleSession("s", [puzzle("a", ["e2e4", "e7e5", "f1c4"])], 0);
    const result = applyUserMove(first, "e2e4", 100);
    assert.equal(result.outcome, "correct");
    if (result.outcome !== "correct") return;
    assert.equal(result.opponentUci, "e7e5");
    assert.equal(result.session.ply, 2);
    assert.deepEqual(result.session.played, ["e2e4", "e7e5"]);
    assert.equal(expectedUci(result.session), "f1c4");
    assert.equal(result.session.misses, 0);
  });

  it("final correct move solves and advances; queue empty means complete", () => {
    const first = createPuzzleSession("s", [puzzle("a", ["a1a2"]), puzzle("b", ["b1b2"])], 0);
    const solved = applyUserMove(first, "a1a2", 50);
    assert.equal(solved.outcome, "solved");
    if (solved.outcome !== "solved") return;
    assert.equal(solved.complete, false);
    assert.equal(solved.session.solvedCount, 1);
    assert.equal(currentPuzzle(solved.session)?.id, "b");
    const last = applyUserMove(solved.session, "b1b2", 90);
    assert.equal(last.outcome, "solved");
    if (last.outcome !== "solved") return;
    assert.equal(last.complete, true);
    assert.equal(last.session.status, "complete");
    assert.equal(currentPuzzle(last.session), null);
    assert.equal(isFlawless(last.session), true);
  });

  it("wrong move counts a miss, reveals the best move, and re-queues to the end", () => {
    const first = createPuzzleSession("s", [puzzle("a", ["a1a2"]), puzzle("b", ["b1b2"]), puzzle("c", ["c1c2"])], 0);
    const wrong = applyUserMove(first, "a1a3", 50);
    assert.equal(wrong.outcome, "wrong");
    if (wrong.outcome !== "wrong") return;
    assert.equal(wrong.bestUci, "a1a2");
    assert.equal(wrong.session.misses, 1);
    assert.deepEqual(wrong.session.missedIds, ["a"]);
    assert.deepEqual(wrong.session.queue, ["b", "c", "a"]);
    assert.equal(currentPuzzle(wrong.session)?.id, "b");
    assert.equal(isFlawless(wrong.session), false);
    assert.equal(puzzleNumber(wrong.session, "a"), 1);
  });

  it("accepts a different legal move that checkmates with another piece", () => {
    const matePuzzle = puzzle("mate", ["g6g7"], {
      fen: "7k/8/5KQ1/8/8/8/8/R7 w - - 0 1",
    });
    const session = createPuzzleSession("s", [matePuzzle], 0);

    const result = applyUserMove(session, "a1h1", 50);

    assert.equal(result.outcome, "solved");
    if (result.outcome !== "solved") return;
    assert.equal(result.complete, true);
    assert.equal(result.session.solvedCount, 1);
    assert.equal(result.session.misses, 0);
    assert.deepEqual(result.session.queue, []);
  });

  it("still counts a legal non-mating alternative as wrong", () => {
    const matePuzzle = puzzle("mate", ["g6g7"], {
      fen: "7k/8/5KQ1/8/8/8/8/R7 w - - 0 1",
    });
    const session = createPuzzleSession("s", [matePuzzle], 0);

    const result = applyUserMove(session, "a1a2", 50);

    assert.equal(result.outcome, "wrong");
    if (result.outcome !== "wrong") return;
    assert.equal(result.session.misses, 1);
    assert.deepEqual(result.session.queue, ["mate"]);
  });

  it("a missed puzzle must still be solved before the set completes", () => {
    let session = createPuzzleSession("s", [puzzle("a", ["a1a2"]), puzzle("b", ["b1b2"])], 0);
    session = applyUserMove(session, "a1a3", 10).session; // miss a
    assert.equal(session.status, "playing");
    session = applyUserMove(session, "b1b2", 20).session; // solve b
    assert.equal(session.status, "playing");
    assert.equal(currentPuzzle(session)?.id, "a");
    const done = applyUserMove(session, "a1a2", 30); // solve a
    assert.equal(done.outcome, "solved");
    if (done.outcome !== "solved") return;
    assert.equal(done.complete, true);
    assert.equal(done.session.solvedCount, 2);
    assert.equal(done.session.misses, 1);
  });

  it("compares promotion UCI including the suffix letter", () => {
    const session = createPuzzleSession("s", [puzzle("p", ["e7e8q"])], 0);
    const under = applyUserMove(session, "e7e8n", 10);
    assert.equal(under.outcome, "wrong");
    const promoted = applyUserMove(session, "e7e8Q", 10);
    assert.equal(promoted.outcome, "solved");
  });

  it("ignores moves once complete", () => {
    const session = createPuzzleSession("s", [puzzle("a", ["a1a2"])], 0);
    const solved = applyUserMove(session, "a1a2", 10).session;
    const extra = applyUserMove(solved, "a1a2", 20);
    assert.equal(extra.outcome, "ignored");
    assert.equal(extra.session, solved);
  });
});
