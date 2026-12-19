export type Tone = "move" | "capture" | "check" | "done" | "fail";

const KINDS: Tone[] = ["move", "capture", "check", "done", "fail"];

/** Two players per cue, so a fast sequence (capture, check, game over) never cuts itself off. */
const VOICES = 2;

let enabled = true;
let primed = false;
const pools = new Map<Tone, HTMLAudioElement[]>();
const started = new WeakMap<HTMLAudioElement, number>();
let stamp = 0;
let rotation = 0;

export function setSoundEnabled(next: boolean) {
  enabled = next;
}

function pool(kind: Tone): HTMLAudioElement[] {
  let list = pools.get(kind);
  if (!list) {
    list = Array.from({ length: VOICES }, () => {
      const audio = new Audio(`/sound/${kind}.mp3`);
      audio.preload = "auto";
      return audio;
    });
    pools.set(kind, list);
  }
  return list;
}

function pick(kind: Tone) {
  const list = pool(kind);
  return list.find((audio) => audio.paused || audio.ended) ?? list[rotation++ % list.length];
}

/**
 * Browsers only let an element start playback from a gesture, and they remember that per element.
 * The first tap of a visit therefore starts every voice muted and pauses it again at once: the
 * element is now unlocked, and the sounds that later arrive from engine replies, timers or
 * game-over effects play too. Muted start/pause is synchronous, so the cue fired by that same
 * tap is not swallowed.
 */
function prime() {
  if (primed || typeof window === "undefined") return;
  primed = true;
  for (const kind of KINDS) {
    for (const audio of pool(kind)) {
      try {
        audio.muted = true;
        const attempt = audio.play();
        audio.pause();
        audio.muted = false;
        if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
      } catch {
        audio.muted = false;
      }
    }
  }
  resumeSynth();
}

if (typeof window !== "undefined") {
  const options: AddEventListenerOptions = { once: true, capture: true, passive: true };
  const unlock = () => prime();
  window.addEventListener("pointerdown", unlock, options);
  window.addEventListener("touchstart", unlock, options);
  window.addEventListener("keydown", unlock, options);
}

let synthCtx: AudioContext | null = null;

function resumeSynth() {
  if (synthCtx && synthCtx.state === "suspended") void synthCtx.resume();
}

/**
 * Safety net: if an asset is missing, undecodable or refused, the move still gets an audible cue
 * instead of silently going quiet.
 */
function playSynth(kind: Tone) {
  if (typeof window === "undefined") return;
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    synthCtx ??= new Ctor();
    const ctx = synthCtx;
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq =
      kind === "move" ? 520 : kind === "capture" ? 180 : kind === "check" ? 740 : kind === "done" ? 880 : 140;
    osc.type = kind === "capture" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(freq, now);
    if (kind === "done") osc.frequency.exponentialRampToValueAtTime(1320, now + 0.18);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === "done" ? 0.28 : 0.09));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  } catch {
    /* Sound is a nicety; never let it break a move. */
  }
}

export function playTone(kind: Tone) {
  if (!enabled || typeof window === "undefined") return;
  if (!primed) prime();
  const audio = pick(kind);
  const token = ++stamp;
  started.set(audio, token);
  try {
    audio.currentTime = 0;
  } catch {
    /* Not buffered yet; play() starts it from the beginning anyway. */
  }
  let attempt: Promise<void> | undefined;
  try {
    attempt = audio.play();
  } catch {
    playSynth(kind);
    return;
  }
  if (attempt && typeof attempt.catch === "function") {
    attempt.catch(() => {
      // A newer cue on this voice aborted this one - that is a restart, not a failure.
      if (started.get(audio) !== token) return;
      playSynth(kind);
    });
  }
}

/** The cue a move deserves, read off its SAN: check or mate first, then captures, then a plain move. */
export function toneForSan(san: string): Tone {
  if (san.endsWith("+") || san.endsWith("#")) return "check";
  return san.includes("x") ? "capture" : "move";
}
