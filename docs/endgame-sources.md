# Endgame curriculum sources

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

Implementation rule: use named Practice positions for technique lessons and CC0 Lichess puzzles for varied practical positions. Deduplicate exact FENs, preserve puzzle IDs and source URLs, and validate every transformed line with chess.js.
