import fs from "node:fs";
import { Chess } from "chess.js";

const sourcePath = "assets/db/endgames-source-supertorpe.json";
const catalogPath = "src/lib/data/endgames.ts";
const sourceUrl = "https://github.com/supertorpe/chessendgametraining/blob/20f1136e65ef223964319de140a629a4cc20140c/code/src/static/endgamedatabase.json";
const lichessPuzzleUrl = "https://lichess.org/training/";
const updatedAt = Date.UTC(2026, 11, 24);
const categories = {
  Basic: { family: "basic", label: "Basic mates", pieceGroup: "basic", weight: 0 },
  Pawn: { family: "pawn", label: "Pawn endings", pieceGroup: "pawn", weight: 0 },
  Bishop: { family: "bishop", label: "Bishop endings", pieceGroup: "bishop", weight: 1 },
  Knight: { family: "knight", label: "Knight endings", pieceGroup: "knight", weight: 1 },
  "Knight-Bishop": { family: "minor", label: "Minor-piece endings", pieceGroup: "mixed", weight: 2 },
  "Rook-Pawn": { family: "rook", label: "Rook endings", pieceGroup: "rook", weight: 1 },
  "Rook-Pieces": { family: "rook-minor", label: "Rook and minor piece", pieceGroup: "rook", weight: 2 },
  Queen: { family: "queen", label: "Queen endings", pieceGroup: "queen", weight: 2 },
};
const familyLabels = {
  basic: ["Basic mates", "basic"],
  pawn: ["Pawn endings", "pawn"],
  bishop: ["Bishop endings", "bishop"],
  knight: ["Knight endings", "knight"],
  minor: ["Minor-piece endings", "mixed"],
  rook: ["Rook endings", "rook"],
  queen: ["Queen endings", "queen"],
  "rook-minor": ["Rook and minor piece", "rook"],
  practical: ["Practical and strategic", "mixed"],
};
const namedSubcategories = new Set([
  "bishop-and-knight-mate", "breakthroughs", "conversion-decisions", "defensive-resources",
  "fortresses", "key-squares", "ladder-mate", "lucena", "opposition",
  "philidor", "promotion-races", "queen-vs-bishop", "queen-vs-knight",
  "queen-vs-pawn", "queen-vs-king", "queen-vs-rook", "rook-pawn-ending",
  "rook-vs-king", "rook-vs-multiple-pawns", "practical-rook", "saavedra",
  "same-colored-bishops", "opposite-colored-bishops", "triangulation",
  "two-bishop-mate", "two-knights-vs-pawn", "vancura", "wrong-bishop",
  "zugzwang",
]);
const currentText = fs.readFileSync(catalogPath, "utf8");
const currentExpression = currentText.slice(currentText.indexOf(" = ") + 3).replace(/;\s*$/, "");
const currentMatch = currentExpression.match(/^JSON\.parse\((.*)\) as EndgamePos\[\]$/s);
const currentRows = currentMatch
  ? JSON.parse(JSON.parse(currentMatch[1]))
  : JSON.parse(currentExpression);
const source = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
const lessonIds = new Set();
const lessons = currentRows
  .filter((row) => row.sourceName?.startsWith("Lichess Practice ·"))
  .map((row) => {
    const id = uniqueId(row.id, lessonIds);
    lessonIds.add(id);
    const material = readMaterial(row.fen);
    const family = familyFor(material);
    const [category, pieceGroup] = familyLabels[family];
    const subcategory = lessonSubcategory(row, material, family);
    return {
      ...row,
      id,
      title: cleanTitle(row.title),
      category,
      pieceGroup,
      family,
      subcategory,
      subtype: subcategory,
      materialClass: material.signature,
    };
  });
const rows = [...lessons];
const seenFens = new Set(rows.map((row) => row.fen));
const existingIds = new Map(currentRows.map((row) => [row.fen, row.id]));
const usedIds = new Set(rows.map((row) => row.id));
const sourceCounts = {};
const subcategoryCounts = new Map();
const puzzleRows = JSON.parse(fs.readFileSync("assets/db/endgames-lichess-puzzles.json", "utf8"));
if (puzzleRows.length !== 100 || new Set(puzzleRows.map((row) => row.puzzleId)).size !== puzzleRows.length) {
  throw new Error(`Expected 100 unique Lichess puzzles, got ${puzzleRows.length}`);
}

