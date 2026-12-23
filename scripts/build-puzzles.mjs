/**
 * Woodpecker puzzle-set generator.
 *
 * Streams the Lichess puzzle database (CC0, https://database.lichess.org) and derives:
 *   - src/lib/data/puzzles-easy.ts / puzzles-normal.ts / puzzles-hard.ts
 *   - src/lib/data/puzzle-index.ts        category metadata (kept sets per difficulty)
 *   - assets/db/puzzles-audit.json        theme inventory, band math, dropped categories
 * The raw snapshot is cached in scripts/cache/lichess/ (keyed by file name), so later
 * runs cost nothing. The app itself never fetches puzzles.
 *
 * Run:  node scripts/build-puzzles.mjs [--refresh] [--download-only]
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { PassThrough, Transform } from "node:stream";
import { request } from "node:https";
import { createInterface } from "node:readline";
import { createZstdDecompress } from "node:zlib";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Chess } from "chess.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_DIR = path.join(ROOT, "scripts", "cache", "lichess");
export const SNAPSHOT = "lichess_db_puzzle.csv.zst";
export const SNAPSHOT_URL = `https://database.lichess.org/${SNAPSHOT}`;
const CACHE_FILE = path.join(CACHE_DIR, SNAPSHOT);

/** Fixed Lichess-rating bands; the audit may widen them symmetrically (see widenBands). */
export const BASE_BANDS = { easyMax: 1100, hardMin: 1701 };
export const SET_SIZE = 100;

/** Mate depth categories, in assignment order after the direction mates. */
export const DEPTH_CATEGORIES = [
  { id: "mate-in-1", label: "Mate in 1", themes: ["mateIn1"] },
  { id: "mate-in-2", label: "Mate in 2", themes: ["mateIn2"] },
  { id: "mate-in-3", label: "Mate in 3", themes: ["mateIn3"] },
  { id: "mate-in-4-plus", label: "Mate in 4+", themes: ["mateIn4", "mateIn5"] },
];

/**
 * Tactic categories in priority order (first match wins). Aliases cover the
 * theme spellings seen across Lichess snapshots; the audit records which
 * alias actually matched, and any category whose theme never appears in the
 * inventory is dropped and logged instead of silently shipping empty.
 */
export const TACTIC_CATEGORIES = [
  { id: "fork", label: "Fork", themes: ["fork"] },
  { id: "skewer", label: "Skewer", themes: ["skewer"] },
  { id: "x-ray", label: "X-Ray Attack", themes: ["xRayAttack", "xray", "xRay"] },
  { id: "discovered-attack", label: "Discovered Attack", themes: ["discoveredAttack"] },
  { id: "deflection", label: "Deflection", themes: ["deflection"] },
  { id: "overloading", label: "Overloading", themes: ["overloading", "overloaded"] },
  { id: "attraction", label: "Attraction", themes: ["attraction"] },
  { id: "clearance", label: "Clearance", themes: ["clearance"] },
  { id: "attacking-f2f7", label: "Attacking f2/f7", themes: ["attackingF2F7"] },
  { id: "sacrifice", label: "Sacrifice", themes: ["sacrifice"] },
  { id: "destruction-of-guard", label: "Destruction of Guard", themes: ["capturingDefender", "captureTheDefender", "destruction", "destructionOfGuard"] },
  // Conditional: only kept when the snapshot actually tags them. `trappedPiece`
  // is a different concept and is deliberately not a stand-in for a trap theme.
  { id: "pinning", label: "Pinning", themes: ["pin"], conditional: true },
  { id: "perpetual-check", label: "Perpetual Check", themes: ["perpetualCheck"], conditional: true },
  { id: "counter-attack", label: "Counter Attack", themes: ["counterAttack", "counterattack"], conditional: true },
  { id: "trap", label: "Trap", themes: ["trap"], conditional: true },
];

export const DIRECTION_CATEGORIES = [
  { id: "diagonal-mate", label: "Diagonal Mate" },
  { id: "vertical-mate", label: "Vertical Mate" },
];

const OPENING_CATEGORY = {
  id: "opening",
  label: "Opening · Lines, Files, Ranks & Squares",
  themes: ["opening", "lines", "files", "ranks", "squares"],
};

export const DIFFICULTIES = ["easy", "normal", "hard"];

// --- Pure helpers (unit-tested offline) ---------------------------------------

