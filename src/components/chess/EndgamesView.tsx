import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Info,
  Lightbulb,
  RotateCcw,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { Chess } from "chess.js";
import { useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes } from "react";
import { judgeEndgame } from "@/lib/chess/endgame-result";
import { probeTablebase, type TablebaseProbe } from "@/lib/chess/tablebase.ts";
import { getEngine } from "@/lib/chess/engine";
import { dequeuePremove, dropAnsweredPremove, enqueuePremove, premoveLabel, type QueuedMove } from "@/lib/chess/premove";
import { applyUciMove, fenOk, replay } from "@/lib/chess/rules";
import { playTone, toneForSan } from "@/lib/chess/sound";
import { allEndgames, useOe } from "@/lib/chess/store";
import { assetUrl } from "@/lib/chess/asset-url";
import { ENDGAME_FAMILIES, ENDGAME_SUBCATEGORY_MAP } from "@/lib/chess/endgame-taxonomy";
import type { Difficulty, EndgameAttempt, EndgameFamily, EndgamePos, Prefs, Side } from "@/lib/chess/types";
import { Board } from "./Board";
import { BasicMateLesson } from "./BasicMateLesson";
import { EnginePanelBody } from "./EnginePanel";
import { EvalBar } from "./EvalBar";
import { seatRating, SeatColumn, type SeatChipProps } from "./SeatRail";
import { Button, cn, CollapsiblePanel, Field, Meter, Panel, Pill, TextInput } from "./ui";
import { useEngineAnalysis } from "@/lib/chess/use-engine-analysis";
import {
  ENDGAME_MASTERY_GOALS,
  ENDGAME_MASTERY_RANKS,
  endgameMasteryProgress,
  endgameMasteryTier,
} from "@/lib/chess/endgame-mastery";

const NO_PREFS: Prefs = {};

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

const RANKS: Difficulty[] = ["beginner", "intermediate", "advanced", "expert"];
/** The shelf order follows the sourced curriculum rather than a generated quota. */
const GROUPS: Array<EndgameFamily | "custom"> = [...ENDGAME_FAMILIES.map((family) => family.id), "custom"];
const GROUP_LABEL: Record<EndgameFamily | "custom", string> = {
  basic: "Basic mates",
  pawn: "Pawn endings",
  knight: "Knight endings",
  bishop: "Bishop endings",
  minor: "Minor-piece endings",
  rook: "Rook endings",
  queen: "Queen endings",
  "rook-minor": "Rook and minor piece",
  practical: "Practical and strategic",
  custom: "Your positions",
};
const GROUP_HINT: Record<EndgameFamily | "custom", string> = Object.fromEntries([
  ...ENDGAME_FAMILIES.map((family) => [family.id, family.description]),
  ["custom", "Positions you added from a FEN."],
]) as Record<EndgameFamily | "custom", string>;

function groupOf(pos: EndgamePos): EndgameFamily | "custom" {
  return pos.source === "user" ? "custom" : pos.family ?? (pos.pieceGroup === "mixed" ? "practical" : pos.pieceGroup);
}

function rankLabel(rank: Difficulty) {
  return rank[0].toUpperCase() + rank.slice(1);
}

function pct(solved: number, total: number) {
  return total ? (solved / total) * 100 : 0;
}

type Stats = Map<string, { tries: number; wins: number }>;

function solvedIn(rows: EndgamePos[], stats: Stats) {
  return rows.filter((pos) => (stats.get(pos.id)?.wins ?? 0) > 0).length;
}