for (const category of source.categories) {
  const definition = categories[category.name];
  if (!definition) throw new Error(`Unknown source category: ${category.name}`);

  for (const subcategory of category.subcategories) {
    const subcategoryId = slug(subcategory.name);
    for (const game of subcategory.games) {
      const fen = normalizeFen(game.fen);
      if (!["checkmate", "draw"].includes(game.target)) {
        throw new Error(`Unknown target ${game.target} in ${category.name}/${subcategory.name}`);
      }
      if (seenFens.has(fen)) continue;

      const material = readMaterial(fen);
      const idStem = `eco-${slug(category.name)}-${subcategoryId}`;
      const index = (subcategoryCounts.get(idStem) ?? 0) + 1;
      subcategoryCounts.set(idStem, index);
      const previousId = existingIds.get(fen);
      const id = previousId && !usedIds.has(previousId)
        ? previousId
        : uniqueId(`${idStem}-${String(index).padStart(3, "0")}`, usedIds);
      const difficulty = classifyDifficulty(category.name, game, material, definition.weight);
      const row = {
        id,
        title: `${cleanTitle(subcategory.name)} #${String(index).padStart(3, "0")}`,
        fen,
        category: definition.label,
        pieceGroup: definition.pieceGroup,
        difficulty,
        userSide: fen.split(" ")[1],
        objective: game.target,
        mateIn: game.mateIn ?? null,
        maxMoves: game.target === "checkmate" ? Math.max(40, (game.mateIn ?? 30) + 10) : null,
        holdMoves: null,
        notes: notesFor(category.name, subcategory.name, game),
        solution: [],
        source: "builtin",
        sourceUrl,
        sourceName: "ECO endgame database",
        sourceId: `${category.name}/${subcategory.name}/${index}`,
        themes: ["endgame", subcategoryId, game.target],
        subtype: subcategoryId,
        materialClass: material.signature,
        family: definition.family,
        subcategory: subcategoryId,
        sourceKind: "reference",
        updatedAt,
      };
      rows.push(row);
      seenFens.add(fen);
      usedIds.add(id);
      sourceCounts[category.name] = (sourceCounts[category.name] ?? 0) + 1;
    }
  }
}

for (const puzzle of puzzleRows) {
  if (!Number.isInteger(puzzle.rating) || !puzzle.themes?.includes("endgame")) {
    throw new Error(`Invalid rating or missing endgame theme: ${puzzle.puzzleId}`);
  }
  const chess = new Chess(puzzle.fen);
  for (const move of puzzle.moves) {
    chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
  }
  const setup = new Chess(puzzle.fen);
  const [setupMove, ...solution] = puzzle.moves;
  setup.move({ from: setupMove.slice(0, 2), to: setupMove.slice(2, 4), promotion: setupMove[4] });
  const fen = setup.fen();
  if (seenFens.has(fen)) continue;

  const material = readMaterial(fen);
  const family = familyFor(material);
  const [category, pieceGroup] = familyLabels[family];
  const subcategory = slug(material.signature);
  const motif = puzzle.themes.find((theme) => !["endgame", "short", "long", "veryLong", "master", "crushing", "advantage"].includes(theme));
  const title = motif
    ? `${titleCase(motif)} · ${material.signature}`
    : `${category} · ${material.signature}`;
  const id = uniqueId(`lichess-${puzzle.puzzleId}`, usedIds);
  rows.push({
    id,
    title: cleanTitle(title),
    fen,
    category,
    pieceGroup,
    difficulty: puzzleDifficulty(puzzle.rating),
    userSide: fen.split(" ")[1],
    objective: "win",
    mateIn: null,
    maxMoves: 1,
    holdMoves: null,
    notes: `Find the published winning move in this Lichess endgame puzzle. Themes: ${puzzle.themes.join(", ")}.`,
    solution,
    source: "builtin",
    sourceUrl: `${lichessPuzzleUrl}${puzzle.puzzleId}`,
    sourceName: "Lichess CC0 puzzle dataset",
    sourceId: puzzle.puzzleId,
    sourceRating: puzzle.rating,
    sourcePopularity: puzzle.popularity,
    themes: puzzle.themes,
    materialClass: material.signature,
    family,
    subcategory,
    subtype: motif ? slug(motif) : subcategory,
    sourceKind: "lichess-puzzle",
    updatedAt,
  });
  seenFens.add(fen);
  usedIds.add(id);
}

