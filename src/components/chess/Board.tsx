import { Chess, type Square } from "chess.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { placementOf, type Placed } from "@/lib/chess/rules";
import { premoveProjection, premoveTargets, type QueuedMove } from "@/lib/chess/premove";
import type { BoardTheme, PieceSet, Side } from "@/lib/chess/types";
import { PieceGlyph } from "./pieces";

type Arrow = { from: string; to: string };
export type SquareNote = { square: string; label: string; text: string };

/** What a click places in edit mode: a piece to stamp, or the eraser. */
export type EditTool = Placed | "erase" | null;

type BoardProps = {
  fen: string;
  orientation?: "white" | "black";
  interactive?: boolean;
  lastMove?: { from: string; to: string } | null;
  arrows?: Arrow[];
  highlights?: string[];
  squareNotes?: SquareNote[];
  premoves?: QueuedMove[];
  /** Square to pre-select on mount or when this value changes (e.g., after opponent reply). */
  preselect?: string | null;
  coordinates?: boolean;
  theme?: BoardTheme;
  pieceSet?: PieceSet;
  animate?: boolean;
  humanColors?: Side[];
  /** Placement mode: every piece can be grabbed, dropped anywhere, or removed. */
  edit?: boolean;
  editTool?: EditTool;
  onEdit?: (sq: string, piece: Placed | null, from: string | null) => void;
  onPremove?: (move: QueuedMove) => void;
  onMove?: (from: string, to: string, promotion?: string) => void;
};

function stepDistance(a: string, b: string) {
  const dx = Math.abs(a.charCodeAt(0) - b.charCodeAt(0));
  const dy = Math.abs(Number(a[1]) - Number(b[1]));
  return dx * dx + dy * dy;
}

/**
 * Where every new piece came from, and which pieces simply vanished. A square that changes
 * occupant is both a removal and an arrival, so a capture slides the winner in and leaves the
 * victim behind as a ghost. Matching prefers the same piece and falls back to the same colour,
 * which keeps castling's two slides apart and lets a promoted piece ride in from its pawn.
 */
function diffPlacements(prev: Map<string, Placed>, next: Map<string, Placed>) {
  const slides: { to: string; from: string }[] = [];
  const free: { sq: string; type: string; color: "w" | "b" }[] = [];
  const differs = (a: Placed | undefined, b: Placed | undefined) => {
    if (!a || !b) return Boolean(a) !== Boolean(b);
    return a.type !== b.type || a.color !== b.color;
  };
  for (const [sq, piece] of prev) {
    if (differs(piece, next.get(sq))) free.push({ sq, ...piece });
  }
  for (const [sq, piece] of next) {
    if (!differs(piece, prev.get(sq))) continue;
    let best = -1;
    let bestScore = Infinity;
    free.forEach((candidate, index) => {
      if (candidate.color !== piece.color) return;
      const penalty = candidate.type === piece.type ? 0 : 100;
      const score = stepDistance(candidate.sq, sq) + penalty;
      if (score < bestScore) {
        bestScore = score;
        best = index;
      }
    });
    if (best < 0) continue;
    slides.push({ to: sq, from: free[best].sq });
    free.splice(best, 1);
  }
  return { slides, captured: free };
}

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Percentage offset of a square inside the grid, so an overlay can sit exactly on it. */
function gridPos(sq: string, orientation: "white" | "black") {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  return {
    left: (orientation === "white" ? file : 7 - file) * 12.5,
    top: (orientation === "white" ? 7 - rank : rank) * 12.5,
  };
}

function kingSquare(chess: Chess): string | null {
  if (!chess.inCheck()) return null;
  const board = chess.board();
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = board[rank]?.[file];
      if (piece && piece.type === "k" && piece.color === chess.turn()) {
        return `${"abcdefgh"[file]}${8 - rank}`;
      }
    }
  }
  return null;
}

function squareCenter(sq: string, orientation: "white" | "black") {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  const x = orientation === "white" ? file : 7 - file;
  const y = orientation === "white" ? 7 - rank : rank;
  return { x: x + 0.5, y: y + 0.5 };
}

