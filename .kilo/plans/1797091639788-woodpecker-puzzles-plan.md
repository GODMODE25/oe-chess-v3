# Woodpecker Puzzles — Implementation Plan

## Goal

A "Woodpecker" training section: sets of 100 puzzles in one motif + difficulty, solved against the clock, missed puzzles re-queued until solved, completed sets banked with time/miss stats and repeated for speed (the Axel Smith Woodpecker Method loop).

## Locked decisions

- **Source:** Lichess puzzle database, filtered at build time (script below). No runtime fetching; app stays offline-first.
- **Bands (fixed Lichess rating):** Easy `< 1100`, Normal `1100–1700`, Hard `> 1700`. Build audit may widen a band symmetrically if a kept cell falls short of 100.
- **Assignment:** each puzzle belongs to exactly one set. Priority order (first match wins):
  1. `diagonal-mate`, 2. `vertical-mate` (custom-detected, see below — must rank above depth mates or they starve),
  3. `mate-in-1`, `mate-in-2`, `mate-in-3`, `mate-in-4+` (Lichess `mateIn1/2/3`, `mateIn4|mateIn5`),
  4. tactics in this order: Fork, Skewer, X-Ray, Discovered Attack, Deflection, Overloading, Attraction, Clearance, Attacking f2/f7, Sacrifice, Destruction of Guard (`captureTheDefender`), then Pinning / Perpetual Check / Counter Attack / Trap **only if** the DB actually tags them.
- **Dropped as similar/unavailable:** Double Attack (subsumed by Fork), Trap unless a real `trap` theme exists (`trappedPiece` is a different concept — do not substitute). Any category with <100 puzzles in any difficulty cell after priority assignment is dropped entirely and logged (user rule: disregard similar/unavailable motifs). Fallback order if a core mate cell is short: widen bands → restrict direction-mates to mateIn2+ pool → drop the direction category.
- **Session protocol (strict Woodpecker):** wrong move ⇒ puzzle missed, correct line revealed, puzzle re-queued to the end of the set queue; set completes only when all 100 are solved at least once; every miss counts. Set timer + per-puzzle timer run throughout. Optional Analyze (eval bar/arrow) unlocks only after a puzzle resolves — never mid-solve.

## Category math

6 mate categories + up to 12 tactic categories = up to 18 sets per difficulty × 3 difficulties × 100 = up to 5,400 puzzles (fewer after availability drops). Final set list is whatever survives the build audit — the audit report (below) is the source of truth, committed to the repo.

## Data pipeline — `scripts/build-puzzles.mjs` (new)

Follow `scripts/fetch-lichess-openings.mjs` conventions (cache in `scripts/cache/lichess/`, `node:https` download, `createZstdDecompress`, exported pure helpers + `scripts/build-puzzles.test.mjs`).

1. Download/cache `lichess_db_puzzle_*.csv.zst` from database.lichess.org; stream rows.
2. **Theme inventory first:** count themes present + per-theme counts per rating band. Print/emit the audit; confirm which of Pinning/Perpetual Check/Counter Attack/Trap exist. Verify licence terms for redistribution in the bundled subset and note them in the audit file.
3. **Normalize each candidate:** Lichess FEN is before the opponent's setup move and `Moves[0]` is that move. Apply it with chess.js → stored `fen` (player to move), `side`, remaining UCI solution (player, opponent, player…). Reject anything that doesn't replay legally end-to-end.
4. **Direction-mate detection (deterministic):** replay full solution; on the final position find the delivering attacker relative to the mated king — bishop/queen on a diagonal ⇒ diagonal; rook/queen on the king's file ⇒ vertical; rank/knight/pawn/discovered ⇒ neither (falls through to depth categories).
5. **Band + priority-assign** per locked rules; dedupe by PuzzleId and by resulting FEN.
6. **Select** exactly 100 per kept cell: highest Popularity/NbPlays first (most-played = most reliable), tie-break PuzzleId. Deterministic output.
7. **Emit:**
   - `src/lib/data/puzzles-easy.ts`, `puzzles-normal.ts`, `puzzles-hard.ts` (generated; header says so) — `Puzzle[]`: `{ id, fen, side, moves: string[] (UCI), rating, category, difficulty, themes: string[] }`.
   - `assets/db/puzzles-audit.json` — bands, per-cell counts before/after selection, dropped categories + reasons, source snapshot name/date (provenance, like `openings-stats.json`).
   - Category metadata (ids, labels, Lichess theme mapping, counts) exported from a small `src/lib/data/puzzle-index.ts` (generated alongside).

## Runtime types & storage

`src/lib/chess/types.ts`:
- `NavId += "puzzles"`; `PuzzleDifficulty = "easy" | "normal" | "hard"`; `Puzzle` type (above); `Puzzle` category ids as string union matching generated metadata.
- `PuzzleSet = { id: `${difficulty}:${category}`, difficulty, category, cycles, bestTimeMs: number|null, lastTimeMs: number|null, lastMisses: number|null, flawlessCycles, solvedTotal, updatedAt }`
- `PuzzleAttempt = { id, setId, startedAt, finishedAt, timeMs, misses, flawless, solved }` (per completed cycle).
- `SyncEnvelope` += optional `puzzleSets?`, `puzzleAttempts?` (absent ⇒ `[]` on import — back-compatible, no version bump needed if import defaults are handled; check `importEnvelope`).
- `Prefs` += `puzzleDifficulty?` (dashboard shelf tab, mirrors `openingsTab`).