for (const row of rows) {
  row.title = cleanTitle(row.title);
  row.materialClass = materialClass(row.fen);
  row.subtype ??= slug(row.materialClass);
  row.sourceKind ??= row.sourceName ? "curated-lesson" : "reference";
}

if (rows.length < 3000 || rows.length > 4000) {
  throw new Error(`Expected 3,000–4,000 endgames, got ${rows.length}`);
}
if (new Set(rows.map((row) => row.fen)).size !== rows.length) {
  throw new Error("Duplicate FENs found in the merged catalog");
}
if (new Set(rows.map((row) => row.id)).size !== rows.length) {
  throw new Error("Duplicate IDs found in the merged catalog");
}

const sourceRows = rows.filter((row) => row.sourceKind === "reference");
for (const family of new Set(Object.values(categories).map((item) => item.family))) {
  if (!sourceRows.some((row) => row.family === family)) {
    throw new Error(`No source positions mapped to the ${family} family`);
  }
}

fs.writeFileSync(
  catalogPath,
  `import type { EndgamePos } from "../chess/types";\n\n/** ECO-derived positions, named Lichess Practice lessons, and CC0 endgame puzzles. */\nexport const ENDGAMES = JSON.parse(${JSON.stringify(JSON.stringify(rows))}) as EndgamePos[];\n`,
);
fs.writeFileSync("assets/db/endgames.json", `${JSON.stringify(rows, null, 2)}\n`);
fs.writeFileSync("assets/db/endgames.epd", `${rows.map(toEpd).join("\n")}\n`);
console.log(JSON.stringify({
  sourcePositions: sourceRows.length,
  namedLichessLessons: lessons.length,
  practicalLichessPuzzles: puzzleRows.length,
  total: rows.length,
  sourceCategories: sourceCounts,
  difficulty: Object.fromEntries(["beginner", "intermediate", "advanced", "expert"].map((level) => [
    level,
    rows.filter((row) => row.difficulty === level).length,
  ])),
}, null, 2));

function readMaterial(fen) {
  const sides = { w: { q: 0, r: 0, b: 0, n: 0, p: 0 }, b: { q: 0, r: 0, b: 0, n: 0, p: 0 } };
  for (const piece of fen.split(" ")[0].replaceAll("/", "")) {
    const type = piece.toLowerCase();
    if (type === "k" || !/[qrbnp]/.test(type)) continue;
    sides[piece === type ? "b" : "w"][type] += 1;
  }
  const sideSignature = (counts) => {
    const parts = ["q", "r", "b", "n", "p"].flatMap((piece) =>
      counts[piece] ? [`${counts[piece] > 1 ? counts[piece] : ""}${piece.toUpperCase()}`] : []);
    return `K${parts.length ? `+${parts.join("+")}` : ""}`;
  };
  const units = Object.values(sides).flatMap(Object.values).reduce((total, count) => total + count, 0);
  const pieceKinds = Object.values(sides).reduce((total, counts) => total + ["q", "r", "b", "n"].filter((piece) => counts[piece] > 0).length, 0);
  return {
    sides,
    units,
    pieceKinds,
    signature: `${sideSignature(sides.w)} vs ${sideSignature(sides.b)}`,
  };
}

