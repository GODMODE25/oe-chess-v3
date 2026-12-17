import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { computeAchievements, type Achievement } from "@/lib/chess/achievements";
import { useOe } from "@/lib/chess/store";
import { ACHIEVEMENT_ICONS } from "./AchievementsView";
import { Button, Pill } from "./ui";

const CONFETTI_COLORS = ["#c9923a", "#e4b56a", "#f4efe4", "#7fd6ff", "#8ea56a"];

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vRot: number;
  color: string;
  alpha: number;
};

/** Full-viewport confetti burst rendered on a non-interactive canvas. */
function ConfettiBurst({ burstKey, enabled }: { burstKey: string; enabled: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const originX = width * 0.5;
    const originY = height * 0.36;
    const count = 95;
    const particles: Particle[] = Array.from({ length: count }, (_, idx) => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.35;
      const speed = 5 + Math.random() * 11;
      return {
        x: originX + (Math.random() - 0.5) * 48,
        y: originY + (Math.random() - 0.5) * 24,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.24,
        color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
        alpha: 1,
      };
    });

    let raf = 0;
    const start = performance.now();
    const durationMs = 2600;

    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, width, height);
      let alive = 0;
      for (const p of particles) {
        p.vy += 0.26;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        if (elapsed > durationMs * 0.6) {
          p.alpha = Math.max(0, 1 - (elapsed - durationMs * 0.6) / (durationMs * 0.4));
        }
        if (p.alpha <= 0 || p.y > height + 40) continue;
        alive++;
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (alive > 0 && elapsed < durationMs) {
        raf = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    raf = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [burstKey, enabled]);

  if (!enabled) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] h-full w-full"
    />
  );
}

/** Watches store state for newly unlocked achievements and presents a celebratory popup + confetti. */
export function AchievementCelebration() {
  const booted = useOe((s) => s.booted);
  const profile = useOe((s) => s.profile);
  const games = useOe((s) => s.games);
  const reviews = useOe((s) => s.reviews);
  const attempts = useOe((s) => s.attempts);
  const puzzleSets = useOe((s) => s.puzzleSets);
  const animations = useOe((s) => s.settings.animations ?? true);
  const setNav = useOe((s) => s.setNav);
  const patchPrefs = useOe((s) => s.patchPrefs);

  const achievements = useMemo(
    () => computeAchievements({ profile, games, reviews, attempts, puzzleSets }),
    [profile, games, reviews, attempts, puzzleSets],
  );

  const seenUnlockedRef = useRef<Set<string> | null>(null);
  const [queue, setQueue] = useState<Achievement[]>([]);

  useEffect(() => {
    if (!booted) return;
    const currentUnlocked = achievements.filter((row) => row.unlocked);
    if (!seenUnlockedRef.current) {
      seenUnlockedRef.current = new Set(currentUnlocked.map((row) => row.id));
      return;
    }
    const newlyUnlocked = currentUnlocked.filter((row) => !seenUnlockedRef.current!.has(row.id));
    if (!newlyUnlocked.length) return;
    for (const row of newlyUnlocked) {
      seenUnlockedRef.current.add(row.id);
    }
    setQueue((prev) => {
      const existingIds = new Set(prev.map((item) => item.id));
      const additions = newlyUnlocked.filter((item) => !existingIds.has(item.id));
      return additions.length ? [...prev, ...additions] : prev;
    });
  }, [booted, achievements]);

  const current = queue[0] ?? null;

  useEffect(() => {
    if (!current) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setQueue((prev) => prev.slice(1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current]);

  if (!current) return null;

  const Icon = ACHIEVEMENT_ICONS[current.icon];
  const dismiss = () => setQueue((prev) => prev.slice(1));
  const openAchievements = () => {
    patchPrefs({ profileSection: "achievements" });
    setNav("profile");
    setQueue([]);
  };

  return (
    <>
      <ConfettiBurst burstKey={current.id} enabled={animations} />
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/65 p-4"
        onClick={dismiss}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="achievement-unlock-title"
          className="modal-card relative w-full max-w-md rounded-2xl border border-brass/70 p-6 shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            aria-label="Close achievement popup"
            onClick={dismiss}
            className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-mist hover:bg-surface-2 hover:text-ivory"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
          <div className="flex flex-col items-center text-center">
            <span className="grid h-16 w-16 place-items-center rounded-2xl border border-brass/60 bg-brass/15 text-brass shadow-lg">
              <Icon className="h-8 w-8" aria-hidden />
            </span>
            <div className="mt-4 flex items-center gap-2">
              <Pill tone="ok">Achievement unlocked</Pill>
              {queue.length > 1 && <Pill tone="brass">+{queue.length - 1} more</Pill>}
            </div>
            <h2 id="achievement-unlock-title" className="mt-3 font-display text-3xl text-ivory">
              {current.title}
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-mist">{current.description}</p>
            <div className="mt-6 flex w-full flex-wrap justify-center gap-2">
              <Button variant="quiet" onClick={openAchievements}>
                View achievements
              </Button>
              <Button variant="primary" onClick={dismiss}>
                {queue.length > 1 ? "Next" : "Awesome"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
