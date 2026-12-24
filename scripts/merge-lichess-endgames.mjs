import fs from "node:fs";
import { Chess } from "chess.js";

const data = JSON.parse(fs.readFileSync("/tmp/lichess-endgames.json", "utf8"));
const currentSource = fs.readFileSync("src/lib/data/endgames.ts", "utf8");
const current = JSON.parse(currentSource.replace(/^import[^\n]+\n\n\/\*[^]*?\*\/\nexport const ENDGAMES: EndgamePos\[] = /, "").replace(/;\s*$/, ""));
const targetPuzzleCount = Math.max(0, 500 - current.length);
const seen = new Set(current.map((row) => row.fen));
const groupLabel = { pawn: "Pawn endgame", knight: "Knight endgame", bishop: "Bishop endgame", rook: "Rook endgame", queen: "Queen endgame", mixed: "Practical endgame" };
const difficulty = (rating) => rating < 1400 ? "beginner" : rating < 1800 ? "intermediate" : rating < 2200 ? "advanced" : "expert";
const themeTitle = (themes) => themes.find((theme) => /Endgame|zugzwang|promotion|defensiveMove|advancedPawn/i.test(theme)) ?? "endgame technique";
const rows = [...current];
for (const puzzle of data) {
  if (rows.length >= 500) break;
  if (seen.has(puzzle.fen) || !puzzle.moves?.[0] || !puzzle.moves?.[1]) continue;
  try {
    const chess = new Chess(puzzle.fen);
    const opponent = puzzle.moves[0];
    chess.move({ from: opponent.slice(0, 2), to: opponent.slice(2, 4), promotion: opponent[4] });
    const player = puzzle.moves[1];
    chess.move({ from: player.slice(0, 2), to: player.slice(2, 4), promotion: player[4] });
    // Store the position after the source game's setup move, before the learner's move.
    const learnerFen = new Chess(puzzle.fen);
    learnerFen.move({ from: opponent.slice(0, 2), to: opponent.slice(2, 4), promotion: opponent[4] });
    if (seen.has(learnerFen.fen())) continue;
    seen.add(learnerFen.fen());
    const group = puzzle.group;
    rows.push({
      id: `lichess-${puzzle.puzzleId}`,
      title: `Lichess ${groupLabel[group]} · ${themeTitle(puzzle.themes)}`,
      fen: learnerFen.fen(),
      category: groupLabel[group],
      pieceGroup: group,
      difficulty: difficulty(puzzle.rating),
      userSide: learnerFen.turn(),
      objective: "win",
      mateIn: null,
      maxMoves: 1,
      holdMoves: null,
      notes: `Find the published endgame move. Themes: ${puzzle.themes.join(", ")}. This practical position was extracted from a Lichess game and tagged by the Lichess puzzle pipeline.`,
      solution: [player],
      source: "builtin",
      sourceUrl: `https://lichess.org/training/${puzzle.puzzleId}`,
      sourceName: "Lichess public-domain puzzle dataset",
      sourceId: puzzle.puzzleId,
      sourceRating: puzzle.rating,
      sourcePopularity: puzzle.popularity,
      themes: puzzle.themes,
      updatedAt: 1766577600000,
    });
  } catch {
    // A malformed or illegal source record is skipped rather than entering the curriculum.
  }
}
const out = `import type { EndgamePos } from "../chess/types";\n\n/** Curated technique lessons plus a balanced, CC0 Lichess endgame puzzle bank. */\nexport const ENDGAMES: EndgamePos[] = ${JSON.stringify(rows, null, 2)};\n`;
fs.writeFileSync("src/lib/data/endgames.ts", out);
console.log({ techniqueLessons: current.length, puzzleLessons: rows.length - current.length, total: rows.length });