export function bandOf(rating, bands = BASE_BANDS) {
  if (rating < bands.easyMax) return "easy";
  if (rating < bands.hardMin) return "normal";
  return "hard";
}

/** Most-played first is most reliable; PuzzleId breaks ties so runs are deterministic. */
export function compareRows(a, b) {
  return b.nbPlays - a.nbPlays || b.popularity - a.popularity || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function selectTop(rows, n = SET_SIZE) {
  return [...rows].sort(compareRows).slice(0, n);
}

function applyUci(chess, uci) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

/**
 * Direction-mate classification on the final position of a solution.
 * The mating piece is the one the last solution move left on its target square:
 * a bishop/queen delivering along a diagonal is a diagonal mate, a rook/queen
 * delivering down the king's file is a vertical mate. Anything else — a knight,
 * a pawn, a rank mate, or a discovered check where the moved piece never
 * attacks the king at all — classifies as neither and falls through to the
 * depth categories.
 */
export function classifyDirection(chess, lastUci) {
  const to = lastUci.slice(2, 4);
  const piece = chess.get(to);
  if (!piece) return null;
  if (piece.type !== "b" && piece.type !== "q" && piece.type !== "r") return null;
  let kingSq = null;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.type === "k" && sq.color !== piece.color) kingSq = sq.square;
    }
  }
  if (!kingSq) return null;
  const df = Math.abs(kingSq.charCodeAt(0) - to.charCodeAt(0));
  const dr = Math.abs(Number(kingSq[1]) - Number(to[1]));
  const diagonal = df === dr && df > 0;
  const file = df === 0 && dr > 0;
  if (diagonal && piece.type !== "b" && piece.type !== "q") return null;
  if (file && piece.type !== "r" && piece.type !== "q") return null;
  if (!diagonal && !file) return null;
  // The delivering piece must actually attack along that line: a discovered
  // check from behind it leaves the squares between piece and king occupied.
  const stepF = Math.sign(kingSq.charCodeAt(0) - to.charCodeAt(0));
  const stepR = Math.sign(Number(kingSq[1]) - Number(to[1]));
  let f = to.charCodeAt(0) + stepF;
  let r = Number(to[1]) + stepR;
  while (`${String.fromCharCode(f)}${r}` !== kingSq) {
    if (chess.get(`${String.fromCharCode(f)}${r}`)) return null;
    f += stepF;
    r += stepR;
  }
  return diagonal ? "diagonal" : "vertical";
}

const MATE_THEMES = new Set(["mate", "mateIn1", "mateIn2", "mateIn3", "mateIn4", "mateIn5"]);

/**
 * Normalize one raw CSV row: the Lichess FEN sits before the opponent's setup
 * move and Moves[0] is that move, so the player-to-move position is one ply in
 * and the stored solution is everything after it. Returns null when the row
 * does not replay legally end to end.
 */
export function normalizeRow(row) {
  const ucis = row.moves.split(" ").filter(Boolean);
  if (ucis.length < 2) return null;
  let chess;
  try {
    chess = new Chess(row.fen);
    applyUci(chess, ucis[0]);
  } catch {
    return null;
  }
  const fen = chess.fen();
  const side = chess.turn();
  const solution = ucis.slice(1);
  try {
    for (const uci of solution) applyUci(chess, uci);
  } catch {
    return null;
  }
  const themes = row.themes.split(" ").filter(Boolean);
  // Theme check first: isCheckmate generates every legal move, far too costly
  // to run on tactic candidates that can never be mate categories.
  const isMate = themes.some((theme) => MATE_THEMES.has(theme)) && chess.isCheckmate();
  return {
    id: row.id,
    fen,
    side,
    moves: solution,
    rating: row.rating,
    popularity: row.popularity,
    nbPlays: row.nbPlays,
    themes,
    isMate,
    direction: isMate ? classifyDirection(chess, solution[solution.length - 1]) : null,
  };
}

/**
 * Priority assignment: direction mates first (they must outrank the depth
 * mates or the direction sets starve), then mate depth, then the tactics in
 * their locked order. A normalized puzzle without a category returns null.
 */
