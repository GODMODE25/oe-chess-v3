import fs from "node:fs";

const sourceUrl = "https://datasets-server.huggingface.co/search";
const bands = [
  { min: 1400, max: 1600, count: 20 },
  { min: 1600, max: 1800, count: 20 },
  { min: 1800, max: 2200, count: 30 },
  { min: 2200, max: Infinity, count: 30 },
];
const offsets = [0, 100, 200, 300, 400];

const pages = await Promise.all(offsets.map(fetchPage));
const unique = new Map();
for (const page of pages) {
  for (const { row } of page.rows) {
    if (row.Themes?.includes("endgame") && row.Moves?.split(" ").length >= 2) {
      unique.set(row.PuzzleId, {
        puzzleId: row.PuzzleId,
        gameId: row.GameId,
        fen: row.FEN,
        moves: row.Moves.split(" "),
        rating: row.Rating,
        popularity: row.Popularity,
        nbPlays: row.NbPlays,
        themes: row.Themes,
      });
    }
  }
}

const selected = [];
for (const band of bands) {
  const eligible = [...unique.values()]
    .filter((row) => row.rating >= band.min && row.rating < band.max)
    .sort((a, b) => b.popularity - a.popularity || b.nbPlays - a.nbPlays || a.puzzleId.localeCompare(b.puzzleId));
  if (eligible.length < band.count) {
    throw new Error(`Need ${band.count} puzzles in ${band.min}+ rating band; found ${eligible.length}`);
  }
  selected.push(...eligible.slice(0, band.count));
}

fs.writeFileSync("assets/db/endgames-lichess-puzzles.json", `${JSON.stringify(selected, null, 2)}\n`);
console.log(JSON.stringify({
  selected: selected.length,
  ratingBands: Object.fromEntries(bands.map((band) => [
    `${band.min}-${Number.isFinite(band.max) ? band.max - 1 : "plus"}`,
    selected.filter((row) => row.rating >= band.min && row.rating < band.max).length,
  ])),
}, null, 2));

async function fetchPage(offset) {
  const url = new URL(sourceUrl);
  for (const [key, value] of Object.entries({
    dataset: "Lichess/chess-puzzles",
    config: "default",
    split: "train",
    query: "endgame",
    offset: String(offset),
    length: "100",
  })) {
    url.searchParams.set(key, value);
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Puzzle dataset request failed (${response.status})`);
  return response.json();
}
