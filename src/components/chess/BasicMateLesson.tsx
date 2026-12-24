import { Chess, type Square } from "chess.js";
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, RotateCcw, Swords } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getEngine } from "@/lib/chess/engine";
import { useOe } from "@/lib/chess/store";
import { probeTablebase } from "@/lib/chess/tablebase";
import { replay, uciToSquares } from "@/lib/chess/rules";
import type { EndgamePos, Side } from "@/lib/chess/types";
import { Board, type SquareNote } from "./Board";
import { Button, Panel, Pill } from "./ui";

type Guide = {
  title: string;
  position: string;
  attackingMove: string;
  defendingMove: string;
};

type LessonPly = {
  from: string;
  to: string;
  san: string;
  side: Side;
  source: string;
  comment: string;
};

const GUIDES: Record<string, Guide> = {
  queen: {
    title: "Queen versus king",
    position: "Reduce the king's safe box with the queen, then bring your king close. Avoid stalemate by leaving the defender a legal move until the final net.",
    attackingMove: "Use the queen to take away a rank or file, and bring your king up before closing the last escape squares.",
    defendingMove: "The king looks for the widest route back toward the center. Notice which escape squares the queen has taken away.",
  },
  "queen-vs-king": {
    title: "Queen versus king",
    position: "Reduce the king's safe box with the queen, then bring your king close. Avoid stalemate by leaving the defender a legal move until the final net.",
    attackingMove: "Use the queen to take away a rank or file, and bring your king up before closing the last escape squares.",
    defendingMove: "The king looks for the widest route back toward the center. Notice which escape squares the queen has taken away.",
  },
  rook: {
    title: "Rook versus king",
    position: "Cut the king off with the rook, approach with your king, and drive the defender to an edge before delivering mate.",
    attackingMove: "Keep the rook as a barrier while your king gains ground; avoid checking before your king is ready to support the finish.",
    defendingMove: "The king tries to stay central or slip past the rook's barrier. Track how its escape route changes.",
  },
  "rook-vs-king": {
    title: "Rook versus king",
    position: "Cut the king off with the rook, approach with your king, and drive the defender to an edge before delivering mate.",
    attackingMove: "Keep the rook as a barrier while your king gains ground; avoid checking before your king is ready to support the finish.",
    defendingMove: "The king tries to stay central or slip past the rook's barrier. Track how its escape route changes.",
  },
  "two-rooks": {
    title: "Two-rook ladder mate",
    position: "The rooks work as a pair of moving walls. Alternate checks to take away a rank or file at a time, keeping the enemy king boxed in.",
    attackingMove: "Coordinate the rooks: one takes away the next rank or file while the other stays ready to build the following barrier.",
    defendingMove: "The king seeks a gap between the rook barriers. Watch which rank or file remains available.",
  },
  "ladder-mate": {
    title: "Two-rook ladder mate",
    position: "The rooks work as a pair of moving walls. Alternate checks to take away a rank or file at a time, keeping the enemy king boxed in.",
    attackingMove: "Coordinate the rooks: one takes away the next rank or file while the other stays ready to build the following barrier.",
    defendingMove: "The king seeks a gap between the rook barriers. Watch which rank or file remains available.",
  },
  "two-bishop-mate": {
    title: "Two-bishop mate",
    position: "The bishops form a diagonal net. Bring your king closer while the bishops steadily restrict the enemy king toward a corner.",
    attackingMove: "Preserve the diagonal wall and improve your king. The bishops need to cover both color complexes together.",
    defendingMove: "The king tries to escape the diagonal net. Look for the edge squares that are still open.",
  },
  "bishop-and-knight-mate": {
    title: "Bishop-and-knight mate",
    position: "Drive the king to a corner controlled by your bishop. Use the knight to cover the escape squares and the king to support the final net.",
    attackingMove: "Coordinate the bishop and knight to guide the king toward the bishop-colored corner; the knight controls the squares the bishop cannot.",
    defendingMove: "The king tries to run toward the wrong corner or escape the triangle. Follow how the minor pieces close those routes.",
  },
};

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function guideFor(pos: EndgamePos): Guide {
  return GUIDES[pos.subcategory ?? ""] ?? GUIDES[pos.subtype ?? ""] ?? GUIDES.queen;
}

function sideName(side: Side) {
  return side === "w" ? "White" : "Black";
}

function moveLabel(startFen: string, index: number, side: Side) {
  const fields = startFen.split(" ");
  const firstMove = Number(fields[5]) || 1;
  const startsBlack = fields[1] === "b";
  const moveNumber = firstMove + Math.floor(startsBlack ? (index + 1) / 2 : index / 2);
  return `${moveNumber}${side === "b" ? "…" : "."}`;
}

function materialFor(chess: Chess, side: Side) {
  return chess.board().flat().reduce((total, piece) => total + (piece?.color === side ? PIECE_VALUE[piece.type] ?? 0 : 0), 0);
}

function matingSide(chess: Chess, fallback: Side): Side {
  const white = materialFor(chess, "w");
  const black = materialFor(chess, "b");
  if (white === black) return fallback;
  return white > black ? "w" : "b";
}

