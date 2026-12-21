import { Chess } from "chess.js";
import type { Puzzle } from "./types";

/**
 * The Woodpecker session state machine, pure and timer-free: timestamps are
 * passed in, the queue lives here, and the UI owns the clocks and the board.
 * A set completes only when every puzzle has been solved at least once;
 * a wrong move re-queues its puzzle at the end and counts as a miss.
 */
export type PuzzleSession = {
  setId: string;
  puzzles: Puzzle[];
  /** Remaining puzzle ids, current first. Solved puzzles leave the queue. */
  queue: string[];
  /** Index of the next expected solution ply on the current puzzle (player moves sit on even plies). */
  ply: number;
  /** UCI played on the current puzzle so far, opponent replies included. */
  played: string[];
  misses: number;
  /** One entry per miss, in the order they happened (a puzzle can appear twice). */
  missedIds: string[];
  solvedCount: number;
  status: "playing" | "complete";
  startedAt: number;
  puzzleStartedAt: number;
};

export type ApplyUserMoveResult =
  | { outcome: "correct"; session: PuzzleSession; puzzle: Puzzle; opponentUci: string }
  | { outcome: "solved"; session: PuzzleSession; puzzle: Puzzle; complete: boolean }
  | { outcome: "wrong"; session: PuzzleSession; puzzle: Puzzle; bestUci: string }
  | { outcome: "ignored"; session: PuzzleSession };

export function puzzleSetId(difficulty: Puzzle["difficulty"], category: Puzzle["category"]): string {
  return `${difficulty}:${category}`;
}

export function createPuzzleSession(setId: string, puzzles: Puzzle[], now: number): PuzzleSession {
  return {
    setId,
    puzzles: [...puzzles],
    queue: puzzles.map((puzzle) => puzzle.id),
    ply: 0,
    played: [],
    misses: 0,
    missedIds: [],
    solvedCount: 0,
    status: puzzles.length ? "playing" : "complete",
    startedAt: now,
    puzzleStartedAt: now,
  };
}

export function currentPuzzle(session: PuzzleSession): Puzzle | null {
  const id = session.queue[0];
  if (!id) return null;
  return session.puzzles.find((puzzle) => puzzle.id === id) ?? null;
}

export function expectedUci(session: PuzzleSession): string | null {
  const puzzle = currentPuzzle(session);
  return puzzle ? (puzzle.moves[session.ply] ?? null) : null;
}

export function isFlawless(session: PuzzleSession): boolean {
  return session.misses === 0;
}

/** 1-based position of a puzzle in the original set order, for the missed-numbers list. */
export function puzzleNumber(session: PuzzleSession, puzzleId: string): number {
  return session.puzzles.findIndex((puzzle) => puzzle.id === puzzleId) + 1;
}

function deliversCheckmate(puzzle: Puzzle, played: string[], uci: string): boolean {
  const chess = new Chess(puzzle.fen);
  for (const move of played) {
    chess.move({
      from: move.slice(0, 2),
      to: move.slice(2, 4),
      promotion: move[4] as "q" | "r" | "b" | "n" | undefined,
    });
  }
  try {
    chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] as "q" | "r" | "b" | "n" | undefined,
    });
    return chess.isCheckmate();
  } catch {
    return false;
  }
}

export function applyUserMove(session: PuzzleSession, uci: string, now: number): ApplyUserMoveResult {
  const puzzle = currentPuzzle(session);
  if (!puzzle || session.status !== "playing") return { outcome: "ignored", session };
  const expected = puzzle.moves[session.ply] ?? null;
  if (!expected) return { outcome: "ignored", session };
  const playedUci = uci.toLowerCase();

  if (playedUci !== expected.toLowerCase()) {
    if (deliversCheckmate(puzzle, session.played, playedUci)) {
      const queue = session.queue.slice(1);
      const next: PuzzleSession = {
        ...session,
        queue,
        ply: 0,
        played: [],
        solvedCount: session.solvedCount + 1,
        status: queue.length ? "playing" : "complete",
        puzzleStartedAt: now,
      };
      return { outcome: "solved", session: next, puzzle, complete: queue.length === 0 };
    }

    const rest = session.queue.slice(1);
    const next: PuzzleSession = {
      ...session,
      queue: [...rest, puzzle.id],
      ply: 0,
      played: [],
      misses: session.misses + 1,
      missedIds: [...session.missedIds, puzzle.id],
      puzzleStartedAt: now,
    };
    return { outcome: "wrong", session: next, puzzle, bestUci: expected };
  }

  const isFinalPly = session.ply >= puzzle.moves.length - 1;
  if (!isFinalPly) {
    const opponentUci = puzzle.moves[session.ply + 1];
    const next: PuzzleSession = {
      ...session,
      ply: session.ply + 2,
      played: [...session.played, playedUci, opponentUci],
    };
    return { outcome: "correct", session: next, puzzle, opponentUci };
  }

  const queue = session.queue.slice(1);
  const next: PuzzleSession = {
    ...session,
    queue,
    ply: 0,
    played: [],
    solvedCount: session.solvedCount + 1,
    status: queue.length ? "playing" : "complete",
    puzzleStartedAt: now,
  };
  return { outcome: "solved", session: next, puzzle, complete: queue.length === 0 };
}
