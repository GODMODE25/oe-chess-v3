let enabled = true;

export function setSoundEnabled(next: boolean) {
  enabled = next;
}

export function playTone(kind: "move" | "capture" | "check" | "done" | "fail") {
  if (!enabled || typeof window === "undefined") return;
  const audio = new Audio(`/sound/${kind}.mp3`);
  audio.preload = "auto";
  const p = audio.play();
  if (p instanceof Promise) {
    p.catch((err) => {
      console.warn(`[sound] failed to play ${kind}:`, err);
    });
  }
}
