# Endgame curriculum sources

- The active endgame bank is assembled by `scripts/build-endgames.mjs`.
  - The pinned ECO-derived source snapshot has 3,571 positions; one exact FEN
    duplicates a named lesson, leaving 3,570 source positions in the bank.
  - The final bank contains 3,745 unique positions:
    3,570 source positions, 75 named Lichess lessons, and 100 Lichess CC0
    puzzles.
  - Positions come from the pinned
    [Chess Endgame Training database](https://github.com/supertorpe/chessendgametraining/blob/20f1136e65ef223964319de140a629a4cc20140c/code/src/static/endgamedatabase.json),
    which credits the ECO Chess Opening Codes endgame database.
  - Named Lichess Practice lessons retain their individual chapter links.
  - 100 practical puzzles are sampled from Lichess CC0 data across four rating
    bands; the pinned selection is `assets/db/endgames-lichess-puzzles.json`.
  - Exact duplicate FENs are removed. Each row has one material family,
    subcategory, objective, source, and difficulty.
  - Three source FENs had an invalid fullmove counter of zero; it is normalized
    to one without changing the board, side to move, or draw clock.
- Difficulty policy:
  - Lichess puzzles use their published rating: below 1600 beginner,
    1600–1799 intermediate, 1800–2199 advanced, and 2200+ expert.
  - Positions with a published forced-mate distance use it: up to 10 moves
    beginner, 11–20 intermediate, 21–35 advanced, and over 35 expert.
  - Draws and positions without a published mate distance are ranked from
    piece/pawn count and material-family complexity. This is a transparent
    curriculum heuristic, not an engine or player-rating claim.
  - Current difficulty counts: 385 beginner, 865 intermediate, 1,338 advanced,
    and 1,157 expert.
- `assets/db/endgames-source-supertorpe.json` is the pinned source snapshot;
  its GPL-3.0 license is included beside it. The Lichess puzzle data is CC0.
  The generated app catalog and EPD export are `assets/db/endgames.json`,
  `assets/db/endgames.epd`, and `src/lib/data/endgames.ts`.

- Lichess puzzle themes: https://lichess.org/training/themes
  - Endgame, rook endgame, bishop endgame, pawn endgame, knight endgame, queen endgame, queen and rook, promotion, defensive move, and zugzwang are documented themes.
- Lichess public puzzle dataset: https://database.lichess.org/ and https://huggingface.co/datasets/Lichess/chess-puzzles
  - Dataset license: CC0-1.0.
  - Relevant fields: PuzzleId, FEN, Moves, Rating, Popularity, NbPlays, Themes.
  - The dataset card states that puzzle moves are the only-move solution generated from analyzed games and that the data is updated monthly.
- Lichess Practice studies:
  - Rook endgames: https://lichess.org/study/pqUSUw8Y
  - Pawn endgames: https://lichess.org/study/xebrDvFe
- Canonical technique references:
  - Lucena: https://en.wikipedia.org/wiki/Lucena_position
  - Philidor: https://en.wikipedia.org/wiki/Philidor_position

Implementation rule: use named Practice positions for technique lessons and CC0 Lichess puzzles for varied practical positions. Deduplicate exact FENs, preserve puzzle IDs and source URLs, and validate every transformed line with chess.js. The trainer probes the Lichess tablebase live when the current material is supported; the catalog does not claim precomputed WDL/DTZ results.
