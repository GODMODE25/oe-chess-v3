let enabled = true;

export function setSoundEnabled(next: boolean) {
  enabled = next;
}

export function playTone(kind: "move" | "capture" | "check" | "done" | "fail") {
  if (!enabled || typeof window === "undefined") return;
  const audio = new Audio(`/sound/${kind}.mp3`);
  void audio.play();
}
