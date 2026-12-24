import fs from "node:fs";
import { Chess } from "chess.js";

const catalogText = fs.readFileSync("src/lib/data/endgames.ts", "utf8");
const catalogExpression = catalogText.slice(catalogText.indexOf(" = ") + 3).replace(/;\s*$/, "");
const catalogJson = catalogExpression.startsWith("JSON.parse(")
  ? JSON.parse(JSON.parse(catalogExpression.match(/^JSON\.parse\((.*)\) as EndgamePos\[\]$/s)?.[1] ?? ""))
  : JSON.parse(catalogExpression);
const rows = catalogJson
  .filter((row) => !/-rank$|-file-rank$/.test(row.id));
const studyFiles = [
  { file: "/tmp/eg-studies/piece-mates.pgn", study: "Lichess Practice · Piece Checkmates II" },
  { file: "/tmp/eg-studies/bishop-knight.pgn", study: "Lichess Practice · Knight & Bishop Mate" },
  { file: "/tmp/eg-studies/intermediate-rook.pgn", study: "Lichess Practice · Intermediate Rook Endings" },
  { file: "/tmp/eg-studies/practical-rook.pgn", study: "Lichess Practice · Practical Rook Endings" },
];
const expansionFile = "/tmp/lichess-expanded-endgames.json";
const seen = new Set(rows.map((r) => r.fen));
const sourceRows = [];

