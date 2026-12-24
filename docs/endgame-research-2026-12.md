# Comprehensive endgame curriculum research

The previous catalog was not sufficiently syllabus-driven. This research defines the additional families that must be represented explicitly, not left to generic Lichess tags.

## Implemented catalog

The catalog is rebuilt to 3,745 unique positions from the pinned
3,571-position ECO-derived database (one exact FEN is deduplicated), the
existing named Lichess Practice lessons, and 100 rating-stratified Lichess CC0
endgame puzzles. Positions are
grouped by material family (including a dedicated minor-piece family), then by
named technique or exact material signature. Display titles omit source and
exercise labels; provenance stays in the source field.

Difficulty uses the source puzzle rating or forced-mate distance where those
signals exist. Positions without a mate distance use the material-complexity
heuristic documented in `endgame-sources.md`; those labels are
curriculum estimates, not tablebase or player-rating results. The catalog
builder and validator enforce unique FENs, complete family/difficulty labels,
legal source lines, and the 3,000–4,000 target.

## Verified source findings

Lichess Practice lists dedicated lessons for Key Squares, Opposition, 7th-Rank Rook Pawn, Basic Rook Endgames, Intermediate Rook Endings, and Practical Rook Endings. The practice index is at https://lichess.org/practice.

Lichess has a dedicated Knight & Bishop Mate course at https://lichess.org/practice/checkmates/practicestnamknightandbishopmate/ByhlXnmM. Its chapters explicitly teach restricting the king to successive triangles, delivering mate, the W manoeuvre, and multiple exercises.

Lichess Piece Checkmates II includes Queen versus Bishop mate, Queen versus Knight mate, Queen versus Rook mate, Two Bishop mate, and Knight-and-Bishop mate positions. Its study PGN is available at https://lichess.org/api/study/Rg2cMBZ6.pgn.

Lichess Intermediate Rook Endings is available at https://lichess.org/api/study/heQDnvq7.pgn. Its chapters include the Vancura position, long-side and frontal defence, back-rank defence, advanced Philidor, rook and rook-pawn versus rook, and holding against a rook pawn.

Lichess Practical Rook Endings is available at https://lichess.org/api/study/wS23j5Tm.pgn. Its chapters include rook-and-pawn structures, active/passive rook placement, stalemate tricks, and rook versus multiple pawns.

The chess endgame overview at https://en.wikipedia.org/wiki/Chess_endgame identifies endgames by remaining material and lists specific theoretical families including bishop-and-knight checkmate, king-and-pawn versus king, Lucena, opposite-colored bishops, Philidor, queen-and-pawn versus queen, queen versus pawn, rook-and-bishop versus rook, rook-and-pawn versus rook, Saavedra, and two knights.

Bishop-and-knight mate has three teachable phases: drive the king to the edge, force it from the wrong corner to the bishop-colored corner, then deliver mate. The canonical reference is https://en.wikipedia.org/wiki/Bishop_and_knight_checkmate.

Queen versus rook is theoretically winning in normal positions but difficult in practice. The canonical method uses king activation, breaking fourth-, third-, and second-rank defenses, then a queen fork of the rook. Reference: https://en.wikipedia.org/wiki/Queen_versus_rook_endgame.

Rook-and-bishop versus rook is generally a theoretical draw but is difficult to defend. Named defenses include Cochrane, Szen, and second-rank defense; named winning positions include Philidor and Lolli. Reference: https://en.wikipedia.org/wiki/Rook_and_bishop_versus_rook_endgame.

Two knights versus a pawn requires explicit Troitzky-line coverage. The ending is often theoretically won but can require very long technique and is subject to the fifty-move rule. Reference: https://en.wikipedia.org/wiki/Two_knights_endgame.

Lichess tablebases provide exact WDL/DTZ analysis for small-material positions through https://tablebase.lichess.ovh/. Tablebase-backed lessons should preserve WDL/DTZ provenance and distinguish forced wins, theoretical draws, and loss positions.

## Curriculum families to implement

1. Basic mates: king and queen, king and rook, two bishops, bishop and knight, including wrong-corner/W-manoeuvre exercises.
2. Pawn endings: opposition, distant opposition, key squares, corresponding squares, triangulation, reserve tempi, outside passed pawn, breakthrough, rook-pawn exceptions, queen-versus-pawn races, and underpromotion.
3. Rook endings: Lucena, Philidor, Vancura, frontal/back-rank/side defence, active versus passive rook, cutting off the king, checking distance, rook-pawn endings, rook-and-pawn versus rook, rook versus multiple pawns, and practical multi-pawn endings.
4. Minor-piece endings: bishop versus bishop (same and opposite colors), bishop versus knight, knight versus knight, two bishops versus bishop, two knights versus pawn/Troitzky line, bishop and pawn versus bishop, and knight-and-pawn races.
5. Queen endings: queen versus king, queen versus pawn, queen versus rook, queen versus bishop, queen versus knight, queen-and-pawn versus queen, perpetual-check defenses, stalemate traps, and promotion races.
6. Rook/minor and mixed endings: rook versus bishop, rook versus knight, rook and bishop versus rook, rook and knight versus rook, queen versus rook plus pawn, minor-piece versus rook with pawns, and practical queen-versus-minor-piece conversions.
7. Strategic practical endings: opposite-colored bishop fortresses, wrong bishop, fortress breaks, zugzwang, pawn sacrifices for activity, exchanges into tablebase wins/draws, and conversion/defensive decision positions.

The new generator must enforce family and difficulty quotas, use named lesson sources where available, use Lichess CC0 puzzles for practical variety, and use validated tablebase positions for exact theoretical endings. A high-level label such as “mixed” is not sufficient when the material family is identifiable.