function MenuSelect({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-xs text-mist">
      {label}
      <select
        className="h-11 rounded-lg border border-line bg-canvas px-3 text-sm text-ivory outline-none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

export function EndgamesView() {
  const custom = useOe((s) => s.endgames);
  const attempts = useOe((s) => s.attempts);
  const settings = useOe((s) => s.settings);
  const patchPrefs = useOe((s) => s.patchPrefs);
  const saveAttempt = useOe((s) => s.saveAttempt);
  const saveEndgame = useOe((s) => s.saveEndgame);
  const noteSuccess = useOe((s) => s.noteSuccess);
  const positions = useMemo(() => allEndgames(custom), [custom]);
  const basicPositions = useMemo(() => positions.filter((pos) => groupOf(pos) === "basic"), [positions]);
  const drill = useOe((s) => s.drill);
  const clearDrill = useOe((s) => s.clearDrill);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [draftFen, setDraftFen] = useState("");
  const [draftTitle, setDraftTitle] = useState("");
  const [subcategoryFilter, setSubcategoryFilter] = useState("all");

  // The shelf is a drill-down — piece group, then difficulty — and the two lists below it stay filterable.
  const prefs = settings.prefs ?? NO_PREFS;
  const filters = prefs.endgameFilters ?? {};
  const status = filters.status ?? "all";
  const setStatus = (next: string) => patchPrefs({ endgameFilters: { ...filters, status: next } });
  const side = filters.side ?? "all";
  const setSide = (next: "all" | Side) => patchPrefs({ endgameFilters: { ...filters, side: next } });
  const addCollapsed = prefs.endgameAddCollapsed ?? false;
  const setAddCollapsed = (next: boolean) => patchPrefs({ endgameAddCollapsed: next });
  const stats = useMemo(() => {
    const map = new Map<string, { tries: number; wins: number }>();
    for (const attempt of attempts) {
      if (attempt.success == null) continue;
      const row = map.get(attempt.endgameId) ?? { tries: 0, wins: 0 };
      row.tries += 1;
      if (attempt.success) row.wins += 1;
      map.set(attempt.endgameId, row);
    }
    return map;
  }, [attempts]);

  // The dashboard can ask for one exact drill; open it, then drop the request.
  useEffect(() => {
    if (!drill || drill.kind !== "endgame") return;
    if (positions.some((pos) => pos.id === drill.id)) setActiveId(drill.id);
    clearDrill();
  }, [drill, positions, clearDrill]);

  // One pass per group: how many positions it holds and how many are already banked.
  const groups = useMemo(() => {
    return GROUPS.map((key) => {
      const rows = positions.filter((pos) => groupOf(pos) === key);
      const byDifficulty = RANKS.map((rank) => {
        const slice = rows.filter((pos) => pos.difficulty === rank);
        return { rank, total: slice.length, solved: solvedIn(slice, stats) };
      }).filter((row) => row.total > 0);
      return { key, total: rows.length, solved: solvedIn(rows, stats), tried: rows.filter((pos) => stats.has(pos.id)).length, byDifficulty };
    }).filter((row) => row.total > 0);
  }, [positions, stats]);
  const group = groups.find((row) => row.key === filters.piece) ?? null;
  const rank = group?.byDifficulty.find((row) => row.rank === filters.difficulty)?.rank ?? null;
  const setGroup = (next: EndgameFamily | "custom" | "all") =>
    patchPrefs({ endgameFilters: { ...filters, piece: next, difficulty: "all" } });
  const setRank = (next: Difficulty) => patchPrefs({ endgameFilters: { ...filters, difficulty: next } });
  const backToGroup = () => patchPrefs({ endgameFilters: { ...filters, difficulty: "all" } });

  const groupSubtypes = group
    ? [...new Set(positions.filter((pos) => groupOf(pos) === group.key).map((pos) => pos.subcategory).filter((value): value is string => Boolean(value)))].sort()
    : [];
  const slice = group ? positions.filter((pos) => groupOf(pos) === group.key && (!rank || pos.difficulty === rank) && (subcategoryFilter === "all" || pos.subcategory === subcategoryFilter)) : positions;
  const filtered = slice.filter((pos) => {
    if (side !== "all" && pos.userSide !== side) return false;
    const row = stats.get(pos.id);
    if (status === "solved" && !(row && row.wins > 0)) return false;
    if (status === "failed" && !(row && row.tries > row.wins)) return false;
    if (status === "new" && row) return false;
    return true;
  });
  const active = positions.find((pos) => pos.id === activeId) ?? null;
  const activeLesson = basicPositions.find((pos) => pos.id === lessonId) ?? null;

  function randomOne() {
    const pick = filtered[Math.floor(Math.random() * filtered.length)];
    if (pick) setActiveId(pick.id);
  }
  function weakOne() {
    const ranked = [...filtered].sort((a, b) => {
      const sa = stats.get(a.id);
      const sb = stats.get(b.id);
      const ra = sa && sa.tries ? sa.wins / sa.tries : -1;
      const rb = sb && sb.tries ? sb.wins / sb.tries : -1;
      return ra - rb;
    });
    if (ranked[0]) setActiveId(ranked[0].id);
  }
  function addCustom() {
    if (!fenOk(draftFen.trim())) return;
    const chess = new Chess(draftFen.trim());
    const pos: EndgamePos = {
      id: `user-${crypto.randomUUID().slice(0, 8)}`,
      title: draftTitle.trim() || "Custom position",
      fen: chess.fen(),
      category: "Custom",
      pieceGroup: "mixed",
      difficulty: "intermediate",
      userSide: chess.turn(),
      objective: "checkmate",
      mateIn: null,
      maxMoves: 40,
      holdMoves: null,
      notes: "A position you added. Play until checkmate.",
      solution: [],
      source: "user",
      updatedAt: Date.now(),
    };
    saveEndgame(pos);
    setActiveId(pos.id);
    setDraftFen("");
    setDraftTitle("");
  }

  const solvedCount = solvedIn(positions, stats);

  const currentTier = endgameMasteryTier(solvedCount);
  const masteryProgress = endgameMasteryProgress(solvedCount);
  const mobileBadgesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scroller = mobileBadgesRef.current;
    if (!scroller || scroller.clientWidth === 0) return;
    const currentEl = scroller.querySelector<HTMLElement>(`[data-tier="${currentTier}"]`);
    if (!currentEl) return;
    const maxScroll = scroller.scrollWidth - scroller.clientWidth;
    let target = currentEl.offsetLeft - (scroller.clientWidth - currentEl.offsetWidth) / 2;
    scroller.scrollLeft = Math.max(0, Math.min(target, maxScroll));
  }, [currentTier]);

  // The trainer is the full-screen, no-scroll surface; every browse view scrolls inside main.
  if (activeLesson) {
    return (
      <BasicMateLesson
        key={activeLesson.id}
        pos={activeLesson}
        onExit={() => setLessonId(null)}
        onPractice={() => {
          setLessonId(null);
          setActiveId(activeLesson.id);
        }}
        onNext={() => {
          const index = basicPositions.findIndex((pos) => pos.id === activeLesson.id);
          const next = basicPositions[index + 1] ?? basicPositions[0];
          if (next) setLessonId(next.id);
        }}
      />
    );
  }
  if (active) {
    return (
      <Trainer
        key={active.id}
        pos={active}
        onExit={() => setActiveId(null)}
        onNext={() => {
          const index = filtered.findIndex((pos) => pos.id === active.id);
          const next = filtered[index + 1] ?? filtered[0];
          if (next) setActiveId(next.id);
        }}
        onSave={(attempt) => {
          saveAttempt(attempt);
          if (attempt.success) noteSuccess();
        }}
      />
    );
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-5 md:px-6 xl:h-auto xl:overflow-visible xl:p-0">
      <div className="grid gap-4 grid-cols-1">
        {group && rank ? (
        <>
          <Panel>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <Button variant="quiet" onClick={backToGroup}>Back to {GROUP_LABEL[group.key]}</Button>
                <h2 className="mt-2 text-2xl">{GROUP_LABEL[group.key]} · {rankLabel(rank)}</h2>
                <p className="mt-1 text-sm text-mist">{filtered.length} of {slice.length} positions</p>
              </div>
              <div className="flex gap-2">
                <Button onClick={randomOne} disabled={filtered.length === 0}>Random</Button>
                <Button variant="quiet" onClick={weakOne} disabled={filtered.length === 0}>Train weak</Button>
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <MenuSelect
                label="Your side"
                value={side}
                onChange={(value) => setSide(value as "all" | Side)}
                options={[{ value: "all", label: "Either" }, { value: "w", label: "White" }, { value: "b", label: "Black" }]}
              />
              <MenuSelect
                label="Progress"
                value={status}
                onChange={setStatus}
                options={[{ value: "all", label: "All" }, { value: "new", label: "New" }, { value: "solved", label: "Solved" }, { value: "failed", label: "Failed" }]}
              />
              <MenuSelect
                label="Named family"
                value={subcategoryFilter}
                onChange={setSubcategoryFilter}
                options={[{ value: "all", label: "All subcategories" }, ...groupSubtypes.map((value) => ({ value, label: ENDGAME_SUBCATEGORY_MAP[value]?.name ?? value.replaceAll("-", " ") }))]}
              />
            </div>
          </Panel>
          <div className="grid gap-2 md:grid-cols-2">
            {filtered.map((pos) => {
              const row = stats.get(pos.id);
              return (
                <article key={pos.id} className="rounded-xl border border-line bg-surface p-3 transition hover:border-brass">
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" className="min-w-0 text-left text-lg hover:text-brass" onClick={() => setActiveId(pos.id)}>{pos.title}</button>
                    <Pill tone={pos.difficulty === "beginner" ? "ok" : "brass"}>{pos.difficulty}</Pill>
                  </div>
                  <p className="mt-1 text-sm text-mist">{pos.category} · {pos.subcategory ? (ENDGAME_SUBCATEGORY_MAP[pos.subcategory]?.name ?? pos.subcategory.replaceAll("-", " ")) : pos.subtype?.replaceAll("-", " ")} · you play {pos.userSide === "w" ? "White" : "Black"} · {pos.objective === "win" ? "find the winning move" : pos.objective}</p>
                  {pos.sourceRating != null && <p className="mt-1 text-xs text-mist">Lichess rating {pos.sourceRating}{pos.themes?.length ? ` · ${pos.themes.slice(0, 2).join(", ")}` : ""}</p>}
                  <p className="mt-2 text-xs text-mist">{(row?.wins ?? 0) > 0 ? "Solved" : row ? "Not solved yet" : "Not tried"}{pos.mateIn ? ` · mate in ${pos.mateIn}` : ""}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="quiet" className="h-9 px-3" onClick={() => setActiveId(pos.id)}>Practice</Button>
                    {group.key === "basic" && (
                      <Button className="h-9 px-3" onClick={() => setLessonId(pos.id)}>
                        <BookOpen className="h-4 w-4" aria-hidden /> Interactive lesson
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {filtered.length === 0 && <p className="text-sm text-mist">Nothing here with these filters on.</p>}
        </>
      ) : group ? (
        <>
          <Panel>
            <Button variant="quiet" onClick={() => setGroup("all")}>Back to endgames</Button>
            <h2 className="mt-2 text-2xl">{GROUP_LABEL[group.key]}</h2>
            <p className="mt-1 text-sm text-mist">{GROUP_HINT[group.key]}</p>
            <div className="mt-3 flex flex-wrap gap-2" aria-label="Named endgame families">
              {groupSubtypes.slice(0, 12).map((value) => (
                <button key={value} type="button" className={cn("rounded-full border px-2.5 py-1 text-xs capitalize", subcategoryFilter === value ? "border-brass text-brass" : "border-line text-mist hover:text-ivory")} onClick={() => setSubcategoryFilter(subcategoryFilter === value ? "all" : value)}>
                  {ENDGAME_SUBCATEGORY_MAP[value]?.name ?? value.replaceAll("-", " ")}
                </button>
              ))}
            </div>
            <div className="mt-3">
              <Meter value={pct(group.solved, group.total)} label="Solved" detail={`${group.solved} of ${group.total} banked · ${group.tried} tried`} />
            </div>
          </Panel>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {group.byDifficulty.map((row) => (
              <button key={row.rank} type="button" className="rounded-xl border border-line bg-surface p-3 text-left hover:border-brass" onClick={() => setRank(row.rank)}>
                <h2 className="text-lg">{rankLabel(row.rank)}</h2>
                <p className="mt-1 text-xs text-mist">{row.total} position{row.total === 1 ? "" : "s"}</p>
                <div className="mt-3">
                  <Meter value={pct(row.solved, row.total)} />
                </div>
                <p className="mt-2 text-xs tabular-nums text-mist">{row.solved} solved</p>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <Panel className="min-w-0">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl">Endgames</h2>
                <p className="mt-1 text-sm text-mist">A {positions.length.toLocaleString()}-position source-backed curriculum covering basic mates, pawn and minor-piece endings, rook and queen technique, and practical endgames.</p>
              </div>
            </div>
            <div className="mt-3">
              <Meter value={pct(solvedCount, positions.length)} label="Solved" detail={`${solvedCount} of ${positions.length} banked`} />
            </div>
            <div className="mt-4">
              <div className="mb-2 flex flex-col items-center">
                <span className="text-center text-xs text-mist">Endgame Mastery</span>
                <span className="mt-1 text-center font-display text-2xl leading-tight text-ivory">{ENDGAME_MASTERY_RANKS[currentTier - 1]}</span>
              </div>
              {/* Desktop: full progression row with all 7 badges.
                  The track spans the badges' centers, so left/right offsets
                  match one badge's width (1/7 ≈ 7.14%). */}
              <div className="relative hidden grid-cols-7 gap-1 md:grid">
                {ENDGAME_MASTERY_RANKS.map((rank, i) => {
                  const tier = i + 1;
                  const earned = tier <= currentTier;
                  const current = tier === currentTier;
                  return (
                    <div key={rank} className="relative z-10 flex flex-col items-center gap-1">
                      <span className="grid h-[4.5rem] w-[4.5rem] place-items-center">
                        <img
                          src={assetUrl(`/endgame-badges/${tier}-${rank.toLowerCase()}.svg`)}
                          alt={rank}
                          aria-current={current ? "step" : undefined}
                          className={`rounded-full border transition-[width,height,filter] duration-300 ${current ? "h-[4.5rem] w-[4.5rem] border-brass drop-shadow-[0_0_10px_rgba(212,175,55,0.55)]" : `h-12 w-12 ${earned ? "border-brass" : "border-line"}`}`}
                          loading="lazy"
                        />
                      </span>
                      <span className={`text-center text-[9px] leading-tight ${earned ? "text-ivory" : "text-mist"}`}>{rank}</span>
                    </div>
                  );
                })}
                <div className="pointer-events-none absolute left-[7.14%] right-[7.14%] top-9 z-0 h-[3px] rounded-full bg-brass/20" aria-hidden>
                  <span
                    className="block h-full rounded-full bg-brass shadow-[0_0_8px_rgba(212,175,55,0.7)] transition-[width] duration-500"
                    style={{ width: `${masteryProgress}%` }}
                  />
                </div>
              </div>
              {/* Mobile: swipeable full progression row with all seven badges.
                  Horizontal scrolling keeps everything on screen; the current
                  tier auto-centers on mount and on every tier change. */}
              <div className="scrollbar-hidden overflow-x-auto pb-2 md:hidden max-w-full snap-x snap-mandatory" ref={mobileBadgesRef}>
                <div className="relative flex w-max gap-1">
                  {ENDGAME_MASTERY_RANKS.map((rank, i) => {
                    const tier = i + 1;
                    const earned = tier <= currentTier;
                    const current = tier === currentTier;
                    return (
                      <div
                        key={rank}
                        data-tier={tier}
                        className="relative z-10 flex w-[4.5rem] shrink-0 snap-center flex-col items-center gap-1"
                      >
                        <span className="grid h-[4.5rem] w-[4.5rem] place-items-center">
                          <img
                            src={assetUrl(`/endgame-badges/${tier}-${rank.toLowerCase()}.svg`)}
                            alt={rank}
                            aria-current={current ? "step" : undefined}
                            className={`rounded-full border transition-[width,height,filter] duration-300 ${current ? "h-[4.5rem] w-[4.5rem] border-brass drop-shadow-[0_0_10px_rgba(212,175,55,0.55)]" : `h-12 w-12 ${earned ? "border-brass" : "border-line"}`}`}
                            loading="lazy"
                          />
                        </span>
                        <span className={`text-center text-[9px] leading-tight ${earned ? "text-ivory" : "text-mist"}`}>{rank}</span>
                      </div>
                    );
                  })}
                  <div className="pointer-events-none absolute left-9 right-9 top-9 z-0 h-[3px] rounded-full bg-brass/20" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-brass shadow-[0_0_8px_rgba(212,175,55,0.7)] transition-[width] duration-500"
                      style={{ width: `${masteryProgress}%` }}
                    />
                  </div>
                </div>
              </div>
              <p className="mt-3 text-xs text-mist">
                {(() => {
                  if (currentTier >= 7) return "Max rank reached — Grandmaster!";
                  const nextGoal = ENDGAME_MASTERY_GOALS[currentTier - 1];
                  const nextRank = ENDGAME_MASTERY_RANKS[currentTier];
                  const remaining = nextGoal - solvedCount;
                  return `Solve ${remaining} more position${remaining === 1 ? "" : "s"} to reach ${nextRank}.`;
                })()}
              </p>
            </div>
          </Panel>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {groups.map((row) => (
              <button key={row.key} type="button" className="rounded-xl border border-line bg-surface p-3 text-left hover:border-brass" onClick={() => setGroup(row.key)}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg">{GROUP_LABEL[row.key]}</h2>
                  <Pill tone={row.solved === row.total ? "ok" : "mist"}>{row.solved}/{row.total}</Pill>
                </div>
                <p className="mt-1 text-sm text-mist">{GROUP_HINT[row.key]}</p>
                <div className="mt-3">
                  <Meter value={pct(row.solved, row.total)} />
                </div>
                <p className="mt-2 text-xs tabular-nums text-mist">{row.tried} tried · {row.byDifficulty.length} level{row.byDifficulty.length === 1 ? "" : "s"}</p>
              </button>
            ))}
          </div>
          <CollapsiblePanel title="Add a position" collapsed={addCollapsed} onToggle={() => setAddCollapsed(!addCollapsed)}>
            <div className="grid gap-2 md:grid-cols-2">
              <Field label="Title"><TextInput value={draftTitle} onChange={(event) => setDraftTitle(event.target.value)} /></Field>
              <Field label="FEN"><TextInput value={draftFen} onChange={(event) => setDraftFen(event.target.value)} /></Field>
            </div>
            <Button className="mt-3" onClick={addCustom} disabled={!fenOk(draftFen.trim())}>Save position</Button>
          </CollapsiblePanel>
        </>
        )}
      </div>
    </div>
  );
}

function Trainer({ pos, onExit, onNext, onSave }: { pos: EndgamePos; onExit: () => void; onNext: () => void; onSave: (attempt: EndgameAttempt) => void }) {
  const settings = useOe((s) => s.settings);
  const profile = useOe((s) => s.profile);
  const [sans, setSans] = useState<string[]>([]);
  const [hints, setHints] = useState(0);
  const [arrow, setArrow] = useState<{ from: string; to: string }[]>([]);
  const [started, setStarted] = useState(() => Date.now());
  const [attemptId, setAttemptId] = useState(() => crypto.randomUUID());
  const [settled, setSettled] = useState(false);
  const [exploring, setExploring] = useState(false);
  const [note, setNote] = useState("");
  const [thinking, setThinking] = useState(false);
  const [seats, setSeats] = useState<Record<Side, "you" | "stockfish">>({
    w: pos.userSide === "w" ? "you" : "stockfish",
    b: pos.userSide === "b" ? "you" : "stockfish",
  });
  const [engineError, setEngineError] = useState("");
  const [engineNonce, setEngineNonce] = useState(0);
  const [analysis, setAnalysis] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<"theme" | "moves">("theme");
  const [tablebase, setTablebase] = useState<TablebaseProbe | null>(null);
  const [premoves, setPremoves] = useState<QueuedMove[]>([]);
  const [premoveNote, setPremoveNote] = useState("");
  const saved = useRef(false);
  const tries = useRef(0);
  const played = useMemo(() => replay(pos.fen, sans), [pos.fen, sans]);
  const uciKey = played.uci.join(" ");
  const judgement = judgeEndgame(played.chess, pos);
  const turn = played.chess.turn();
  const engineTurn = (!settled || exploring) && (judgement.state === "playing" || exploring) && seats[turn] === "stockfish";
  const humans = (["w", "b"] as Side[]).filter((side) => seats[side] === "you");
  const hasHuman = humans.length > 0;
  const flipped = seats.b === "you" && seats.w !== "you";
  const topColor: Side = flipped ? "w" : "b";
  const engineStrength = settings.endgameMaximum ? "max" : settings.playStrength;
  const seatProps = (color: Side): SeatChipProps => ({
    seat: seats[color],
    name: seats[color] === "you" ? profile.name : "Stockfish",
    avatar: seats[color] === "you" ? profile.avatar : undefined,
    rating: seatRating(seats[color], engineStrength),
  });
  const last = played.chess.history({ verbose: true }).at(-1);
  // The takeover search owns the engine during engine turns, so analysis yields to it.
  const evalAnalysis = useEngineAnalysis({
    fen: pos.fen,
    uciMoves: played.uci,
    enabled: analysis && !engineTurn && (!settled || exploring) && (judgement.state === "playing" || exploring),
  });

  useEffect(() => {
    let cancelled = false;
    setTablebase(null);
    void probeTablebase(pos.fen).then((result) => { if (!cancelled) setTablebase(result); });
    return () => { cancelled = true; };
  }, [pos.fen]);

  useEffect(() => {
    if (judgement.state === "playing" || saved.current) return;
    saved.current = true;
    setSettled(true);
    setNote(hasHuman ? judgement.reason : "Computer v computer — this result does not count toward endgame progress.");
    playTone(judgement.state === "solved" ? "done" : "fail");
    if (!hasHuman) return;
    onSave({
      id: attemptId,
      endgameId: pos.id,
      startedAt: started,
      finishedAt: Date.now(),
      success: judgement.state === "solved",
      moves: judgement.userMoves,
      hints,
      timeMs: Date.now() - started,
      updatedAt: Date.now(),
    });
  }, [judgement.state, judgement.reason, judgement.userMoves, hasHuman, settled, attemptId, hints, onSave, pos.id, started]);

  useEffect(() => {
    tries.current = 0;
  }, [pos.id, sans.length]);

  useEffect(() => {
    if (!engineTurn) return;
    let cancel = false;
    const engine = getEngine();
    setThinking(true);
    const movetime = settings.endgameMaximum ? settings.endgameThinkMs : settings.playThinkMs;
    engine
      .go({
        fen: pos.fen,
        uciMoves: uciKey ? uciKey.split(" ") : [],
        movetime,
        strength: settings.endgameMaximum ? "max" : settings.playStrength,
      })
      .then((best) => {
        if (cancel) return;
        const next = best ? applyUciMove(pos.fen, sans, best) : null;
        if (!next) {
          if (tries.current < 2) {
            tries.current += 1;
            setEngineNonce((value) => value + 1);
            return;
          }
          setEngineError(best ? "Stockfish returned a move this position rejects." : "Stockfish did not answer.");
          return;
        }
        tries.current = 0;
        setEngineError("");
        setSans(next);
        playTone(toneForSan(next[next.length - 1] ?? ""));
      })
      .catch((error: unknown) => {
        if (cancel) return;
        if (tries.current < 2) {
          tries.current += 1;
          setEngineNonce((value) => value + 1);
          return;
        }
        setEngineError(error instanceof Error ? error.message : "Engine error");
      })
      .finally(() => {
        if (!cancel) setThinking(false);
      });
    return () => {
      cancel = true;
      engine.stop();
    };
  }, [engineTurn, exploring, pos.fen, uciKey, sans, engineNonce, settings.endgameMaximum, settings.endgameThinkMs, settings.playStrength, settings.playThinkMs]);

  function playMove(from: string, to: string, promotion?: string) {
    try {
      const moved = played.chess.move({ from, to, promotion: promotion as "q" | "r" | "b" | "n" | undefined });
      setSans((rows) => [...rows, moved.san]);
      setArrow([]);
      playTone(toneForSan(moved.san));
      return true;
    } catch {
      return false;
    }
  }

  function queuePremove(move: QueuedMove) {
    setPremoveNote("");
    setPremoves((queue) => enqueuePremove(queue, move));
  }

  function onMove(from: string, to: string, promotion?: string) {
    if (settled && !exploring) return;
    const piece = played.chess.get(from as "a1");
    if (!piece || seats[piece.color] !== "you") return;
    if (thinking || piece.color !== turn) {
      queuePremove({ from, to, promotion, color: piece.color });
      return;
    }
    // A move made by hand answers the queued head that was waiting for this turn — unless the flush
    // already spent it, in which case the next entry is aimed at a later turn and stays put.
    if (claimPremoveTurn()) setPremoves((queue) => dropAnsweredPremove(queue, piece.color));
    playMove(from, to, promotion);
  }

  const premoveSlot = useRef("");
  // One queue entry per turn, so an illegal head is cancelled alone instead of cascading into the next.
  function claimPremoveTurn() {
    const slot = `${turn}${sans.length}`;
    if (premoveSlot.current === slot) return false;
    premoveSlot.current = slot;
    return true;
  }

  useEffect(() => {
    if (settled || thinking || seats[turn] !== "you" || (judgement.state !== "playing" && !exploring) || premoves.length === 0) return;
    // The head waits for its own side's turn, so a two-human queue is not judged against the other clock.
    if (premoves[0].color !== turn) return;
    if (!claimPremoveTurn()) return;
    const { move, cancelled, remaining } = dequeuePremove(played.chess.fen(), premoves);
    setPremoves(remaining);
    if (cancelled) setPremoveNote(`${premoveLabel(cancelled)} is no longer legal, so it was dropped.`);
    if (move) playMove(move.from, move.to, move.promotion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [premoves, turn, thinking, settled, sans, exploring]);

  async function hint() {
    const studyMove = pos.solution[played.uci.length];
    if (studyMove) {
      setArrow([{ from: studyMove.slice(0, 2), to: studyMove.slice(2, 4) }]);
      setHints((value) => value + 1);
      return;
    }
    const engine = getEngine();
    const best = await engine.go({ fen: pos.fen, uciMoves: played.uci, movetime: 700, strength: "max" });
    if (!best) return;
    setArrow([{ from: best.slice(0, 2), to: best.slice(2, 4) }]);
    setHints((value) => value + 1);
  }

  function takeback() {
    setSettled(false);
    setExploring(false);
    saved.current = false;
    setNote("");
    setPremoves([]);
    setPremoveNote("");
    premoveSlot.current = "";
    setSans((rows) => {
      if (rows.length === 0) return rows;
      const lastColor = replay(pos.fen, rows).chess.history({ verbose: true }).at(-1)?.color;
      if (lastColor && lastColor !== pos.userSide) return rows.slice(0, -2);
      return rows.slice(0, -1);
    });
  }

  function retry() {
    saved.current = false;
    setExploring(false);
    setSans([]);
    setSettled(false);
    setNote("");
    setArrow([]);
    setPremoves([]);
    setPremoveNote("");
    premoveSlot.current = "";
    // Fresh attempt identity so the retry is recorded as a new row instead of overwriting.
    setAttemptId(crypto.randomUUID());
    setStarted(Date.now());
  }

  const resultTitle = !hasHuman
    ? "Computer v computer"
    : judgement.state === "solved"
      ? "Solved"
      : judgement.reason.includes("Move budget")
        ? "Move budget exhausted. Try again?"
        : "Not this time";

  const history = played.chess.history({ verbose: true });

  function continueExploring() {
    setExploring(true);
    setSettled(false);
    setNote("Correct move recorded. Continue exploring the endgame.");
    setArrow([]);
    setPremoves([]);
    setPremoveNote("");
    premoveSlot.current = "";
  }

  const themeCard = (
    <>
      <h2 className="text-2xl">{pos.title}</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        <Pill>{pos.category}</Pill>
        <Pill tone="brass">{pos.difficulty}</Pill>
        <Pill tone="ok">{pos.objective}</Pill>
      </div>
      <p className="mt-3 text-sm text-mist">{pos.notes}</p>
      {tablebase && <p className="mt-2 text-xs text-mist">Syzygy: <span className="capitalize text-ivory">{tablebase.category.replace("-", " ")}</span>{tablebase.dtz != null ? ` · DTZ ${tablebase.dtz}` : ""}{tablebase.dtm != null ? ` · DTM ${tablebase.dtm}` : ""}</p>}
      {pos.sourceRating != null && <p className="mt-2 text-xs text-mist">Lichess rating {pos.sourceRating}{pos.sourcePopularity != null ? ` · popularity ${pos.sourcePopularity}` : ""}</p>}
      {pos.sourceName && (
        <p className="mt-3 text-xs text-mist">
          Source: {pos.sourceUrl ? <a className="text-brass underline" href={pos.sourceUrl} target="_blank" rel="noreferrer">{pos.sourceName}</a> : pos.sourceName}
        </p>
      )}
      <div className="mt-4 grid gap-2">
        {(["w", "b"] as Side[]).map((side) => (
          <div key={side} className="flex items-center justify-between gap-2">
            <span className="text-sm">{side === "w" ? "White" : "Black"}</span>
            <div className="flex gap-2">
              <Button variant={seats[side] === "you" ? "primary" : "quiet"} onClick={() => setSeats((current) => ({ ...current, [side]: "you" }))}>Human</Button>
              <Button variant={seats[side] === "stockfish" ? "primary" : "quiet"} onClick={() => setSeats((current) => ({ ...current, [side]: "stockfish" }))}>Computer</Button>
            </div>
          </div>
        ))}
      </div>
      {!hasHuman && <p className="mt-3 text-xs text-mist">Computer v computer is for analysis and never banks a solve.</p>}
      {pos.mateIn != null && <p className="mt-2 text-sm">Mate in {pos.mateIn}.</p>}
      <p className="mt-3 text-sm">Moves {judgement.userMoves}{pos.maxMoves ? ` / ${pos.maxMoves}` : ""}{pos.holdMoves ? ` · hold ${pos.holdMoves}` : ""}</p>
      {pos.solution.length > 0 && <p className="mt-3 text-sm">{pos.objective === "win" ? "Find the published practical move. Hint reveals it." : "Study line available · use Hint to reveal the next published move."}</p>}
      {analysis && (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-sm text-mist">Engine</h3>
          <div className="mt-1">
            <EnginePanelBody info={evalAnalysis.info} enabled={analysis} />
          </div>
        </div>
      )}
      {note && <p className="mt-4 text-lg text-brass">{note}</p>}
      <p className="mt-4 text-xs text-mist break-all">{pos.fen}</p>
    </>
  );

  const movesList = (
    <ol className="grid gap-1 text-sm tabular-nums">
      {history.map((move, index) => (
        <li key={`${move.san}-${index}`} className="flex items-center gap-2 rounded-md px-1 py-0.5">
          <span className="w-7 text-right text-mist">{index + 1}.</span>
          <span
            className={cn("h-2.5 w-2.5 shrink-0 rounded-full border border-line", move.color === "w" ? "bg-board-light" : "bg-board-dark")}
            aria-hidden
          />
          <span className="text-ivory">{move.san}</span>
        </li>
      ))}
      {history.length === 0 && <li className="px-1 text-mist">No moves yet.</li>}
    </ol>
  );

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-2 px-2 pb-2 xl:min-h-0 xl:grid xl:h-full xl:grid-cols-[minmax(0,1fr)_20rem] xl:grid-rows-[minmax(0,1fr)] xl:gap-4 xl:p-0"
      data-fen={played.chess.fen()}
    >
      <div className="flex min-h-0 flex-1 flex-col items-center gap-2 xl:gap-3">
        <div className="flex min-h-0 w-full max-w-[40rem] flex-1 flex-col gap-2 max-lg:justify-center lg:flex-row lg:items-stretch xl:max-w-none">
          <SeatColumn
            className="shrink-0"
            top={seatProps(topColor)}
            bottom={seatProps(flipped ? "b" : "w")}
          />
          <div className="flex min-h-0 min-w-0 flex-1 items-stretch gap-2 max-lg:aspect-square max-lg:max-h-full max-lg:flex-none">
            {analysis && <EvalBar info={evalAnalysis.info} stm={turn} flipped={flipped} />}
            {/* Below xl the board is square and fitted to the room, so it never scrolls the page;
                desktop keeps its natural width-filled size. */}
            <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center [container-type:size]">
              <div className="aspect-square w-[min(100cqw,100cqh)]">
                <Board
                fen={played.chess.fen()}
                orientation={flipped ? "black" : "white"}
                interactive={!settled && hasHuman}
                humanColors={humans}
                onPremove={queuePremove}
                coordinates={settings.coordinates}
                theme={settings.boardTheme}
                pieceSet={settings.pieceSet ?? "standard"}
                animate={settings.animations ?? true}
                lastMove={last ? { from: last.from, to: last.to } : null}
                premoves={premoves}
                arrows={analysis ? [...arrow, ...evalAnalysis.arrows] : arrow}
                onMove={onMove}
                />
              </div>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-center gap-2">
          <ActionButton icon={ArrowLeft} label="Back" onClick={onExit} />
          <ActionButton icon={Lightbulb} label="Hint" onClick={() => void hint()} />
          <ActionButton icon={Undo2} label="Takeback" onClick={takeback} />
          <ActionButton icon={RotateCcw} label="Retry" onClick={retry} />
          <ActionButton
            icon={BarChart3}
            label={analysis ? "Hide analysis" : "Analyze"}
            onClick={() => setAnalysis((on) => !on)}
            className={cn(analysis && "border-brass text-brass")}
          />
          <ActionButton icon={Info} label="Theme" onClick={() => setThemeOpen(true)} className="xl:hidden" />
        </div>
        {/* One fixed-height status strip: the engine's thinking line, errors, notes and queued
            premoves all live here, so the board never shifts when one of them appears. */}
        <div className="scrollbar-hidden flex h-7 w-full max-w-[40rem] shrink-0 items-center overflow-x-auto xl:max-w-none">
          <div className="mx-auto flex shrink-0 items-center justify-center gap-2 text-sm">
            {thinking && <p className="shrink-0 text-mist">Stockfish is thinking.</p>}
            {engineError && (
              <p className="shrink-0 text-danger">
                {engineError}{" "}
                <button type="button" className="underline" onClick={() => setEngineNonce((value) => value + 1)}>Try again</button>
              </p>
            )}
            {premoveNote && <p className="shrink-0 text-xs text-danger">{premoveNote}</p>}
            {premoves.length > 0 && (
              <>
                <span className="shrink-0 text-mist">Queued:</span>
                {premoves.map((move, index) => (
                  <span key={`${move.from}${move.to}${index}`} className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface-2 py-1 pl-2 pr-1">
                    <span className="tabular-nums text-mist">{index + 1}</span>
                    <span className="text-ivory">{premoveLabel(move)}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${premoveLabel(move)} from the queue`}
                      className="grid h-5 w-5 place-items-center rounded-full text-mist hover:bg-surface hover:text-ivory"
                      onClick={() => setPremoves((queue) => queue.filter((_, i) => i !== index))}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <button type="button" className="shrink-0 rounded-full px-2 py-1 text-mist hover:bg-surface-2 hover:text-ivory" onClick={() => { setPremoves([]); setPremoveNote(""); }}>
                  Clear
                </button>
              </>
            )}
          </div>
        </div>
        {settled && !exploring && (
          <div className="fixed inset-0 z-40 grid place-items-center bg-scrim/70 p-4">
            <Panel className="w-full max-w-md text-center">
              <h2 className="text-2xl">{resultTitle}</h2>
              <p className="mt-2 text-sm text-mist">{note}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button onClick={onNext}>Next position</Button>
                {judgement.state === "solved" && <Button variant="quiet" onClick={continueExploring}>Continue exploring</Button>}
                <Button variant="quiet" onClick={retry}>Try again</Button>
                <Button variant="quiet" onClick={onExit}>Back to menu</Button>
              </div>
            </Panel>
          </div>
        )}
      </div>
      {/* Desktop keeps the theme card inline; below xl it only exists in the popup. */}
      <Panel className="hidden min-h-0 overflow-y-auto xl:block">
        {themeCard}
      </Panel>
      {themeOpen && (
        <div
          className="fixed inset-0 z-40 flex items-start justify-center bg-scrim/70 p-2 sm:p-4 xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Endgame theme"
        >
          <div className="modal-card flex h-[calc(100dvh-1rem)] w-full max-w-md flex-col gap-3 overflow-hidden rounded-xl border border-line p-3 sm:h-[calc(100dvh-2rem)] sm:p-4">
            <div className="flex shrink-0 items-center justify-between gap-2">
              <nav aria-label="Endgame panels" className="flex shrink-0 gap-1 rounded-lg border border-line bg-surface-2 p-1">
                {([["theme", "Theme"], ["moves", "Moves"]] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={panelTab === id}
                    onClick={() => setPanelTab(id)}
                    className={cn(
                      "h-9 shrink-0 rounded-md px-3 text-sm transition",
                      panelTab === id ? "bg-brass text-on-accent" : "text-mist hover:bg-surface hover:text-ivory",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </nav>
              <button
                type="button"
                aria-label="Close theme panel"
                onClick={() => setThemeOpen(false)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-surface text-mist transition hover:text-ivory"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <div className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto">{panelTab === "theme" ? themeCard : movesList}</div>
          </div>
        </div>
      )}
    </div>
  );
}