export function assignCategory(puzzle, tacticCategories = TACTIC_CATEGORIES) {
  if (puzzle.isMate && puzzle.direction === "diagonal") return "diagonal-mate";
  if (puzzle.isMate && puzzle.direction === "vertical") return "vertical-mate";
  if (puzzle.isMate) {
    for (const depth of DEPTH_CATEGORIES) {
      if (depth.themes.some((theme) => puzzle.themes.includes(theme))) return depth.id;
    }
  }
  for (const tactic of tacticCategories) {
    if (tactic.themes.some((theme) => puzzle.themes.includes(theme))) return tactic.id;
  }
  return null;
}

/** Parse one CSV line (the puzzle dump has no quoted commas). */
export function parseCsvLine(line) {
  const cols = line.split(",");
  if (cols.length < 9) return null;
  const [id, fen, moves, rating, , popularity, nbPlays, themes] = cols;
  if (!id || !fen || !moves) return null;
  return {
    id,
    fen,
    moves,
    rating: Number(rating) || 0,
    popularity: Number(popularity) || 0,
    nbPlays: Number(nbPlays) || 0,
    themes: themes ?? "",
  };
}

// --- Streaming pool -------------------------------------------------------------

const MATE_POOLS = { mateIn1: 12000, mateIn2: 12000, mateIn3: 8000, mateIn4: 4000, mateIn5: 4000 };
const TACTIC_POOL = 2500;
// f2/f7 attacks and sacrifices are usually also mates or higher-priority
// tactics, so their top-by-plays pools need to reach much deeper for the
// tail that survives priority assignment to fill a set.
const THEME_POOLS = { attackingF2F7: 20000, sacrifice: 20000 };

/** Per-depth mate pools: one shared mate pool starves shallow depth cells once direction mates are extracted first. */
function poolLimit(poolKey) {
  if (poolKey in MATE_POOLS) return MATE_POOLS[poolKey];
  return THEME_POOLS[poolKey] ?? TACTIC_POOL;
}

function trimPools(pools) {
  for (const [key, rows] of pools) {
    const limit = poolLimit(key.slice(key.indexOf("|") + 1));
    if (rows.length > limit * 2) pools.set(key, rows.sort(compareRows).slice(0, limit));
  }
}

