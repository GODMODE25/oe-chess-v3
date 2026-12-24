import fs from "node:fs";
import { Chess } from "chess.js";

const text = fs.readFileSync("src/lib/data/endgames.ts", "utf8");
const expression = text.slice(text.indexOf("JSON.parse(") + "JSON.parse(".length).replace(/\) as EndgamePos\[\];\s*$/, "");
const rows = JSON.parse(JSON.parse(expression));
const failures = [];
const unique = new Set();
const families = ["basic", "pawn", "bishop", "knight", "rook", "queen", "rook-minor", "practical"];
for (const row of rows) {
  if (unique.has(row.fen)) failures.push(`duplicate FEN: ${row.id}`);
  unique.add(row.fen);
  if (!families.includes(row.family)) failures.push(`missing/unknown family: ${row.id}`);
  if (!row.subcategory) failures.push(`missing subcategory: ${row.id}`);
  if (!row.sourceKind) failures.push(`missing source kind: ${row.id}`);
  try {
    const chess = new Chess(row.fen);
    if (row.solution?.[0]) chess.move({ from: row.solution[0].slice(0, 2), to: row.solution[0].slice(2, 4), promotion: row.solution[0][4] });
  } catch (error) {
    failures.push(`illegal source line: ${row.id} (${error.message})`);
  }
}
const required = ["queen-vs-king", "rook-vs-king", "ladder-mate", "queen-vs-bishop", "queen-vs-knight", "queen-vs-rook", "bishop-and-knight-mate", "two-bishop-mate", "two-knights-vs-pawn", "vancura", "philidor", "lucena", "saavedra"];
for (const subtype of required) {
  const count = rows.filter((row) => row.subcategory === subtype || row.subtype === subtype).length;
  if (count < 2) failures.push(`${subtype}: expected >=2, got ${count}`);
}
for (const difficulty of ["intermediate", "advanced"]) {
  const count = rows.filter((row) => row.difficulty === difficulty).length;
  if (count < 20) failures.push(`${difficulty}: expected >=20, got ${count}`);
}
if (rows.filter((row) => row.difficulty === "expert").length < 4) failures.push("expert: expected >=4");
if (rows.length < 3000) failures.push(`catalog target violated: ${rows.length} (expected at least 3000)`);
for (const family of families) {
  const count = rows.filter((row) => row.family === family).length;
  if (count < 2) failures.push(`${family}: expected >=2 positions, got ${count}`);
  const beginners = rows.filter((row) => row.family === family && row.difficulty === "beginner").length;
  if (beginners < 10) failures.push(`${family}: expected >=10 beginner positions, got ${beginners}`);
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`validated ${rows.length} unique endgames; ${required.length} named families; intermediate+advanced+expert=${rows.filter((r) => r.difficulty !== "beginner").length}`);
