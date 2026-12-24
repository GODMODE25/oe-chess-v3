import fs from "node:fs";
import { Chess } from "chess.js";

const source = fs.readFileSync("src/lib/data/endgames.ts", "utf8");
const expression = source.slice(source.indexOf(" = ") + 3).replace(/;\s*$/, "");
const match = expression.match(/^JSON\.parse\((.*)\) as EndgamePos\[\]$/s);
const rows = match ? JSON.parse(JSON.parse(match[1])) : JSON.parse(expression);
const failures = [];
const ids = new Set();
const fens = new Set();
const families = ["basic", "pawn", "bishop", "knight", "minor", "rook", "queen", "rook-minor", "practical"];
const difficulties = ["beginner", "intermediate", "advanced", "expert"];
const sourceKinds = ["syzygy", "lichess-study", "lichess-puzzle", "curated-lesson", "engine-generated", "reference"];

for (const row of rows) {
  if (ids.has(row.id)) failures.push(`duplicate ID: ${row.id}`);
  ids.add(row.id);
  if (fens.has(row.fen)) failures.push(`duplicate FEN: ${row.id}`);
  fens.add(row.fen);
  if (!families.includes(row.family)) failures.push(`missing/unknown family: ${row.id}`);
  if (!row.subcategory) failures.push(`missing subcategory: ${row.id}`);
  if (!difficulties.includes(row.difficulty)) failures.push(`missing/unknown difficulty: ${row.id}`);
  if (!sourceKinds.includes(row.sourceKind)) failures.push(`missing/unknown source kind: ${row.id}`);
  if (!row.materialClass) failures.push(`missing material class: ${row.id}`);
  if (/(?:lichess\s+practical|^exercise\s*:|^practical\s*:|^training\s*:|mirrored\s+variation$)/i.test(row.title)) {
    failures.push(`source/training label remains in title: ${row.id}`);
  }
  if (row.sourceKind === "reference" && !row.sourceUrl) failures.push(`missing reference URL: ${row.id}`);
  if (row.sourceKind === "lichess-puzzle") {
    const expected = row.sourceRating < 1600 ? "beginner" : row.sourceRating < 1800 ? "intermediate" : row.sourceRating < 2200 ? "advanced" : "expert";
    if (row.difficulty !== expected) failures.push(`rating/difficulty mismatch: ${row.id}`);
  }

  try {
    const chess = new Chess(row.fen);
    if (chess.turn() !== row.userSide) failures.push(`side to move mismatch: ${row.id}`);
    for (const move of row.solution ?? []) {
      chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
    }
  } catch (error) {
    failures.push(`invalid FEN or solution: ${row.id} (${error.message})`);
  }
}

if (rows.length < 3000 || rows.length > 4000) {
  failures.push(`catalog size ${rows.length} outside 3,000–4,000`);
}
for (const [kind, expected] of [["reference", 3570], ["curated-lesson", 75], ["lichess-puzzle", 100]]) {
  const count = rows.filter((row) => row.sourceKind === kind).length;
  if (count !== expected) failures.push(`${kind} positions: expected ${expected}, got ${count}`);
}
for (const family of ["basic", "pawn", "bishop", "knight", "minor", "rook", "queen", "rook-minor"]) {
  const count = rows.filter((row) => row.family === family).length;
  if (!count) failures.push(`no positions in family: ${family}`);
}
for (const difficulty of difficulties) {
  const count = rows.filter((row) => row.difficulty === difficulty).length;
  if (!count) failures.push(`no positions at difficulty: ${difficulty}`);
}

const jsonRows = JSON.parse(fs.readFileSync("assets/db/endgames.json", "utf8"));
const epdRows = fs.readFileSync("assets/db/endgames.epd", "utf8").trimEnd().split(/\r?\n/);
if (jsonRows.length !== rows.length) failures.push(`JSON export count ${jsonRows.length} != ${rows.length}`);
if (epdRows.length !== rows.length) failures.push(`EPD export count ${epdRows.length} != ${rows.length}`);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(JSON.stringify({
  validated: rows.length,
  uniqueFens: fens.size,
  families: Object.fromEntries(families.map((family) => [family, rows.filter((row) => row.family === family).length])),
  difficulty: Object.fromEntries(difficulties.map((level) => [level, rows.filter((row) => row.difficulty === level).length])),
}, null, 2));