async function downloadSnapshot() {
  mkdirSync(CACHE_DIR, { recursive: true });
  console.log(`downloading ${SNAPSHOT_URL}`);
  await new Promise((resolve, reject) => {
    const req = request(SNAPSHOT_URL, { headers: { "User-Agent": "oe-chess-puzzle-db/1.0 (build-time)" }, timeout: 120_000 }, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} for ${SNAPSHOT_URL} (expected the lichess_db_puzzle.csv.zst snapshot)`));
        res.resume();
        return;
      }
      const out = createWriteStream(CACHE_FILE);
      res.pipe(out);
      out.on("finish", resolve);
      out.on("error", reject);
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
  console.log(`cached ${CACHE_FILE}`);
}

/**
 * Frame-aware splitter for Lichess zstd snapshots. The snapshots are
 * concatenated standard frames (32 MiB of output each) with a skippable
 * frame before every one; Node's zstd decoder rejects skippable magic
 * ("Unknown frame descriptor") and silently stops after the first standard
 * frame, so neither a plain pipe nor skipping skippables alone works. This
 * Transform parses frame/block boundaries, drops skippable frames, and
 * emits each standard frame as one Buffer for a fresh decompressor.
 */
export function createZstdFrameSplitter() {
  let state = "magic"; // magic | skipSize | skipPayload | stdDescriptor | stdHeader | blockHeader | blockPayload | checksumPayload
  let need = 4;
  let skipLeft = 0;
  let headerLeft = 0;
  let blockLeft = 0;
  let blockLast = false;
  let frameChunks = [];
  let frameChecksum = false;
  let checksumLeft = 0;

  function headerTotal(descriptor) {
    const fcsFlag = descriptor >> 6;
    const singleSegment = (descriptor >> 5) & 1;
    const dictFlag = descriptor & 3;
    const dictBytes = [0, 1, 2, 4][dictFlag];
    const fcsBytes = fcsFlag === 0 ? (singleSegment ? 1 : 0) : fcsFlag === 1 ? 2 : fcsFlag === 2 ? 4 : 8;
    return 1 + (singleSegment ? 0 : 1) + dictBytes + fcsBytes;
  }

  return new Transform({
    readableObjectMode: true,
    transform(chunk, _encoding, callback) {
      const out = [];
      const buf = this._leftover?.length ? Buffer.concat([this._leftover, chunk]) : chunk;
      this._leftover = Buffer.alloc(0);
      let offset = 0;
      const avail = () => buf.length - offset;
      while (offset < buf.length) {
        if (state === "magic" || state === "skipSize" || state === "stdDescriptor" || state === "blockHeader") {
          if (avail() < need) break;
          const bytes = buf.subarray(offset, offset + need);
          offset += need;
          if (state === "magic") {
            const magic = bytes.readUInt32LE(0);
            if (magic >= 0x184d2a50 && magic <= 0x184d2a5f) {
              state = "skipSize";
              need = 4;
            } else if (magic === 0xfd2fb528) {
              frameChunks.push(bytes);
              state = "stdDescriptor";
              need = 1;
            } else {
              callback(new Error(`unexpected zstd frame magic 0x${magic.toString(16)}`));
              return;
            }
          } else if (state === "skipSize") {
            skipLeft = bytes.readUInt32LE(0);
            state = skipLeft ? "skipPayload" : "magic";
            need = 4;
          } else if (state === "stdDescriptor") {
            frameChunks.push(bytes);
            frameChecksum = (bytes[0] & 4) !== 0;
            headerLeft = headerTotal(bytes[0]) - 1;
            if (headerLeft > 0) {
              state = "stdHeader";
            } else {
              state = "blockHeader";
              need = 3;
            }
          } else if (state === "blockHeader") {
            frameChunks.push(bytes);
            const value = bytes[0] | (bytes[1] << 8) | (bytes[2] << 16);
            blockLast = (value & 1) === 1;
            const type = (value >> 1) & 3;
            blockLeft = type === 1 ? 1 : value >> 3;
            state = "blockPayload";
          }
          continue;
        }
        if (state === "skipPayload") {
          const take = Math.min(avail(), skipLeft);
          offset += take;
          skipLeft -= take;
          if (!skipLeft) {
            state = "magic";
            need = 4;
          }
          continue;
        }
        if (state === "stdHeader") {
          const take = Math.min(avail(), headerLeft);
          frameChunks.push(buf.subarray(offset, offset + take));
          offset += take;
          headerLeft -= take;
          if (!headerLeft) {
            state = "blockHeader";
            need = 3;
          }
          continue;
        }
        if (state === "checksumPayload") {
          const take = Math.min(avail(), checksumLeft);
          frameChunks.push(buf.subarray(offset, offset + take));
          offset += take;
          checksumLeft -= take;
          if (!checksumLeft) {
            out.push(Buffer.concat(frameChunks));
            frameChunks = [];
            state = "magic";
            need = 4;
          }
          continue;
        }
        // blockPayload
        const take = Math.min(avail(), blockLeft);
        frameChunks.push(buf.subarray(offset, offset + take));
        offset += take;
        blockLeft -= take;
        if (!blockLeft) {
          if (blockLast && frameChecksum) {
            checksumLeft = 4;
            state = "checksumPayload";
          } else if (blockLast) {
            out.push(Buffer.concat(frameChunks));
            frameChunks = [];
            state = "magic";
            need = 4;
          } else {
            state = "blockHeader";
            need = 3;
          }
        }
      }
      // Carry any unconsumed tail (a partial magic/header) into the next chunk.
      this._leftover = offset < buf.length ? buf.subarray(offset) : Buffer.alloc(0);
      for (const part of out) this.push(part);
      callback();
    },
    flush(callback) {
      callback();
    },
  });
}

async function scanSnapshot(tacticCategories) {
  const wanted = new Set();
  for (const tactic of tacticCategories) for (const theme of tactic.themes) wanted.add(theme);
  const pools = new Map();
  const inventory = new Map();
  let rows = 0;
  let headerSeen = false;

  const splitter = createZstdFrameSplitter();
  const input = createReadStream(CACHE_FILE, { highWaterMark: 1 << 20 });
  input.pipe(splitter);
  const out = new PassThrough();
  const rl = createInterface({ input: out, crlfDelay: Infinity });
  let streamError = null;
  const fail = (error) => {
    streamError ??= error;
    out.destroy();
    splitter.destroy();
    input.destroy();
  };
  input.on("error", fail);
  splitter.on("error", fail);
  // One decompressor per frame: Node's stops at the end of the first frame.
  const pump = (async () => {
    for await (const frame of splitter) {
      const dec = createZstdDecompress();
      const parts = [];
      dec.on("data", (chunk) => parts.push(chunk));
      const done = new Promise((resolve, reject) => {
        dec.on("end", resolve);
        dec.on("error", reject);
      });
      dec.end(frame);
      await done;
      out.write(Buffer.concat(parts));
    }
    out.end();
  })();
  pump.catch(fail);

  for await (const line of rl) {
    if (!line) continue;
    if (!headerSeen) {
      headerSeen = true;
      continue;
    }
    const row = parseCsvLine(line);
    if (!row) continue;
    rows += 1;
    const band = bandOf(row.rating);
    for (const theme of row.themes.split(" ").filter(Boolean)) {
      const entry = inventory.get(theme) ?? { total: 0, easy: 0, normal: 0, hard: 0 };
      entry.total += 1;
      entry[band] += 1;
      inventory.set(theme, entry);
    }
    const themes = row.themes.split(" ");
    const hits = [...new Set(themes.filter((theme) => wanted.has(theme)))];
    const keys = hits.map((theme) => `${band}|${theme}`);
    for (const theme of themes) {
      if (theme in MATE_POOLS) keys.push(`${band}|${theme}`);
    }
    if (keys.length === 0) continue;
    for (const key of keys) {
      const pool = pools.get(key) ?? [];
      pool.push(row);
      pools.set(key, pool);
    }
    if (rows % 250_000 === 0) {
      trimPools(pools);
      console.log(`  scanned ${rows.toLocaleString()} rows`);
    }
  }
  if (streamError) throw streamError;
  input.destroy();
  splitter.destroy();
  out.destroy();
  // Final trim: the last partial window pushed past the periodic limits.
  for (const [key, pool] of pools) {
    const limit = poolLimit(key.slice(key.indexOf("|") + 1));
    if (pool.length > limit) pools.set(key, pool.sort(compareRows).slice(0, limit));
  }
  console.log(`scanned ${rows.toLocaleString()} puzzle rows`);
  return { pools, inventory };
}

// --- Assignment + selection -------------------------------------------------------

function assignAll(candidates, bands, tacticCategories) {
  const cells = new Map();
  for (const row of candidates) {
    const category = assignCategory(row, tacticCategories);
    if (!category) continue;
    const key = `${bandOf(row.rating, bands)}|${category}`;
    const cell = cells.get(key) ?? [];
    cell.push(row);
    cells.set(key, cell);
  }
  return cells;
}

/** Category ids that must survive: every direction/depth mate cell. */
function coreShortfalls(cells) {
  const core = [...DIRECTION_CATEGORIES.map((c) => c.id), ...DEPTH_CATEGORIES.map((c) => c.id)];
  const short = [];
  for (const difficulty of DIFFICULTIES) {
    for (const category of core) {
      if ((cells.get(`${difficulty}|${category}`) ?? []).length < SET_SIZE) short.push({ difficulty, category });
    }
  }
  return short;
}

/**
 * Fallback when a core mate cell is short: move the band edges so the short
 * band borrows its nearest-rated neighbours, keeping the bands a partition.
 * One band per step — widening every short band at once nets to zero.
 */
function widenOneBand(bands, difficulty) {
  const next = { ...bands };
  if (difficulty === "easy") next.easyMax += 100;
  else if (difficulty === "hard") next.hardMin -= 100;
  else {
    next.easyMax -= 100;
    next.hardMin += 100;
  }
  return next;
}

function emit(keptCells, tacticCategories) {
  const meta = [];
  for (const difficulty of DIFFICULTIES) {
    const rows = [];
    for (const [key, cell] of keptCells) {
      const [diff, category] = key.split("|");
      if (diff !== difficulty) continue;
      const def = [...DIRECTION_CATEGORIES, ...DEPTH_CATEGORIES, ...tacticCategories].find((c) => c.id === category);
      meta.push({ difficulty, category, label: def?.label ?? category, themes: def?.themes ?? null, count: cell.length });
      for (const row of cell) {
        rows.push({
          id: row.id,
          fen: row.fen,
          side: row.side,
          moves: row.moves,
          rating: row.rating,
          category,
          difficulty,
          themes: row.themes,
        });
      }
    }
    rows.sort(compareRows);
    const name = difficulty === "easy" ? "PUZZLES_EASY" : difficulty === "normal" ? "PUZZLES_NORMAL" : "PUZZLES_HARD";
    const body = rows.map((row) => `  ${JSON.stringify(row)},`).join("\n");
    writeFileSync(
      path.join(ROOT, "src", "lib", "data", `puzzles-${difficulty}.ts`),
      `// Generated by scripts/build-puzzles.mjs from ${SNAPSHOT} (Lichess puzzle database, CC0) — do not edit by hand.\n` +
        `import type { Puzzle } from "../chess/types";\n\n` +
        `export const ${name}: Puzzle[] = [\n${body}\n];\n`,
    );
  }
  for (const difficulty of DIFFICULTIES) {
    meta.push({ difficulty, category: OPENING_CATEGORY.id, label: OPENING_CATEGORY.label, themes: OPENING_CATEGORY.themes, count: SET_SIZE });
  }
  const categoryById = new Map([...DIRECTION_CATEGORIES, ...DEPTH_CATEGORIES, ...tacticCategories, OPENING_CATEGORY].map((c) => [c.id, c]));
  const keptIds = [...new Set(meta.map((row) => row.category))];
  const ordered = [OPENING_CATEGORY, ...DIRECTION_CATEGORIES, ...DEPTH_CATEGORIES, ...tacticCategories].map((c) => c.id).filter((id) => keptIds.includes(id));
  writeFileSync(
    path.join(ROOT, "src", "lib", "data", "puzzle-index.ts"),
    `// Generated by scripts/build-puzzles.mjs from ${SNAPSHOT} (Lichess puzzle database, CC0) — do not edit by hand.\n` +
      `import type { PuzzleCategory, PuzzleDifficulty } from "../chess/types";\n\n` +
      `export type PuzzleSetMeta = { difficulty: PuzzleDifficulty; category: PuzzleCategory; label: string; themes: string[] | null; count: number };\n\n` +
      `export const PUZZLE_CATEGORY_LABELS: Record<PuzzleCategory, string> = ${JSON.stringify(Object.fromEntries(ordered.map((id) => [id, categoryById.get(id)?.label ?? id])), null, 1)};\n\n` +
      `export const PUZZLE_SETS: PuzzleSetMeta[] = ${JSON.stringify(meta, null, 1)};\n`,
  );
  console.log(`emitted ${meta.length} sets (${keptCells.size} cells)`);
}