function header(block, key) {
  return block.match(new RegExp(`\\[${key} \\\"([^\\\"]+)`))?.[1] ?? "";
}
function blocks(text) { return text.split(/\n\s*\n(?=\[Event )/).filter((x) => x.includes("[Event ")); }
function parseLine(block, fen) {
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
function materialClass(fen) {
  const board = fen.split(" ")[0]; const white = []; const black = [];
  let rank = 7;
  for (const row of board.split("/")) {
    let file = 0;
    for (const ch of row) {
      if (/^[1-8]$/.test(ch)) { file += Number(ch); continue; }
      if (ch.toLowerCase() !== "k" && ch.toLowerCase() !== "p") (ch === ch.toUpperCase() ? white : black).push(ch.toLowerCase());
      file += 1;
    }
    rank -= 1;
  }
  const side = (xs) => xs.sort().join("") || "bare";
  return `${side(white)} vs ${side(black)}`;
}
function familyFor(title, material) {
  if (/knight.*bishop|bishop.*knight|two bishop|queen vs|queen versus/i.test(title)) return "basic";
  if (/rook/i.test(title) || /r/.test(material)) return "rook";
  if (/pawn/i.test(title) || material.includes("bare") && /pawn/i.test(title)) return "pawn";
  if (/[bn]/.test(material)) return material.includes("b") ? "bishop" : "knight";
  return "mixed";
}
function objectiveFor(title) {
  if (/mate|checkmate/i.test(title)) return "checkmate";
  if (/draw|defen[cs]e|holding|stalemate|vancura|kasparian/i.test(title)) return "draw";
  return "win";
}
function subtypeFor(title, material) {
  const t = title.toLowerCase();
  if (t.includes("queen vs bishop")) return "queen-vs-bishop";
  if (t.includes("queen vs knight")) return "queen-vs-knight";
  if (t.includes("queen vs rook")) return "queen-vs-rook";
  if (t.includes("two bishop")) return "two-bishop-mate";
  if (t.includes("knight and bishop")) return "bishop-and-knight-mate";
  if (t.includes("two knight")) return "two-knights-vs-pawn";
  if (t.includes("vancura")) return "vancura";
  if (t.includes("philidor")) return "philidor";
  if (t.includes("lucena")) return "lucena";
  if (t.includes("saavedra")) return "saavedra";
  if (t.includes("rook versus two")) return "rook-vs-multiple-pawns";
  if (t.includes("rook pawn")) return "rook-pawn-ending";
  if (t.includes("opposition")) return "opposition";
  return material.replaceAll(" ", "-");
}
function inferredDifficulty(row) {
  if (row.sourceName?.includes("Piece Checkmates") || row.sourceName?.includes("Knight & Bishop")) return row.subtype === "bishop-and-knight-mate" ? "expert" : "advanced";
  if (row.sourceId) {
    if (row.pieceGroup === "pawn") return "beginner";
    if (row.pieceGroup === "rook") return /Lucena|Philidor|Vancura|Saavedra|stalemate|multiple/i.test(row.title) ? "advanced" : "intermediate";
    return row.pieceGroup === "queen" || row.pieceGroup === "mixed" ? "advanced" : "intermediate";
  }
  return row.difficulty;
}
function sourcedDifficulty(row) {
  if (row.sourceRating == null) return row.difficulty;
  if (row.sourceRating < 1400) return "beginner";
  if (row.sourceRating < 1800) return "intermediate";
  return "advanced";
}
function curriculumFor(row) {
  const title = row.title.toLowerCase();
  const subtype = row.subtype ?? "";
  const material = row.materialClass ?? "";
  if (/queen vs bishop|queen vs knight|queen vs rook|two bishop|knight and bishop|basic mate|checkmate/.test(title)) {
    if (/queen vs/.test(title)) return ["queen", subtype || "queen-vs-piece"];
    return ["basic", subtype || "basic-mates"];
  }
  if (/lucena|philidor|vancura|saavedra|rook pawn|rook versus|rook vs|frontal defense|back-rank|practical rook/.test(title)) {
    if (/(rook.*bishop|rook.*knight|bishop.*rook|knight.*rook|rbr|rnr)/.test(`${title} ${material}`)) return ["rook-minor", subtype || "rook-minor"];
    return ["rook", subtype || "practical-rook"];
  }
  if (/two knight|knight.*pawn|knightEndgame|knight ending/.test(title) || row.pieceGroup === "knight") return ["knight", subtype || "knight-endings"];
  if (/bishopEndgame|bishop ending|opposite.colou?red|same.colou?red/.test(title) || row.pieceGroup === "bishop") return ["bishop", subtype || "bishop-endings"];
  if (/pawn|opposition|key square|promotion|triangulation/.test(title) || row.pieceGroup === "pawn") return ["pawn", subtype || "pawn-endings"];
  if (row.pieceGroup === "queen" || /queen/.test(material)) return ["queen", subtype || "queen-endings"];
  if (/rook.*(bishop|knight)|(?:^| )r vs (?:b|n)/.test(`${title} ${material}`)) return ["rook-minor", subtype || "rook-minor"];
  if (row.pieceGroup === "basic") return ["basic", subtype || "basic-mates"];
  return ["practical", subtype || "conversion-decisions"];
}
function fenTransform(fen, mode) {
  const fields = fen.split(" ");
  const files = (square) => {
    if (square === "-") return square;
    const x = square.charCodeAt(0) - 97; const y = Number(square[1]) - 1;
    const nx = mode.includes("file") ? 7 - x : x; const ny = mode.includes("rank") ? 7 - y : y;
    return `${String.fromCharCode(97 + nx)}${ny + 1}`;
  };
  const board = fields[0].split("/");
  const expanded = board.map((row) => [...row].flatMap((ch) => /^[1-8]$/.test(ch) ? [".".repeat(Number(ch))] : [ch]).join("").split(""));
  if (mode.includes("rank")) expanded.reverse();
  const transformed = expanded.map((row) => {
    const next = mode.includes("file") ? row.reverse() : row;
    let out = ""; let empties = 0;
    for (const ch of next) { if (ch === ".") empties++; else { if (empties) out += empties, empties = 0; out += ch; } }
    if (empties) out += empties;
    return out;
  });
  fields[0] = transformed.join("/");
  fields[3] = files(fields[3]);
  return fields.join(" ");
}
function moveTransform(move, mode) {
  const square = (s) => {
    const x = s.charCodeAt(0) - 97; const y = Number(s[1]) - 1;
    const nx = mode.includes("file") ? 7 - x : x; const ny = mode.includes("rank") ? 7 - y : y;
    return `${String.fromCharCode(97 + nx)}${ny + 1}`;
  };
  return `${square(move.slice(0, 2))}${square(move.slice(2, 4))}${move.slice(4)}`;
}
function addRow(row) {
  if (!row.solution.length && row.objective !== "checkmate") return false;
  if (seen.has(row.fen)) {
    const index = rows.findIndex((existing) => existing.fen === row.fen);
    if (index >= 0 && row.id.startsWith("lichess-expanded-")) rows[index] = row;
    return false;
  }
  seen.add(row.fen); rows.push(row); return true;
}
for (const source of studyFiles) {
  const text = fs.readFileSync(source.file, "utf8");
  for (const block of blocks(text)) {
    const title = header(block, "ChapterName") || header(block, "Event").split(": ").pop();
    const fen = header(block, "FEN"); const sourceUrl = header(block, "ChapterURL");
    if (!title || !fen) continue;
    const solution = parseLine(block, fen); const objective = objectiveFor(title);
    if (!solution.length && objective !== "checkmate") continue;
    const material = materialClass(fen);
    const row = {
      id: `study-${sourceRows.length + 1}`,
      title: title.replace(/\s+#\d+$/, ""), fen, category: `${source.study.replace("Lichess Practice · ", "")} · ${material}`,
      pieceGroup: familyFor(title, material), difficulty: /exercise|mate|basic/i.test(title) ? "intermediate" : "advanced",
      userSide: fen.split(" ")[1], objective, mateIn: null, maxMoves: objective === "draw" ? null : 60, holdMoves: objective === "draw" ? 10 : null,
      notes: `Named technique: ${title}. Exact material: ${material}. Follow the sourced Lichess lesson and use Hint to study the principal line.`, solution,
      source: "builtin", sourceUrl, sourceName: source.study, materialClass: material, themes: ["named-technique", objective], updatedAt: 1766577600000,
    };
    row.subtype = subtypeFor(title, material);
    row.difficulty = inferredDifficulty(row);
    [row.family, row.subcategory] = curriculumFor(row);
    row.sourceKind = "lichess-study";
    if (addRow(row)) sourceRows.push(row);
  }
}
if (fs.existsSync(expansionFile)) {
  const expansion = JSON.parse(fs.readFileSync(expansionFile, "utf8"));
  const pieceGroupFor = (family) => family === "pawn" ? "pawn" : family === "bishop" ? "bishop" : family === "knight" ? "knight" : family === "rook" || family === "rook-minor" ? "rook" : family === "queen" ? "queen" : family === "basic" ? "basic" : "mixed";
  for (const item of expansion) {
    const material = materialClass(item.fen);
    const expansionRow = {
      id: item.id,
      title: item.title,
      fen: item.fen,
      category: `Lichess practical · ${item.subcategory}`,
      pieceGroup: pieceGroupFor(item.family),
      family: item.family,
      subcategory: item.subcategory,
      difficulty: item.difficulty,
      userSide: item.fen.split(" ")[1],
      objective: item.objective,
      mateIn: null,
      maxMoves: item.objective === "draw" ? null : 40,
      holdMoves: item.objective === "draw" ? 10 : null,
      notes: `Practical Lichess endgame position classified as ${item.subcategory}. Play the published first move, then use the engine to explore the continuation. Exact material: ${material}.`,
      solution: item.moves,
      source: "builtin",
      sourceUrl: `https://lichess.org/training/${item.id.replace("lichess-expanded-", "")}`,
      sourceName: "Lichess practice puzzle",
      sourceId: item.id.replace("lichess-expanded-", ""),
      sourceRating: item.rating,
      sourcePopularity: item.popularity,
      themes: item.themes,
      materialClass: material,
      sourceKind: "lichess-puzzle",
      updatedAt: 1766577600000,
    };
    addRow(expansionRow);
    if (item.subcategory === "ladder-mate") {
      addRow({ ...expansionRow, id: `${item.id}-file`, title: `${item.title} · file-mirrored variation`, fen: fenTransform(item.fen, "file"), solution: item.moves.map((move) => moveTransform(move, "file")), notes: `${expansionRow.notes} This is a symmetry-preserving variation of the sourced ladder position.` });
    }
  }
}
const named = [...sourceRows];
for (const base of named) {
  for (const mode of ["file", "rank", "file-rank"]) {
    const variant = { ...base, id: `${base.id}-${mode}`, title: `${base.title} · ${mode === "file-rank" ? "rotated" : `${mode}-mirrored`} variation`, fen: fenTransform(base.fen, mode), solution: base.solution.map((move) => moveTransform(move, mode)), sourceUrl: base.sourceUrl, notes: `${base.notes} This is a symmetry-preserving variation of the sourced position.` };
    addRow(variant);
  }
}
// Give every row a stable explicit material label, including the existing practical bank.
for (const row of rows) {
  row.materialClass ??= materialClass(row.fen);
  row.subtype ??= subtypeFor(row.title, row.materialClass);
  row.difficulty = row.sourceKind === "lichess-puzzle" ? sourcedDifficulty(row) : inferredDifficulty(row);
  if (!row.family || !row.subcategory) [row.family, row.subcategory] = curriculumFor(row);
  row.sourceKind ??= row.sourceId ? "lichess-puzzle" : "curated-lesson";
}
const out = `import type { EndgamePos } from "../chess/types";\n\n/** Comprehensive named-technique, tablebase-oriented, and practical Lichess endgame curriculum. */\nexport const ENDGAMES = JSON.parse(${JSON.stringify(JSON.stringify(rows))}) as EndgamePos[];\n`;
fs.writeFileSync("src/lib/data/endgames.ts", out);
console.log(JSON.stringify({ before: rows.length - sourceRows.length - named.length * 3, named: named.length, added: rows.length - (rows.length - sourceRows.length - named.length * 3), total: rows.length }, null, 2));
