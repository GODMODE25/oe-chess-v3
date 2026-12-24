import fs from "node:fs";
import { Chess } from "chess.js";

const sources = [
  { file: "/tmp/rook.pgn", url: "https://lichess.org/study/pqUSUw8Y", group: "rook" },
  { file: "/tmp/pawn.pgn", url: "https://lichess.org/study/xebrDvFe", group: "pawn" },
];
const difficulty = (name) => {
  if (/Lucena - The Bridge|Philidor Position|Pawn on the (2nd|3rd|4th) rank|Key Squares/i.test(name)) return "beginner";
  if (/Reaching|Avoiding|Pawn on the (5th|6th|7th)|Rook vs Pawn/i.test(name)) return "intermediate";
  return "advanced";
};
const objective = (name) => /Philidor Position|Rook vs Pawn Draw|Rook pawn #2/i.test(name) ? "draw" : "promote";
const title = (name) => name.replace(/\s+#\d+$/, "");
const notes = (name) => ({
  "Lucena - The Bridge": "Build the bridge: use the rook to shield your king from checks, then promote.",
  "Lucena - Alternative Wins": "The Lucena position is won. Look for the rook lift and keep the defending rook from checking forever.",
  "Reaching the Lucena I": "First learn to reach the Lucena structure: king in front of the pawn, rook ready to cut off checks.",
  "Reaching the Lucena II": "Bring the king and pawn together while keeping the rook active behind the passer.",
  "Philidor Position": "Defend from the third rank. Keep the king in front of the pawn, then check from behind after it advances.",
  "Avoiding the Philidor": "Do not allow the defender to settle into the Philidor setup. Improve the king and rook before advancing.",
  "Don't Place the Cart Before the Horse!": "Place the rook behind the passed pawn. The rook should support progress without blocking the pawn.",
  "Put Your Opponent's Cart Before their Horse": "Exploit a badly placed defending rook and convert the passed pawn.",
  "Rook vs Pawn: Cutting off the King": "Cut off the king before chasing the pawn. Rook activity decides this ending.",
  "Rook vs Pawn Draw": "Hold the draw by keeping the king near the pawn and preventing the rook from supporting promotion.",
  "Pawn on the 2nd rank": "Use the rule of the square and bring the king to the key squares before pushing.",
  "Pawn on the 3rd rank": "The king must reach the key squares. Do not rush the pawn push.",
  "Pawn on the 4th rank": "Opposition and key squares decide whether this pawn can queen.",
  "Pawn on the 5th rank": "Use the king to gain opposition and escort the pawn through the critical squares.",
  "Pawn on the 6th rank": "Calculate the king opposition before moving the pawn. One tempo changes the result.",
  "Knight pawn on the 6th exception": "Knight pawns have special exceptions. Calculate the king route rather than applying the square rule blindly.",
  "Pawn on the 7th rank": "The pawn is close, but the king still has to control the promotion square.",
  "Rook pawn": "Rook pawns are the main exception to ordinary king-and-pawn rules. Know when the position is won or drawn.",
  "Any key square by any route": "Reach a key square by the shortest king route, then promote without losing opposition.",
}[name] ?? "A sourced endgame lesson. Play the position, then review the core technique.");
function blocks(text) { return text.split(/\n\s*\n(?=\[Event )/).filter((x) => x.includes("[Event ")); }
function header(block, key) { return block.match(new RegExp(`\\[${key} \\\"([^\\\"]+)`))?.[1] ?? ""; }
function mainLine(block, fen) {
  const body = block.replace(/^(?:\[[^\n]*\]\s*)+/s, "");
  const cleaned = body.replace(/\{[^}]*\}/gs, " ").replace(/\([^)]*\)/gs, " ");
  const tokens = cleaned.match(/(?:O-O-O|O-O|[KQRBNP]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|1-0|0-1|1\/2-1\/2|\*)/g) ?? [];
  const chess = new Chess(fen); const uci = [];
  for (const token of tokens) {
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) break;
    try { const move = chess.move(token); uci.push(move.from + move.to + (move.promotion ?? "")); } catch { break; }
  }
  return uci;
}
const rows = [];
for (const source of sources) {
  const text = fs.readFileSync(source.file, "utf8");
  for (const block of blocks(text)) {
    const chapter = header(block, "ChapterName") || header(block, "Event").split(": ").pop();
    const fen = header(block, "FEN");
    const chapterUrl = header(block, "ChapterURL") || source.url;
    if (!chapter || !fen) continue;
    const clean = chapter.replace(/\s+#\d+$/, "");
    const side = fen.split(" ")[1];
    const obj = objective(clean);
    const line = mainLine(block, fen);
    rows.push({ id: `source-${source.group}-${String(rows.length + 1).padStart(3, "0")}`, title: clean, fen, category: source.group === "rook" ? "Rook technique" : "King and pawn technique", pieceGroup: source.group, difficulty: difficulty(clean), userSide: obj === "draw" ? side : side, objective: obj, mateIn: null, maxMoves: obj === "draw" ? null : 40, holdMoves: obj === "draw" ? 10 : null, notes: notes(clean), solution: line, source: "builtin", sourceUrl: chapterUrl, sourceName: `Lichess Practice · ${source.group === "rook" ? "Basic Rook Endgames" : "Pawn Endgames"}`, updatedAt: 1766577600000 });
  }
}
const unique = []; const seen = new Set(); for (const row of rows) { if (!seen.has(row.fen)) { seen.add(row.fen); unique.push(row); } }
const out = `import type { EndgamePos } from "../chess/types";\n\n/** Curated lessons sourced from Lichess Practice studies. Keep this catalog small and teachable. */\nexport const ENDGAMES: EndgamePos[] = ${JSON.stringify(unique, null, 2)};\n`;
fs.writeFileSync("src/lib/data/endgames.ts", out);
console.log(`wrote ${unique.length} sourced lessons`);