export function Board({
  fen,
  orientation = "white",
  interactive = false,
  lastMove = null,
  arrows = [],
  highlights = [],
  squareNotes = [],
  premoves = [],
  preselect = null,
  coordinates = true,
  theme = "walnut",
  pieceSet = "standard",
  animate = true,
  humanColors,
  edit = false,
  editTool = null,
  onEdit,
  onPremove,
  onMove,
}: BoardProps) {
  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);
  // Pieces are drawn from the placement rather than the Chess instance, because a position being
  // composed has no kings yet and `new Chess` refuses to load one — the board would show nothing.
  const placement = useMemo(() => placementOf(fen), [fen]);
  const [selected, setSelected] = useState<{ sq: string; color: "w" | "b"; type: string } | null>(null);
  const [drag, setDrag] = useState<{ from: string; x: number; y: number; type: string; color: "w" | "b" } | null>(null);
  const [pending, setPending] = useState<{ from: string; to: string; premove: boolean; color: "w" | "b" } | null>(null);
  const dragIntent = useRef<{ from: string; to: string } | null>(null);
  const selectedSq = selected?.sq ?? null;
  const selectedPieceKey = selected ? `${selected.sq}:${selected.type}:${selected.color}` : null;
  const preselectRef = useRef(preselect);

  // Persist selection through user and opponent moves:
  // - If the selected piece is still at selected.sq, keep it selected.
  // - If a premove/parent move just moved it (lastMove.from -> lastMove.to), follow it to lastMove.to.
  // - Only clear if the piece is gone (captured, position reset, or move rejected).
  useEffect(() => {
    if (!selected) return;
    const piece = placement.get(selected.sq);
    if (piece && piece.type === selected.type && piece.color === selected.color) return;
    if (lastMove && selected.sq === lastMove.from) {
      const moved = placement.get(lastMove.to);
      if (moved && moved.color === selected.color) {
        setSelected({ sq: lastMove.to, color: moved.color, type: moved.type });
        return;
      }
    }
    setSelected(null);
  }, [fen, selectedPieceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Apply preselect from parent (e.g., after opponent reply in puzzles)
  useEffect(() => {
    if (preselect === preselectRef.current) return;
    preselectRef.current = preselect;
    if (!preselect) return;
    const piece = placement.get(preselect);
    if (piece && (!humanColors || humanColors.includes(piece.color))) {
      setSelected({ sq: preselect, color: piece.color, type: piece.type });
    }
  }, [preselect, placement, humanColors]);

  const files = orientation === "white" ? "abcdefgh".split("") : "hgfedcba".split("");
  const ranks = orientation === "white" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const legal = edit ? [] : (chess?.moves({ verbose: true }) ?? []);
  const targets = selectedSq ? legal.filter((move) => move.from === selectedSq).map((move) => move.to) : [];
  // A piece of the side that is not moving keeps its selection, so one grab can queue several
  // destinations. Each further click is read from where the piece will already be standing after
  // the intents queued for it, so one grab walks it: a2→a3 then a3→a4, not a2→a3 and a2→a4.
  const premoveChain = useMemo(() => {
    if (edit || !selectedSq || !onPremove) return null;
    const projected = premoveProjection(fen, premoves, selectedSq);
    return { ...projected, targets: premoveTargets(projected.fen, projected.from) };
  }, [edit, fen, premoves, selectedSq, onPremove]);
  const checked = chess ? kingSquare(chess) : null;
  const boardRef = useRef<HTMLDivElement | null>(null);
  const previousFen = useRef(fen);
  const ghostSeq = useRef(0);
  const [ghosts, setGhosts] = useState<{ id: number; sq: string; type: string; color: "w" | "b" }[]>([]);

  // FLIP: the piece is already standing in its new square, so it is thrown back to where it came
  // from and released. Running after the DOM but before paint keeps the slide off a second frame.
  useLayoutEffect(() => {
    const before = previousFen.current;
    previousFen.current = fen;
    const root = boardRef.current;
    if (!root || before === fen || !animate || reducedMotion()) return;
    const { slides, captured } = diffPlacements(placementOf(before), placementOf(fen));
    // More than one move's worth of squares changed: a new game or a loaded position, not a slide.
    if (slides.length + captured.length > 4) return;
    for (const slide of slides) {
      const img = root.querySelector<HTMLElement>(`[data-sq="${slide.to}"] img`);
      const origin = root.querySelector<HTMLElement>(`[data-sq="${slide.from}"]`);
      if (!img || !origin) continue;
      const from = origin.getBoundingClientRect();
      const to = img.getBoundingClientRect();
      img.style.setProperty("--piece-dx", `${from.left - to.left}px`);
      img.style.setProperty("--piece-dy", `${from.top - to.top}px`);
      img.classList.add("piece-slide");
      img.addEventListener("animationend", () => img.classList.remove("piece-slide"), { once: true });
    }
    if (captured.length) {
      const rows = captured.map((piece) => ({ ...piece, id: ++ghostSeq.current }));
      setGhosts((current) => [...current, ...rows]);
      window.setTimeout(() => setGhosts((current) => current.filter((row) => !rows.some((added) => added.id === row.id))), 340);
    }
  }, [fen, animate]);

  const previouslyChecked = useRef<string | null>(null);
  useEffect(() => {
    const was = previouslyChecked.current;
    previouslyChecked.current = checked;
    const root = boardRef.current;
    if (!animate || !root || !checked || checked === was || reducedMotion()) return;
    const flash = root.querySelector<HTMLElement>(`[data-sq="${checked}"] [data-check]`);
    if (!flash) return;
    flash.classList.add("check-pulse");
    flash.addEventListener("animationend", () => flash.classList.remove("check-pulse"), { once: true });
  }, [checked, animate]);
  // One square can be where move 2 lands and where move 3 starts from, so each keeps its own list.
  const premoveMarks = useMemo(() => {
    const map = new Map<string, { from: number[]; to: number[] }>();
    premoves.forEach((move, index) => {
      for (const key of ["from", "to"] as const) {
        const row = map.get(move[key]) ?? { from: [], to: [] };
        row[key].push(index + 1);
        map.set(move[key], row);
      }
    });
    return map;
  }, [premoves]);

  function owned(sq: string) {
    // Composing is not playing: whoever stands on a square can be picked up, whatever colour.
    if (edit) return placement.get(sq) ?? null;
    const piece = chess?.get(sq as Square);
    if (!piece) return null;
    const allowed = humanColors ?? (chess ? [chess.turn()] : []);
    return allowed.includes(piece.color) ? piece : null;
  }

  function tryMove(from: string, to: string) {
    const choices = legal.filter((move) => move.from === from && move.to === to);
    const piece = chess?.get(from as Square);
    if (!choices.length) {
      if (piece && premoveChain?.targets.includes(to)) {
        // The selection stays where it is: the next destination click queues the move this piece
        // would make from where the queue already leaves it, and clicking another piece moves the grab over.
        const origin = premoveChain.from;
        const rank = to[1];
        const promo = piece.type === "p" && ((piece.color === "w" && rank === "8") || (piece.color === "b" && rank === "1"));
        if (promo) setPending({ from: origin, to, premove: true, color: piece.color });
        else onPremove?.({ from: origin, to, color: piece.color });
        return;
      }
      const occupant = chess?.get(to as Square);
      if (occupant && owned(to)) setSelected({ sq: to, color: occupant.color, type: occupant.type });
      else setSelected(null);
      return;
    }
    if (choices.some((move) => move.promotion)) {
      setPending({ from, to, premove: false, color: piece?.color ?? "w" });
      return;
    }
    if (piece && piece.color !== chess?.turn() && onPremove) onPremove({ from, to, color: piece.color });
    else {
      onMove?.(from, to);
      if (piece) setSelected({ sq: to, color: piece.color, type: piece.type });
    }
  }

  function onPointerDown(event: PointerEvent, sq: string) {
    if (!interactive || (!chess && !edit)) return;
    dragIntent.current = null;
    if (edit) {
      const piece = placement.get(sq);
      if (editTool === "erase") {
        onEdit?.(sq, null, null);
        return;
      }
      // An empty square takes the palette piece at once. A square that already has something is
      // grabbed instead, so a piece can be walked across the board without dropping the tool first;
      // releasing it back on its own square is a tap, and the tap is what overwrites it.
      if (editTool && !piece) {
        onEdit?.(sq, editTool, null);
        return;
      }
      if (!piece) return;
      setSelected({ sq, color: piece.color, type: piece.type });
      setDrag({ from: sq, x: event.clientX, y: event.clientY, type: piece.type, color: piece.color });
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      return;
    }
    // A legal target square keeps the selection, or a two-human game re-selects the victim
    // and click-click captures never fire; only a fresh grab of your own piece re-selects.
    if (selected && selected.sq !== sq && targets.includes(sq as Square)) return;
    const piece = owned(sq);
    if (piece) {
      setSelected({ sq, color: piece.color, type: piece.type });
      setDrag({ from: sq, x: event.clientX, y: event.clientY, type: piece.type, color: piece.color });
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    }
  }

  function onPointerUp(event: PointerEvent) {
    if (!drag) return;
    const el = document.elementFromPoint(event.clientX, event.clientY);
    const sq = el?.closest("[data-sq]")?.getAttribute("data-sq");
    const from = drag.from;
    const carried: Placed = { type: drag.type, color: drag.color };
    setDrag(null);
    if (edit) {
      // Released past the edge of the grid the piece is meant to be gone: the board is exactly eight
      // squares wide, so an off-board drop has no other reading.
      if (!sq) onEdit?.(from, null, null);
      else if (sq === from && editTool && editTool !== "erase") onEdit?.(sq, editTool, null);
      else onEdit?.(sq, carried, from);
      setSelected(null);
      return;
    }
    if (sq && sq !== from) {
      dragIntent.current = { from, to: sq };
      tryMove(from, sq);
    }
  }

  function onClickSquare(sq: string) {
    if (!interactive || drag) return;
    if (edit) return; // placement already happened on pointer down, and the release echo must not move anything
    // Releasing a drag also fires a click on the source or destination square (especially with
    // pointer capture). Ignore that trailing click so it never cancels or re-runs the move.
    const echoed = dragIntent.current;
    dragIntent.current = null;
    if (echoed) return;
    // A click on the grabbed piece usually just re-arms it, but once a chain is queued the piece's own
    // square is a real destination — the step back is the move the queue would leave it facing.
    if (selected && (selected.sq !== sq || premoveChain?.targets.includes(sq))) tryMove(selected.sq, sq);
    else {
      const piece = owned(sq);
      setSelected(piece ? { sq, color: piece.color, type: piece.type } : null);
    }
  }

  return (
    // No data-board for "theme": that attribute re-declares the square tokens on a
    // nearer element, which would outrank the app theme's own board palette.
    <div className="relative w-full" data-board={theme === "theme" ? undefined : theme}>
      <div
        ref={boardRef}
        className="board-frame relative grid aspect-square w-full grid-cols-8 overflow-hidden rounded-xl border border-line shadow-lg touch-none select-none"
        onPointerMove={(event) => drag && setDrag({ ...drag, x: event.clientX, y: event.clientY })}
        onPointerUp={onPointerUp}
      >
        {ranks.map((rank) =>
          files.map((file) => {
            const sq = `${file}${rank}`;
            const light = (file.charCodeAt(0) + rank) % 2 === 1;
            const piece = placement.get(sq) ?? null;
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isTarget = targets.includes(sq as Square);
            const isPremoveTarget = premoveChain?.targets.includes(sq) ?? false;
            const isPremove = premoveMarks.has(sq);
            const premoveOrder = premoveMarks.get(sq)?.to ?? [];
            const squareNote = squareNotes.find((note) => note.square === sq);
            const hide = drag?.from === sq;
            return (
              <button
                key={sq}
                type="button"
                data-sq={sq}
                aria-label={squareNote ? `${sq}: ${squareNote.text}` : sq}
                title={squareNote?.text}
                onPointerDown={(event) => onPointerDown(event, sq)}
                onClick={() => onClickSquare(sq)}
                onContextMenu={(event) => {
                  if (!edit) return;
                  event.preventDefault();
                  onEdit?.(sq, null, null);
                }}
                className={`relative aspect-square ${light ? "bg-board-light" : "bg-board-dark"}`}
              >
                {isLast && <span className="absolute inset-0 bg-brass/35" />}
                {checked === sq && <span data-check className="absolute inset-0 bg-danger/55" />}
                {selectedSq === sq && <span className="absolute inset-1 rounded-sm ring-2 ring-brass" />}
                {highlights.includes(sq) && <span className="absolute inset-0 bg-ok/35" />}
                {squareNote && (
                  <span className="pointer-events-none absolute right-0.5 top-0.5 z-20 grid min-h-5 min-w-5 place-items-center rounded-full border border-line bg-surface/90 px-1 text-[9px] font-bold leading-none text-ivory sm:min-h-6 sm:min-w-6 sm:text-[10px]">
                    {squareNote.label}
                  </span>
                )}
                {isPremove && <span className="absolute inset-0 bg-danger/35" />}
                {premoveOrder.map((order) => (
                  <span
                    key={order}
                    className="absolute top-0 right-0 z-20 grid h-4 w-4 place-items-center rounded-bl-md bg-danger text-[10px] font-semibold text-on-accent"
                  >
                    {order}
                  </span>
                ))}
                {isTarget && !piece && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="h-3 w-3 rounded-full bg-board-mark/50" />
                  </span>
                )}
                {isTarget && piece && <span className="absolute inset-1 rounded-full border-4 border-board-mark/50" />}
                {isPremoveTarget && !piece && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="h-3 w-3 rounded-full bg-danger/50" />
                  </span>
                )}
                {isPremoveTarget && piece && <span className="absolute inset-1 rounded-full border-4 border-danger/50" />}
                {piece && !hide && <PieceGlyph type={piece.type} color={piece.color} set={pieceSet} className="relative z-10 h-full w-full p-1" />}
                {coordinates && file === files[0] && (
                  <span className={`absolute top-0.5 left-1 text-xs ${light ? "text-coord-light" : "text-coord-dark"}`}>{rank}</span>
                )}
                {coordinates && rank === ranks[ranks.length - 1] && (
                  <span className={`absolute right-1 bottom-0 text-xs ${light ? "text-coord-light" : "text-coord-dark"}`}>{file}</span>
                )}
              </button>
            );
          }),
        )}
        {ghosts.map((ghost) => (
          <span
            key={ghost.id}
            aria-hidden
            className="piece-ghost pointer-events-none absolute z-10 h-[12.5%] w-[12.5%] p-1"
            style={{ left: `${gridPos(ghost.sq, orientation).left}%`, top: `${gridPos(ghost.sq, orientation).top}%` }}
          >
            <PieceGlyph type={ghost.type} color={ghost.color} set={pieceSet} className="h-full w-full" />
          </span>
        ))}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 8 8">
          {premoves.map((move, index) => {
            const a = squareCenter(move.from, orientation);
            const b = squareCenter(move.to, orientation);
            return (
              <line
                key={`premove-${index}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="var(--color-danger)"
                strokeWidth="0.12"
                strokeDasharray="0.26 0.18"
                strokeLinecap="round"
                opacity="0.85"
              />
            );
          })}
          {arrows.map((arrow) => {
            const a = squareCenter(arrow.from, orientation);
            const b = squareCenter(arrow.to, orientation);
            return (
              <line
                key={`${arrow.from}${arrow.to}`}
                className="board-arrow"
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="var(--color-brass)"
                strokeWidth="0.18"
                strokeLinecap="round"
                opacity="0.9"
              />
            );
          })}
        </svg>
      </div>
      {drag && (
        <div className="pointer-events-none fixed z-50 h-16 w-16" style={{ left: drag.x - 32, top: drag.y - 32 }}>
          <PieceGlyph type={drag.type} color={drag.color} set={pieceSet} className="h-full w-full" />
        </div>
      )}
      {pending && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-scrim/70">
          <div className="flex gap-2 rounded-xl bg-surface p-3" role="dialog" aria-label="Choose promotion">
            {["q", "r", "b", "n"].map((type) => (
              <button
                key={type}
                type="button"
                className="h-14 w-14 rounded-lg bg-board-light"
                onClick={() => {
                  if (pending.premove) onPremove?.({ from: pending.from, to: pending.to, promotion: type, color: pending.color });
                  else {
                    onMove?.(pending.from, pending.to, type);
                    setSelected({ sq: pending.to, color: pending.color, type });
                  }
                  setPending(null);
                }}
              >
                <PieceGlyph type={type} color={pending.color} set={pieceSet} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