`src/lib/chess/store.ts`: state `puzzleSets`, `puzzleAttempts` (cap retained attempts, e.g. latest 300, mirroring attempts handling); action `recordPuzzleAttempt(attempt)` updates set stats (cycles+1, best/last time, flawless++ when misses=0) + `touchSync`; wire through `envelopeOf`, `snapshotOf`, import/merge paths exactly like `attempts`.

`src/lib/chess/puzzles.ts` (new, pure + unit-tested in `puzzles.test.ts`):
- Session reducer/state machine: `createSession(setId, puzzles)`, queue with requeue-on-miss, `applyUserMove(uci)` → `correct | wrong | solved | setComplete`, expected-move lookup incl. promotion suffix, stats (misses, solvedCount, flawless-so-far), timers derived from timestamps (no interval state in the reducer).

## UI — `src/components/chess/PuzzlesView.tsx` (new)

One view, two modes like `EndgamesView` (browse/dashboard ↔ session):

- **Dashboard:** difficulty shelf tabs (Easy/Normal/Hard, persisted in prefs) → grid of category cards (100-puzzle sets): label, cycles, best time, last misses, flawless badge. Header stats: sets banked, flawless sets, total solved.
- **Session:** clone the Endgames Trainer layout contract, including the hard-won mobile rules: width-anchored square board (`aspect-square flex-none max-h-full` below `lg`, centered group), `SeatColumn` shrink-0 (opponent seat named by category, rating = puzzle rating), fixed-height status strip (`h-7`) so thinking/miss text can never move the board, icon actions on mobile / text on desktop.
  - Board: existing `Board` interactive strict via `onMove(from,to,promotion)`; compare UCI to expected solution ply. Correct ⇒ opponent reply auto-plays from stored solution after ~450ms. Final ply ⇒ solved feedback (`playTone`), advance. Wrong ⇒ miss: reveal solution arrow + status line ("Best was …"), requeue, advance after a beat. Promotion via Board's built-in picker; compare including promotion letter.
  - Chrome: set timer + puzzle timer, progress "37 / 100 solved · 4 missed", buttons: Hint-less by design; Pause/Exit, Analyze toggle (EvalBar + engine panel, only when puzzle resolved), Flip orientation. Desktop side panel: set stats + captured list of missed puzzle numbers; mobile: same in the Trainer-style popup sheet.
  - Completion modal (Trainer `settled` pattern): time, misses, flawless badge; actions Repeat set / Back to Puzzles. Banks via `recordPuzzleAttempt` exactly once.
  - Exit mid-set: confirm-free (Trainer pattern), nothing banked.

## Integration points

- `Shell.tsx`: NAV entry "Puzzles" (lucide `Puzzle` icon), render branch, `nav === "puzzles"` gets the full-height/no-scroll main treatment like endgames.
- `LandingView.tsx`: section card (Play-style entry).
- Data loading: dashboard imports only `puzzle-index` metadata statically; puzzle arrays load via dynamic `import()` per difficulty on set start (check bundle: main chunk must not grow by the ~600KB data).
- Sound: reuse `playTone` (move/capture/illegal/check) like Trainer.

## Validation

1. `node scripts/build-puzzles.mjs` audit: every kept cell == 100; dropped categories listed with reasons; spot-check 3 puzzles per mate category replay to mate.
2. Unit tests: script helpers (band edges, normalize first-ply, direction classification incl. discovered-check exclusion, priority assignment, selection determinism) + `puzzles.test.ts` (requeue loop, completion, flawless flag, promotion UCI).
3. Gates: `npm run typecheck`, eslint on touched files, `npm test`, `npm run build` (confirm puzzle data is code-split, not in entry chunk).
4. Browser probe (Playwright, desktop 1280 + mobile 390): dashboard counts render; start a set; play a mate-in-1 correctly (solved advances); deliberate wrong move (miss + reveal + requeue counter); board rect byte-identical across moves/status changes on mobile; completion path exercised via unit tests (100 solves impractical in-browser); eval bar absent until Analyze on resolved puzzle; zero console errors.
5. Commit + push + verify Vercel production (standing instruction).

## Risks / open items for the implementing agent

- Lichess DB filename/format drift (`csv.zst` vs older `csv.gz`) — script must fail loudly with the expected URL pattern, cache keyed by snapshot name.
- Theme inventory reality check is step 1, not an assumption: if `pin` exists as a theme, Pinning joins the list; if `mateIn4+` pool thins after direction extraction, apply the fallback order above before dropping anything.
- `captureTheDefender` vs user-facing "Destruction of Guard" label — display label only; audit keeps the Lichess tag.
- Sync envelope: confirm merge semantics for puzzle arrays in `importEnvelope` (attempts use replace-by-id merge — follow it).