function kingSquare(chess: Chess, side: Side): string | null {
  return chess.board().flat().find((piece) => piece?.type === "k" && piece.color === side)?.square ?? null;
}

function buildSquareNotes(
  chess: Chess,
  defender: Side,
  move: Pick<LessonPly, "from" | "to" | "san"> | null,
): SquareNote[] {
  const notes = new Map<string, SquareNote>();
  const add = (square: string | null, label: string, text: string) => {
    if (!square) return;
    const current = notes.get(square);
    notes.set(square, {
      square,
      label: current ? `${current.label} · ${label}` : label,
      text: current ? `${current.text} ${text}` : text,
    });
  };
  add(kingSquare(chess, defender), "K", "Defending king: the target of the mating net.");
  if (move) {
    add(move.from, "A", `Move ${move.san} starts here.`);
    add(move.to, "B", `Move ${move.san} lands here.`);
  }
  return [...notes.values()];
}

export function BasicMateLesson({
  pos,
  onExit,
  onNext,
  onPractice,
}: {
  pos: EndgamePos;
  onExit: () => void;
  onNext: () => void;
  onPractice: () => void;
}) {
  const settings = useOe((state) => state.settings);
  const [line, setLine] = useState<LessonPly[]>([]);
  const [cursor, setCursor] = useState(0);
  const [hint, setHint] = useState<LessonPly | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const abort = useRef<AbortController | null>(null);
  const engineUsed = useRef(false);
  const mounted = useRef(true);
  const played = useMemo(
    () => replay(pos.fen, line.slice(0, cursor).map((move) => move.san)),
    [pos.fen, line, cursor],
  );
  const chess = played.chess;
  const guide = guideFor(pos);
  const attacker = useMemo(() => matingSide(new Chess(pos.fen), pos.userSide), [pos.fen, pos.userSide]);
  const defender: Side = attacker === "w" ? "b" : "w";
  const currentMove = cursor > 0 ? line[cursor - 1] ?? null : null;
  const visibleMove = hint ?? currentMove;
  const squareNotes = useMemo(
    () => buildSquareNotes(chess, defender, visibleMove),
    [chess, defender, visibleMove],
  );
  const sourceName = pos.sourceName ?? "";
  const complete = chess.isGameOver();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort.current?.abort();
      if (engineUsed.current) getEngine().stop();
    };
  }, []);

  async function revealNext() {
    if (busy || complete) return;
    setBusy(true);
    setMessage("");
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    try {
      let uci = pos.solution[cursor];
      let source = "Published lesson line";
      if (!uci) {
        const probe = await probeTablebase(chess.fen(), controller.signal);
        uci = probe?.moves[0]?.uci ?? "";
        source = "Syzygy tablebase";
      }
      if (!uci) {
        engineUsed.current = true;
        uci = await getEngine().go({
          fen: pos.fen,
          uciMoves: played.uci,
          movetime: 1400,
          strength: "max",
        }) ?? "";
        source = "Stockfish";
      }
      if (!mounted.current) return;
      const squares = uciToSquares(uci);
      if (!squares) {
        setMessage("No teaching move was returned for this position. Try the position against Stockfish instead.");
        return;
      }
      const nextChess = new Chess(chess.fen());
      const move = nextChess.move({
        from: squares.from as Square,
        to: squares.to as Square,
        promotion: squares.promotion as "q" | "r" | "b" | "n" | undefined,
      });
      const comment = move.color === attacker
        ? guide.attackingMove
        : guide.defendingMove;
      setHint({
        from: move.from,
        to: move.to,
        san: move.san,
        side: move.color,
        source,
        comment: `${sideName(move.color)}: ${move.san}. ${comment}`,
      });
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) {
        setMessage(error instanceof Error ? error.message : "Could not load the next lesson move.");
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  function followMove() {
    if (cursor < line.length) {
      setCursor((value) => value + 1);
      setHint(null);
      setMessage("");
      return;
    }
    if (!hint) return;
    setLine((moves) => [...moves.slice(0, cursor), hint]);
    setCursor((value) => value + 1);
    setHint(null);
    setMessage("");
  }

  function previousMove() {
    if (cursor === 0) return;
    setCursor((value) => value - 1);
    setHint(null);
    setMessage("");
  }

  function restart() {
    setLine([]);
    setCursor(0);
    setHint(null);
    setMessage("");
  }

  const moveToShow = visibleMove ? [{ from: visibleMove.from, to: visibleMove.to }] : [];
  const positionComment = hint
    ? `${hint.source} · ${hint.comment}`
    : currentMove
      ? `${currentMove.source} · ${currentMove.comment}`
      : `${sideName(chess.turn())} to move. ${guide.position}`;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto px-2 py-2 xl:grid xl:grid-cols-[minmax(0,1fr)_24rem] xl:grid-rows-[minmax(0,1fr)] xl:overflow-hidden xl:p-0">
      <div className="flex min-h-0 flex-col items-center gap-3">
        <div className="flex w-full max-w-[40rem] items-center justify-between gap-2 xl:max-w-none">
          <Button variant="quiet" onClick={onExit}><ArrowLeft className="h-4 w-4" aria-hidden /> Basic mates</Button>
          <Pill tone="brass">Interactive lesson</Pill>
        </div>
        <div className="flex min-h-0 w-full max-w-[40rem] flex-1 items-center justify-center [container-type:size] xl:max-w-none">
          <div className="aspect-square w-[min(100cqw,100cqh)]">
            <Board
              fen={chess.fen()}
              orientation={attacker === "w" ? "white" : "black"}
              coordinates={settings.coordinates}
              theme={settings.boardTheme}
              pieceSet={settings.pieceSet ?? "standard"}
              animate={settings.animations ?? true}
              lastMove={currentMove ? { from: currentMove.from, to: currentMove.to } : null}
              arrows={moveToShow}
              highlights={squareNotes.map((note) => note.square)}
              squareNotes={squareNotes}
            />
          </div>
        </div>
        <div className="flex w-full max-w-[40rem] flex-wrap justify-center gap-2 xl:max-w-none">
          <Button variant="quiet" onClick={previousMove} disabled={cursor === 0}><ChevronLeft className="h-4 w-4" aria-hidden /> Previous</Button>
          {hint ? (
            <Button onClick={followMove}><ChevronRight className="h-4 w-4" aria-hidden /> Follow {hint.san}</Button>
          ) : (
            <Button onClick={() => void revealNext()} disabled={busy || complete}>
              <BookOpen className="h-4 w-4" aria-hidden />
              {busy ? "Finding the line…" : cursor < line.length ? "Continue line" : "Reveal next move"}
            </Button>
          )}
          <Button variant="quiet" onClick={restart} disabled={cursor === 0 && line.length === 0}><RotateCcw className="h-4 w-4" aria-hidden /> Start over</Button>
        </div>
      </div>

      <Panel className="min-h-0 overflow-y-auto xl:h-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Pill>{guide.title}</Pill>
            <Pill tone="brass">{pos.difficulty}</Pill>
          </div>
          <span className="text-xs tabular-nums text-mist">Ply {cursor} · {sideName(chess.turn())} to move</span>
        </div>
        <h1 className="mt-3 text-2xl">{pos.title}</h1>
        <p className="mt-2 text-sm text-mist">{guide.position}</p>
        <div className="mt-4 rounded-lg border border-line bg-surface-2 p-3" aria-live="polite">
          <p className="text-xs uppercase tracking-wide text-mist">Position note</p>
          <p className="mt-1 text-sm">{chess.isCheckmate() ? "Checkmate. The lesson line has reached its goal." : chess.isStalemate() ? "Stalemate. The line has ended in a draw." : complete ? "The game is drawn. The line has reached a terminal position." : positionComment}</p>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-medium">Annotated line</h2>
            <span className="text-xs text-mist">{line.length} plies</span>
          </div>
          {line.length ? (
            <ol className="grid gap-2">
              {line.map((move, index) => (
                <li key={`${index}-${move.san}`}>
                  <button
                    type="button"
                    aria-current={cursor === index + 1 ? "step" : undefined}
                    onClick={() => { setCursor(index + 1); setHint(null); setMessage(""); }}
                    className={`w-full rounded-lg border p-2 text-left transition ${cursor === index + 1 ? "border-brass bg-brass/10" : "border-line bg-surface-2 hover:border-brass"}`}
                  >
                    <span className="text-sm font-medium">{moveLabel(pos.fen, index, move.side)} {move.san}</span>
                    <span className="ml-2 text-[10px] uppercase tracking-wide text-mist">{move.source}</span>
                    <span className="mt-1 block text-xs text-mist">{move.comment}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="rounded-lg border border-dashed border-line p-3 text-sm text-mist">Reveal a move to build the annotated principal line.</p>
          )}
        </div>

        <div className="mt-4 rounded-lg border border-line p-3">
          <h2 className="text-sm font-medium">Square notes</h2>
          <ul className="mt-2 grid gap-1 text-xs text-mist">
            {squareNotes.map((note) => (
              <li key={`${note.square}-${note.label}`}><span className="font-semibold text-brass">{note.label} · {note.square}</span> — {note.text}</li>
            ))}
          </ul>
        </div>

        {sourceName && (
          <p className="mt-3 text-xs text-mist">
            Source: {pos.sourceUrl ? <a className="text-brass underline" href={pos.sourceUrl} target="_blank" rel="noreferrer">{sourceName}</a> : sourceName}
          </p>
        )}
        {message && <p role="alert" className="mt-3 text-sm text-danger">{message}</p>}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
          <Button variant="quiet" onClick={onPractice}><Swords className="h-4 w-4" aria-hidden /> Play it yourself</Button>
          <Button onClick={onNext}>Next basic mate <ChevronRight className="h-4 w-4" aria-hidden /></Button>
        </div>
      </Panel>
    </div>
  );
}