function classifyDifficulty(category, game, material, weight) {
  if (game.target === "checkmate" && Number.isInteger(game.mateIn)) {
    if (game.mateIn <= 10) return "beginner";
    if (game.mateIn <= 20) return "intermediate";
    if (game.mateIn <= 35) return "advanced";
    return "expert";
  }

  const score = material.units + weight + (material.pieceKinds > 1 ? 1 : 0);
  if (score <= 4) return "beginner";
  if (score <= 6) return "intermediate";
  if (score <= 8) return "advanced";
  return "expert";
}

function familyFor(material) {
  const has = (piece) => Object.values(material.sides).some((counts) => counts[piece] > 0);
  if (isBasicMateMaterial(material)) return "basic";
  if (has("q")) return "queen";
  if (has("r") && (has("b") || has("n"))) return "rook-minor";
  if (has("r")) return "rook";
  if (has("b") && has("n")) return "minor";
  if (has("b")) return "bishop";
  if (has("n")) return "knight";
  if (has("p")) return "pawn";
  return "basic";
}

function isBasicMateMaterial(material) {
  const [white, black] = Object.values(material.sides);
  const active = [white, black].filter((side) => Object.values(side).some((count) => count > 0));
  if (active.length !== 1) return false;
  const side = active[0];
  if (side.p > 0) return false;
  return (
    (side.q === 1 && side.r + side.b + side.n === 0) ||
    (side.r === 1 && side.q + side.b + side.n === 0) ||
    (side.r === 2 && side.q + side.b + side.n === 0) ||
    (side.b === 2 && side.q + side.r + side.n === 0) ||
    (side.b === 1 && side.n === 1 && side.q + side.r === 0)
  );
}

function lessonSubcategory(row, material, family) {
  if (family === "basic") {
    const side = Object.values(material.sides).find((counts) => Object.values(counts).some((count) => count > 0));
    if (side?.b === 1 && side.n === 1) return "bishop-and-knight-mate";
    if (side?.b === 2) return "two-bishop-mate";
    if (side?.r === 2) return "ladder-mate";
    if (side?.q === 1) return "queen-vs-king";
    if (side?.r === 1) return "rook-vs-king";
  }
  if (namedSubcategories.has(row.subcategory)) return row.subcategory;
  if (namedSubcategories.has(row.subtype)) return row.subtype;
  return slug(material.signature);
}

function puzzleDifficulty(rating) {
  if (rating < 1600) return "beginner";
  if (rating < 1800) return "intermediate";
  if (rating < 2200) return "advanced";
  return "expert";
}

function titleCase(value) {
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase());
}

function notesFor(category, subcategory, game) {
  const task = game.target === "draw"
    ? "hold the draw"
    : Number.isInteger(game.mateIn) ? `force mate in ${game.mateIn}` : "reach checkmate";
  return `${category} endgame: ${subcategory}. Find the best play to ${task}. Difficulty follows published mate distance where available, otherwise material complexity.`;
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function uniqueId(base, used) {
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) candidate = `${base}-${suffix++}`;
  return candidate;
}

function cleanTitle(value) {
  return value
    .replace(/^\s*(?:lichess\s+practical|lichess|exercise|practical|training)\s*[:·–—-]\s*/i, "")
    .replace(/\s*[·–—-]\s*(?:lichess\s+practical|exercise|practical|training)\s*$/i, "")
    .replace(/\s*·\s*(?:file-mirrored|rank-mirrored|rotated)\s+variation$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function materialClass(fen) {
  return readMaterial(fen).signature;
}

function normalizeFen(fen) {
  const fields = fen.split(/\s+/);
  if (fields.length !== 6) throw new Error(`Expected six FEN fields: ${fen}`);
  if (fields[5] === "0") fields[5] = "1";
  if (!/^[1-9]\d*$/.test(fields[5])) throw new Error(`Invalid FEN move number: ${fen}`);
  return fields.join(" ");
}

function toEpd(row) {
  const epd = row.fen.split(" ").slice(0, 4).join(" ");
  const quote = (value) => String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  return `${epd} id "${quote(row.id)}"; ce 0; c0 "${quote(row.category)}"; c1 "${row.difficulty}"; c2 "${row.objective}"; c3 "${row.userSide}";`;
}