export async function main(argv) {
  const args = { refresh: argv.includes("--refresh"), downloadOnly: argv.includes("--download-only") };
  if (args.refresh || !existsSync(CACHE_FILE)) await downloadSnapshot();
  if (args.downloadOnly) return;

  // Conditional tactics only join when the snapshot really tags them.
  const { pools, inventory } = await scanSnapshot(TACTIC_CATEGORIES);
  const inventoryThemes = new Set(inventory.keys());
  const tacticCategories = TACTIC_CATEGORIES.filter((tactic) => tactic.themes.some((theme) => inventoryThemes.has(theme))).map((tactic) => ({
    ...tactic,
    themes: tactic.themes.filter((theme) => inventoryThemes.has(theme)),
  }));
  const keptTacticIds = new Set(tacticCategories.map((tactic) => tactic.id));
  const droppedThemes = TACTIC_CATEGORIES.filter((tactic) => !keptTacticIds.has(tactic.id)).map((tactic) => ({
    category: tactic.id,
    label: tactic.label,
    reason: `no Lichess theme ${tactic.themes.join("/")} in ${SNAPSHOT}`,
  }));

  // Dedupe pooled rows by PuzzleId, normalize, and drop anything illegal.
  const pooled = new Map();
  for (const rows of pools.values()) for (const row of rows) pooled.set(row.id, row);
  const seenFen = new Set();
  const candidates = [];
  const mateDirectionByBand = {};
  let rejected = 0;
  let normalizedCount = 0;
  for (const row of pooled.values()) {
    normalizedCount += 1;
    if (normalizedCount % 25_000 === 0) console.log(`  normalized ${normalizedCount.toLocaleString()} / ${pooled.size.toLocaleString()} pooled`);
    const normalized = normalizeRow(row);
    if (!normalized || seenFen.has(normalized.fen)) {
      rejected += 1;
      continue;
    }
    seenFen.add(normalized.fen);
    candidates.push(normalized);
    if (normalized.isMate) {
      const depth = DEPTH_CATEGORIES.find((entry) => entry.themes.some((theme) => normalized.themes.includes(theme)));
      const key = `${bandOf(normalized.rating)}|${depth?.id ?? "mate"}|${normalized.direction ?? "neither"}`;
      mateDirectionByBand[key] = (mateDirectionByBand[key] ?? 0) + 1;
    }
  }
  console.log(`pooled ${pooled.size.toLocaleString()} candidates; ${candidates.length.toLocaleString()} normalized (${rejected.toLocaleString()} rejected/deduped)`);

  let bands = { ...BASE_BANDS };
  let cells = assignAll(candidates, bands, tacticCategories);
  let widenSteps = 0;
  // Fallback order: widen bands one at a time, then (only if that leaves core
  // cells short) restrict direction mates to mateIn2+, then drop cells.
  let shortfalls = coreShortfalls(cells);
  while (shortfalls.length && widenSteps < 6) {
    bands = widenOneBand(bands, shortfalls[0].difficulty);
    cells = assignAll(candidates, bands, tacticCategories);
    widenSteps += 1;
    shortfalls = coreShortfalls(cells);
    console.log(`widened bands to ${JSON.stringify(bands)}; core shortfalls: ${shortfalls.length}`);
  }
  let restrictDirection = false;
  if (shortfalls.length) {
    const restricted = candidates.filter((row) => {
      if (!row.isMate || !row.direction) return true;
      return row.themes.some((theme) => ["mateIn2", "mateIn3", "mateIn4", "mateIn5"].includes(theme));
    });
    const restrictedCells = assignAll(restricted, bands, tacticCategories);
    const restrictedShortfalls = coreShortfalls(restrictedCells);
    console.log(`direction restricted to mateIn2+: core shortfalls ${restrictedShortfalls.length} (was ${shortfalls.length})`);
    if (restrictedShortfalls.length < shortfalls.length) {
      restrictDirection = true;
      cells = restrictedCells;
      shortfalls = restrictedShortfalls;
    }
  }

  const keptCells = new Map();
  const cellAudit = [];
  for (const difficulty of DIFFICULTIES) {
    for (const def of [...DIRECTION_CATEGORIES, ...DEPTH_CATEGORIES, ...tacticCategories]) {
      const available = cells.get(`${difficulty}|${def.id}`) ?? [];
      if (available.length >= SET_SIZE) {
        const selected = selectTop(available, SET_SIZE);
        keptCells.set(`${difficulty}|${def.id}`, selected);
        cellAudit.push({ difficulty, category: def.id, available: available.length, selected: selected.length, kept: true });
        if ((def.id.includes("-mate") || def.id.startsWith("mate-in")) && selected.some((row) => !row.isMate)) {
          throw new Error(`non-mate puzzle selected into ${difficulty}|${def.id}`);
        }
      } else {
        cellAudit.push({
          difficulty,
          category: def.id,
          available: available.length,
          selected: 0,
          kept: false,
          reason: `only ${available.length} puzzles after priority assignment${restrictDirection ? " (direction restricted to mateIn2+)" : ""}`,
        });
      }
    }
  }

  const audit = {
    generatedAt: Date.now(),
    source: { file: SNAPSHOT, url: SNAPSHOT_URL, licence: "CC0 1.0 (database.lichess.org)" },
    bands,
    baseBands: BASE_BANDS,
    widenSteps,
    restrictDirectionToMateIn2Plus: restrictDirection,
    setSize: SET_SIZE,
    themeInventory: [...inventory.entries()].map(([theme, counts]) => ({ theme, ...counts })).sort((a, b) => b.total - a.total),
    mateDirectionByBand,
    droppedThemeCategories: droppedThemes,
    cells: cellAudit,
    totals: {
      pooled: pooled.size,
      normalized: candidates.length,
      rejected,
      keptSets: keptCells.size,
      keptPuzzles: [...keptCells.values()].reduce((sum, rows) => sum + rows.length, 0),
    },
  };
  mkdirSync(path.join(ROOT, "assets", "db"), { recursive: true });
  writeFileSync(path.join(ROOT, "assets", "db", "puzzles-audit.json"), JSON.stringify(audit, null, 2));
  emit(keptCells, tacticCategories);
  for (const dropped of droppedThemes) console.log(`dropped theme category ${dropped.category}: ${dropped.reason}`);
  for (const cell of cellAudit.filter((c) => !c.kept)) console.log(`dropped cell ${cell.difficulty}|${cell.category}: ${cell.reason}`);
  console.log(`audit written; kept ${audit.totals.keptSets} sets / ${audit.totals.keptPuzzles} puzzles`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
