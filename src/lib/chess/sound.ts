const sounds: Partial<Record<"move" | "capture" | "check" | "done" | "fail", HTMLAudioElement>> = {};

function get(kind: "move" | "capture" | "check" | "done" | "fail"): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sounds[kind]) {
    const audio = new Audio(`/sound/${kind}.mp3`);
    audio.preload = "auto";
    sounds[kind] = audio;
  }
  return sounds[kind];
}

let enabled = true;

export function setSoundEnabled(next: boolean) {
  enabled = next;
}

export function playTone(kind: "move" | "capture" | "check" | "done" | "fail") {
  if (!enabled) return;
  const audio = get(kind);
  if (!audio) return;
  audio.currentTime = 0;
  void audio.play();
}
