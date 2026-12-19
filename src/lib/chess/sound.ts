let enabled = true;
const sounds: Partial<Record<"move" | "capture" | "check" | "done" | "fail", HTMLAudioElement>> = {};

export function setSoundEnabled(next: boolean) {
  enabled = next;
}

function load(kind: "move" | "capture" | "check" | "done" | "fail") {
  if (typeof window === "undefined") return;
  const audio = new Audio(`/sound/${kind}.mp3`);
  audio.preload = "auto";
  sounds[kind] = audio;
}

["move", "capture", "check", "done", "fail"].forEach(load);

export function playTone(kind: "move" | "capture" | "check" | "done" | "fail") {
  if (!enabled) return;
  const audio = sounds[kind];
  if (!audio) return;
  audio.currentTime = 0;
  const p = audio.play();
  if (p instanceof Promise) p.catch(() => {});
}
