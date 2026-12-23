import {
  ArrowLeft,
  BarChart3,
  FlipVertical2,
  Info,
  Pause,
  Play,
  X,
  type LucideIcon,
} from "lucide-react";
import { Chess } from "chess.js";
import { useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes } from "react";
import { PUZZLE_SETS, type PuzzleSetMeta } from "@/lib/data/puzzle-index";
import { PUZZLES_OPENING } from "@/lib/data/puzzles-opening";
import { playTone, toneForSan } from "@/lib/chess/sound";
import { useOe } from "@/lib/chess/store";
import {
  applyUserMove,
  createPuzzleSession,
  currentPuzzle,
  isFlawless,
  puzzleNumber,
  puzzleSetId,
  type PuzzleSession,
} from "@/lib/chess/puzzles";
import { useEngineAnalysis } from "@/lib/chess/use-engine-analysis";
import type { Puzzle, PuzzleDifficulty, Side } from "@/lib/chess/types";
import { Board } from "./Board";
import { EnginePanelBody } from "./EnginePanel";
import { EvalBar } from "./EvalBar";
import { SeatColumn, type SeatChipProps } from "./SeatRail";
import { Button, cn, Meter, Panel, Pill } from "./ui";

/** A control that keeps its label on wide screens and shrinks to its icon on a phone. */
function ActionButton({
  icon: Icon,
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <Button
      variant="quiet"
      aria-label={label}
      title={label}
      className={cn("h-10 w-10 shrink-0 px-0 sm:h-11 sm:w-auto sm:px-4", className)}
      {...props}
    >
      <Icon className="h-4 w-4 shrink-0 sm:hidden" aria-hidden />
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}

const LOADERS: Record<PuzzleDifficulty, () => Promise<Puzzle[]>> = {
  easy: () => import("@/lib/data/puzzles-easy").then((mod) => [...mod.PUZZLES_EASY, ...PUZZLES_OPENING.easy]),
  normal: () => import("@/lib/data/puzzles-normal").then((mod) => [...mod.PUZZLES_NORMAL, ...PUZZLES_OPENING.normal]),
  hard: () => import("@/lib/data/puzzles-hard").then((mod) => [...mod.PUZZLES_HARD, ...PUZZLES_OPENING.hard]),
};

function clockText(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const seconds = total % 60;
  if (total >= 3600) {
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${Math.floor(total / 60)}:${String(seconds).padStart(2, "0")}`;
}

function chessAfter(fen: string, sans: string[]): Chess {
  const chess = new Chess(fen);
  for (const san of sans) chess.move(san);
  return chess;
}

function sanOfUci(fen: string, sans: string[], uci: string) {
  try {
    const chess = chessAfter(fen, sans);
    const moved = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as "q" | "r" | "b" | "n" | undefined });
    return { san: moved.san, captured: Boolean(moved.captured), check: chess.inCheck() };
  } catch {
    return null;
  }
}

export function PuzzlesView() {
  const settings = useOe((s) => s.settings);
  const patchPrefs = useOe((s) => s.patchPrefs);
  const puzzleSets = useOe((s) => s.puzzleSets);
  const difficulty = settings.prefs?.puzzleDifficulty ?? "normal";
  const [active, setActive] = useState<{ meta: PuzzleSetMeta; puzzles: Puzzle[]; runId: number } | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const statsById = useMemo(() => new Map(puzzleSets.map((row) => [row.id, row])), [puzzleSets]);
  const setsBanked = puzzleSets.filter((row) => row.cycles > 0).length;
  const flawlessSets = puzzleSets.filter((row) => row.flawlessCycles > 0).length;
  const totalSolved = puzzleSets.reduce((sum, row) => sum + row.solvedTotal, 0);
  const visibleSets = PUZZLE_SETS.filter((meta) => meta.difficulty === difficulty);

  async function startSet(meta: PuzzleSetMeta) {
    setLoadingId(`${meta.difficulty}:${meta.category}`);
    try {
      const all = await LOADERS[meta.difficulty]();
      const puzzles = all.filter((puzzle) => puzzle.category === meta.category);
      if (puzzles.length) setActive({ meta, puzzles, runId: Date.now() });
    } finally {
      setLoadingId(null);
    }
  }

  if (active) {
    return (
      <PuzzleSessionView
        key={`${active.meta.difficulty}:${active.meta.category}:${active.runId}`}
        meta={active.meta}
        puzzles={active.puzzles}
        onExit={() => setActive(null)}
        onRepeat={() => setActive((current) => (current ? { ...current, runId: Date.now() } : current))}
      />
    );
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-5 md:px-6 xl:h-auto xl:overflow-visible xl:p-0">
      <div className="grid gap-4">
        <Panel>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-2xl">Puzzles</h2>
                <Pill tone="brass">Beta</Pill>
              </div>
              <p className="mt-1 max-w-xl text-sm text-mist">
                Woodpecker sets: 100 puzzles in one motif against the clock. Miss one and it comes back at the end of the
                queue — finish the set, then race yourself for a cleaner, faster run. Opening drills trace lines across
                files, ranks and squares from the first moves.
              </p>
            </div>
            <div className="flex gap-2" role="tablist" aria-label="Puzzle difficulty">
              {(["easy", "normal", "hard"] as PuzzleDifficulty[]).map((level) => (
                <Button
                  key={level}
                  variant={difficulty === level ? "primary" : "quiet"}
                  aria-pressed={difficulty === level}
                  onClick={() => patchPrefs({ puzzleDifficulty: level })}
                >
                  {level[0].toUpperCase() + level.slice(1)}
                </Button>
              ))}
            </div>
          </div>
          <p className="mt-3 text-sm tabular-nums text-mist">
            {setsBanked} sets banked · {flawlessSets} flawless · {totalSolved} puzzles solved
          </p>
        </Panel>
        {visibleSets.length === 0 && <p className="text-sm text-mist">No sets survived at this difficulty yet.</p>}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {visibleSets.map((meta) => {
            const row = statsById.get(puzzleSetId(meta.difficulty, meta.category));
            const id = `${meta.difficulty}:${meta.category}`;
            return (
              <button
                key={id}
                type="button"
                disabled={loadingId === id}
                aria-label={`Start ${meta.label} set, ${meta.count} puzzles`}
                className="rounded-xl border border-line bg-surface p-3 text-left hover:border-brass disabled:opacity-60"
                onClick={() => void startSet(meta)}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg">{meta.label}</h2>
                  <Pill tone={row && row.flawlessCycles > 0 ? "ok" : "mist"}>{meta.count} puzzles</Pill>
                </div>
                <p className="mt-1 text-xs text-mist">
                  {row && row.cycles > 0
                    ? `${row.cycles} cycle${row.cycles === 1 ? "" : "s"} banked`
                    : "Not started"}
                  {row && row.flawlessCycles > 0 ? ` · flawless ×${row.flawlessCycles}` : ""}
                </p>
                <p className="mt-2 text-xs tabular-nums text-mist">
                  {row?.bestTimeMs != null
                    ? `Best ${clockText(row.bestTimeMs)} · last ${clockText(row.lastTimeMs ?? 0)} with ${row.lastMisses ?? 0} missed`
                    : "Beat the clock — misses re-queue at the end."}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type Reveal =
  | { kind: "wrong"; puzzle: Puzzle; bestUci: string; bestSan: string }
  | { kind: "solved"; puzzle: Puzzle };

function PuzzleSessionView({
  meta,
  puzzles,
  onExit,
  onRepeat,
}: {
  meta: PuzzleSetMeta;
  puzzles: Puzzle[];
  onExit: () => void;
  onRepeat: () => void;
}) {
  const settings = useOe((s) => s.settings);
  const profile = useOe((s) => s.profile);
  const recordPuzzleAttempt = useOe((s) => s.recordPuzzleAttempt);
  const noteSuccess = useOe((s) => s.noteSuccess);
  const [session, setSession] = useState<PuzzleSession>(() => createPuzzleSession(puzzleSetId(meta.difficulty, meta.category), puzzles, Date.now()));
  const [sans, setSans] = useState<string[]>([]);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [resolved, setResolved] = useState<Puzzle | null>(null);
  const [opponentPending, setOpponentPending] = useState(false);
  const [paused, setPaused] = useState(false);
  const [analysis, setAnalysis] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [orientationOverride, setOrientationOverride] = useState<Side | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [preselectSquare, setPreselectSquare] = useState<string | null>(null);

  const setStartRef = useRef(session.startedAt);
  const puzzleStartRef = useRef(session.puzzleStartedAt);
  const pauseStartRef = useRef(0);
  const sansRef = useRef(sans);
  const timersRef = useRef<number[]>([]);
  const bankedRef = useRef(false);
  const completedInfoRef = useRef<{ timeMs: number; misses: number } | null>(null);

  useEffect(() => {
    sansRef.current = sans;
  }, [sans]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (session.status === "complete") return;
    const id = window.setInterval(() => setNowTick(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [session.status]);

  function later(fn: () => void, ms: number) {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }

  const livePuzzle = currentPuzzle(session);
  const displayPuzzle = reveal?.puzzle ?? livePuzzle;
  const displayChess = useMemo(() => {
    if (!displayPuzzle) return null;
    try {
      return chessAfter(displayPuzzle.fen, sans);
    } catch {
      return null;
    }
  }, [displayPuzzle, sans]);
  const history = useMemo(() => displayChess?.history({ verbose: true }) ?? [], [displayChess]);
  const last = history.at(-1) ?? null;

  const effectiveOrientation: Side = orientationOverride ?? (displayPuzzle?.side ?? "w");
  const flipped = effectiveOrientation === "b";
  const topColor: Side = flipped ? "w" : "b";

  const resolvedAnalysis = useEngineAnalysis({
    fen: resolved?.fen ?? displayPuzzle?.fen ?? "",
    uciMoves: resolved?.moves ?? [],
    enabled: analysis && resolved != null,
  });
  const resolvedTurn: Side = useMemo(() => {
    if (!resolved) return "w";
    try {
      const chess = new Chess(resolved.fen);
      for (const uci of resolved.moves) {
        chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as "q" | "r" | "b" | "n" | undefined });
      }
      return chess.turn();
    } catch {
      return resolved.side;
    }
  }, [resolved]);

  const complete = session.status === "complete";
  const effectiveNow = paused ? pauseStartRef.current : nowTick;
  const setElapsed = Math.max(0, effectiveNow - setStartRef.current);
  const puzzleElapsed = displayPuzzle ? Math.max(0, effectiveNow - puzzleStartRef.current) : 0;
  const missedNumbers = useMemo(() => {
    const seen = new Set<string>();
    const numbers: number[] = [];
    for (const id of session.missedIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      numbers.push(puzzleNumber(session, id));
    }
    return numbers;
  }, [session]);

  useEffect(() => {
    if (!complete || bankedRef.current) return;
    bankedRef.current = true;
    const info = completedInfoRef.current ?? { timeMs: setElapsed, misses: session.misses };
    const finishedAt = Date.now();
    recordPuzzleAttempt({
      id: crypto.randomUUID(),
      setId: session.setId,
      difficulty: meta.difficulty,
      category: meta.category,
      puzzles: puzzles.length,
      startedAt: session.startedAt,
      finishedAt,
      timeMs: info.timeMs,
      misses: info.misses,
      flawless: info.misses === 0,
      solved: true,
      updatedAt: finishedAt,
    });
    noteSuccess();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete]);

  function advanceFromReveal() {
    setReveal(null);
    setSans([]);
    setOrientationOverride(null);
    setPreselectSquare(null);
    puzzleStartRef.current = Date.now();
    setNowTick(Date.now());
  }

  function onMove(from: string, to: string, promotion?: string) {
    if (!livePuzzle || reveal || opponentPending || paused || complete) return;
    const puzzle = livePuzzle;
    const chessNow = chessAfter(puzzle.fen, sansRef.current);
    let movedSan: string;
    try {
      const moved = chessNow.move({ from, to, promotion: promotion as "q" | "r" | "b" | "n" | undefined });
      movedSan = moved.san;
    } catch {
      return;
    }
    const uci = `${from}${to}${promotion ?? ""}`;
    const result = applyUserMove(session, uci, Date.now());
    if (result.outcome === "ignored") return;
    const sansBefore = sansRef.current;
    const playedWithUser = [...sansBefore, movedSan];
    setSans(playedWithUser);
    sansRef.current = playedWithUser;

    if (result.outcome === "correct") {
      playTone(toneForSan(movedSan));
      setSession(result.session);
      setPreselectSquare(to); // Preselect the piece at its new square after opponent replies
      setOpponentPending(true);
      later(() => {
        const reply = sanOfUci(puzzle.fen, sansRef.current, result.opponentUci);
        if (reply) {
          setSans((prev) => [...prev, reply.san]);
          playTone(toneForSan(reply.san));
        }
        setOpponentPending(false);
      }, 450);
      return;
    }

    if (result.outcome === "solved") {
      setSession(result.session);
      setResolved(puzzle);
      setPreselectSquare(null); // Clear preselect on solve
      playTone("done");
      setReveal({ kind: "solved", puzzle });
      if (result.complete) {
        const timeMs = Date.now() - setStartRef.current;
        completedInfoRef.current = { timeMs, misses: result.session.misses };
        setNowTick(Date.now());
        return;
      }
      later(advanceFromReveal, 1000);
      return;
    }

    // Wrong move: the session has already re-queued the puzzle; the board
    // keeps showing the miss (with the best move arrowed) for a beat first.
    const best = sanOfUci(puzzle.fen, sansBefore, result.bestUci);
    setSession(result.session);
    setResolved(puzzle);
    setPreselectSquare(null); // Clear preselect on wrong move
    playTone("fail");
    setReveal({ kind: "wrong", puzzle, bestUci: result.bestUci, bestSan: best?.san ?? result.bestUci });
    later(advanceFromReveal, 1700);
  }

  function togglePause() {
    if (complete || reveal || opponentPending) return;
    if (paused) {
      const shift = Date.now() - pauseStartRef.current;
      setStartRef.current += shift;
      puzzleStartRef.current += shift;
      setSession((current) => ({ ...current, startedAt: current.startedAt + shift, puzzleStartedAt: current.puzzleStartedAt + shift }));
      setPaused(false);
    } else {
      pauseStartRef.current = Date.now();
      setPaused(true);
    }
  }

  function flipOrientation() {
    if (!displayPuzzle) return;
    const current: Side = orientationOverride ?? displayPuzzle.side;
    setOrientationOverride(current === "w" ? "b" : "w");
  }

  const seatProps = (color: Side): SeatChipProps => {
    const isPlayer = color === (displayPuzzle?.side ?? "w");
    if (isPlayer) return { seat: "you", name: profile.name, avatar: profile.avatar };
    return { seat: "stockfish", name: meta.label, rating: displayPuzzle ? String(displayPuzzle.rating) : undefined };
  };

  const sidePanel = (
    <>
      <h2 className="text-2xl">{meta.label}</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        <Pill tone="brass">{meta.difficulty}</Pill>
        <Pill>{meta.count} puzzles</Pill>
        {session.misses === 0 && session.solvedCount > 0 && <Pill tone="ok">Flawless so far</Pill>}
      </div>
      <div className="mt-4">
        <Meter
          value={puzzles.length ? (session.solvedCount / puzzles.length) * 100 : 0}
          label="Solved"
          detail={`${session.solvedCount} / ${puzzles.length} solved · ${session.misses} missed`}
        />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg border border-line bg-surface-2 p-2">
          <dt className="text-xs text-mist">Set time</dt>
          <dd className="mt-0.5 text-lg tabular-nums text-ivory">{complete && completedInfoRef.current ? clockText(completedInfoRef.current.timeMs) : clockText(setElapsed)}</dd>
        </div>
        <div className="rounded-lg border border-line bg-surface-2 p-2">
          <dt className="text-xs text-mist">This puzzle</dt>
          <dd className="mt-0.5 text-lg tabular-nums text-ivory">{clockText(puzzleElapsed)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-sm text-mist">
        Missed puzzle numbers:{" "}
        <span className="tabular-nums text-ivory">{missedNumbers.length ? missedNumbers.join(", ") : "none yet"}</span>
      </p>
      {displayPuzzle && (
        <p className="mt-2 text-sm">
          Puzzle rating <span className="tabular-nums text-brass">{displayPuzzle.rating}</span> · you play{" "}
          {displayPuzzle.side === "w" ? "White" : "Black"}
        </p>
      )}
      {analysis && resolved && (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-sm text-mist">Analysis — last resolved puzzle</h3>
          <div className="mt-2 flex items-stretch gap-3">
            <div className="h-44">
              <EvalBar info={resolvedAnalysis.info} stm={resolvedTurn} flipped={resolved.side === "b"} />
            </div>
            <div className="min-w-0">
              <EnginePanelBody info={resolvedAnalysis.info} enabled={analysis} />
            </div>
          </div>
        </div>
      )}
      {reveal?.kind === "wrong" && <p className="mt-3 text-sm text-danger">Best was {reveal.bestSan}.</p>}
    </>
  );

  const statusLine = paused
    ? "Paused"
    : reveal?.kind === "wrong"
      ? `Missed — best was ${reveal.bestSan}`
      : reveal?.kind === "solved"
        ? "Solved"
        : opponentPending
          ? `${meta.label} replies…`
          : "";

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-2 px-2 pb-2 xl:min-h-0 xl:grid xl:h-full xl:grid-cols-[minmax(0,1fr)_20rem] xl:grid-rows-[minmax(0,1fr)] xl:gap-4 xl:p-0"
      data-fen={displayChess?.fen() ?? ""}
    >
      <div className="flex min-h-0 flex-1 flex-col items-center gap-2 xl:gap-3">
        <div className="flex min-h-0 w-full max-w-[40rem] flex-1 flex-col gap-2 max-lg:justify-center lg:flex-row lg:items-stretch xl:max-w-none">
          <SeatColumn className="shrink-0" top={seatProps(topColor)} bottom={seatProps(flipped ? "b" : "w")} />
          <div className="flex min-h-0 min-w-0 flex-1 items-stretch gap-2 max-lg:aspect-square max-lg:max-h-full max-lg:flex-none">
            {/* Below xl the board is square and fitted to the room, so it never scrolls the page;
                desktop keeps its natural width-filled size. The eval bar never sits beside the
                board mid-solve, so its column cannot shift the board either. */}
            <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center [container-type:size]">
              <div className="aspect-square w-[min(100cqw,100cqh)]">
                {displayChess && displayPuzzle && (
                  <Board
                    fen={displayChess.fen()}
                    orientation={flipped ? "black" : "white"}
                    interactive={!paused && !reveal && !opponentPending && !complete}
                    humanColors={[displayPuzzle.side]}
                    coordinates={settings.coordinates}
                    theme={settings.boardTheme}
                    pieceSet={settings.pieceSet ?? "standard"}
                    animate={settings.animations ?? true}
                    lastMove={last ? { from: last.from, to: last.to } : null}
                    arrows={reveal?.kind === "wrong" ? [{ from: reveal.bestUci.slice(0, 2), to: reveal.bestUci.slice(2, 4) }] : []}
                    onMove={onMove}
                    preselect={preselectSquare}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-center gap-2">
          <ActionButton icon={ArrowLeft} label="Back" onClick={onExit} />
          <ActionButton
            icon={paused ? Play : Pause}
            label={paused ? "Resume" : "Pause"}
            onClick={togglePause}
            disabled={complete || Boolean(reveal) || opponentPending}
            className={cn(paused && "border-brass text-brass")}
          />
          <ActionButton
            icon={BarChart3}
            label={analysis ? "Hide analysis" : "Analyze"}
            onClick={() => setAnalysis((on) => !on)}
            disabled={!resolved}
            title={resolved ? undefined : "Analysis unlocks once a puzzle resolves"}
            className={cn(analysis && "border-brass text-brass")}
          />
          <ActionButton icon={FlipVertical2} label="Flip board" onClick={flipOrientation} />
          <ActionButton icon={Info} label="Set details" onClick={() => setPanelOpen(true)} className="xl:hidden" />
        </div>
        {/* One fixed-height status strip: thinking, miss and solved lines all live here,
            so the board never shifts when one of them appears. */}
        <div className="scrollbar-hidden flex h-7 w-full max-w-[40rem] shrink-0 items-center overflow-x-auto xl:max-w-none">
          <div className="mx-auto flex shrink-0 items-center justify-center gap-2 text-sm">
            {statusLine && (
              <p className={cn("shrink-0", reveal?.kind === "wrong" ? "text-danger" : reveal?.kind === "solved" ? "text-ok" : "text-mist")}>
                {statusLine}
              </p>
            )}
          </div>
        </div>
        {complete && completedInfoRef.current && (
          <div className="fixed inset-0 z-40 grid place-items-center bg-scrim/70 p-4">
            <Panel className="w-full max-w-md text-center">
              <h2 className="text-2xl">{meta.label} complete</h2>
              <p className="mt-2 text-sm tabular-nums text-mist">
                {clockText(completedInfoRef.current.timeMs)} · {completedInfoRef.current.misses} missed
              </p>
              {isFlawless(session) && (
                <div className="mt-3">
                  <Pill tone="ok">Flawless</Pill>
                </div>
              )}
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button onClick={onRepeat}>Repeat set</Button>
                <Button variant="quiet" onClick={onExit}>Back to Puzzles</Button>
              </div>
            </Panel>
          </div>
        )}
      </div>
      {/* Desktop keeps the set panel inline; below xl it only exists in the popup. */}
      <Panel className="hidden min-h-0 overflow-y-auto xl:block">{sidePanel}</Panel>
      {panelOpen && (
        <div
          className="fixed inset-0 z-40 flex items-start justify-center bg-scrim/70 p-2 sm:p-4 xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Puzzle set details"
        >
          <div className="modal-card flex h-[calc(100dvh-1rem)] w-full max-w-md flex-col gap-3 overflow-hidden rounded-xl border border-line p-3 sm:h-[calc(100dvh-2rem)] sm:p-4">
            <div className="flex shrink-0 items-center justify-between gap-2">
              <h2 className="text-lg">Set details</h2>
              <button
                type="button"
                aria-label="Close set details"
                onClick={() => setPanelOpen(false)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-surface text-mist transition hover:text-ivory"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <div className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto">{sidePanel}</div>
          </div>
        </div>
      )}
    </div>
  );
}
