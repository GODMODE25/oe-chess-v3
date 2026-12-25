import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  endgameMasterySolvedCount,
  endgameHomeBadgeUrl,
  endgameMasteryProgress,
  endgameMasteryTier,
} from "./endgame-mastery.ts";
import type { EndgameAttempt, EndgamePos } from "./types.ts";

function position(id: string): EndgamePos {
  return {
    id,
    title: id,
    fen: "4k3/8/8/8/8/8/8/4K3 w - - 0 1",
    category: "Basic mates",
    pieceGroup: "basic",
    difficulty: "beginner",
    userSide: "w",
    objective: "checkmate",
    mateIn: null,
    maxMoves: null,
    holdMoves: null,
    notes: "",
    solution: [],
    source: "builtin",
    updatedAt: 0,
  };
}

function attempt(endgameId: string, success: boolean): EndgameAttempt {
  return {
    id: `${endgameId}-${success}`,
    endgameId,
    startedAt: 0,
    finishedAt: 1,
    success,
    moves: 1,
    hints: 0,
    timeMs: 1,
    updatedAt: 1,
  };
}

describe("endgame mastery", () => {
  it("counts each successfully solved catalog position once", () => {
    const positions = [position("a"), position("b")];
    const attempts = [
      attempt("a", false),
      attempt("a", true),
      { ...attempt("a", true), id: "a-duplicate" },
      attempt("b", false),
      attempt("removed", true),
    ];
    assert.equal(endgameMasterySolvedCount(positions, attempts), 1);
  });

  it("advances ranks at the catalog-scaled solved-position thresholds", () => {
    assert.equal(endgameMasteryTier(0), 1);
    assert.equal(endgameMasteryTier(24), 1);
    assert.equal(endgameMasteryTier(25), 2);
    assert.equal(endgameMasteryTier(99), 2);
    assert.equal(endgameMasteryTier(100), 3);
    assert.equal(endgameMasteryTier(299), 3);
    assert.equal(endgameMasteryTier(300), 4);
    assert.equal(endgameMasteryTier(750), 5);
    assert.equal(endgameMasteryTier(1500), 6);
    assert.equal(endgameMasteryTier(2999), 6);
    assert.equal(endgameMasteryTier(3000), 7);
  });

  it("fills the progression line between each earned badge", () => {
    assert.equal(endgameMasteryProgress(0), 0);
    assert.ok(Math.abs(endgameMasteryProgress(25) - 100 / 6) < 1e-9);
    assert.ok(Math.abs(endgameMasteryProgress(62.5) - 25) < 1e-9);
    assert.equal(endgameMasteryProgress(3000), 100);
    assert.equal(endgameMasteryProgress(4000), 100);
  });

  it("selects the supplied home badge for each tier and encodes its filename", () => {
    const paths: string[] = [];
    const url = endgameHomeBadgeUrl(2, (path) => {
      paths.push(path);
      return path;
    });
    assert.equal(url, "/endgame-badges-home/2-novice.png");
    assert.deepEqual(paths, [url]);
    assert.throws(() => endgameHomeBadgeUrl(8, (path) => path), RangeError);
  });
});
