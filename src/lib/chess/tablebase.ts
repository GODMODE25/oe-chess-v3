import type { EndgamePos } from "./types";

export type TablebaseCategory = "win" | "loss" | "cursed-win" | "blessed-loss" | "draw" | "unknown";
export type TablebaseMove = {
  uci: string;
  san: string;
  category: TablebaseCategory;
  dtz: number | null;
  zeroing: boolean;
  conversion: boolean;
  checkmate: boolean;
};
export type TablebaseProbe = {
  checkmate: boolean;
  stalemate: boolean;
  insufficient_material: boolean;
  category: TablebaseCategory;
  dtz: number | null;
  precise_dtz: number | null;
  dtm: number | null;
  moves: TablebaseMove[];
  fen: string;
  url: string;
};

const API = "https://tablebase.lichess.ovh/standard";
const cache = new Map<string, Promise<TablebaseProbe | null>>();

function category(value: unknown): TablebaseCategory {
  return value === "win" || value === "loss" || value === "cursed-win" || value === "blessed-loss" || value === "draw" ? value : "unknown";
}

export function tablebaseUrl(fen: string) {
  return `${API}?fen=${encodeURIComponent(fen)}`;
}

export function tablebaseSupportsFen(fen: string) {
  const board = fen.split(" ", 1)[0] ?? "";
  let pieces = 0;
  for (const char of board) if (/^[a-zA-Z]$/.test(char)) pieces += 1;
  return pieces <= 7;
}

export async function probeTablebase(fen: string, signal?: AbortSignal): Promise<TablebaseProbe | null> {
  if (!tablebaseSupportsFen(fen)) return null;
  const existing = cache.get(fen);
  if (existing) return existing;
  const request = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const response = await fetch(tablebaseUrl(fen), { signal: controller.signal, cache: "force-cache" });
      if (!response.ok) return null;
      const data = await response.json() as Record<string, unknown>;
      const moves = Array.isArray(data.moves) ? data.moves.map((move) => {
        const row = move as Record<string, unknown>;
        return {
          uci: typeof row.uci === "string" ? row.uci : "",
          san: typeof row.san === "string" ? row.san : "",
          category: category(row.category),
          dtz: typeof row.dtz === "number" ? row.dtz : null,
          zeroing: row.zeroing === true,
          conversion: row.conversion === true,
          checkmate: row.checkmate === true,
        } satisfies TablebaseMove;
      }).filter((move) => move.uci) : [];
      return {
        checkmate: data.checkmate === true,
        stalemate: data.stalemate === true,
        insufficient_material: data.insufficient_material === true,
        category: category(data.category),
        dtz: typeof data.dtz === "number" ? data.dtz : null,
        precise_dtz: typeof data.precise_dtz === "number" ? data.precise_dtz : null,
        dtm: typeof data.dtm === "number" ? data.dtm : null,
        moves,
        fen,
        url: tablebaseUrl(fen),
      } satisfies TablebaseProbe;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
    }
  })();
  cache.set(fen, request);
  return request;
}

export function tablebaseMetadata(probe: TablebaseProbe): NonNullable<EndgamePos["tablebase"]> {
  const wdl: NonNullable<EndgamePos["tablebase"]>["wdl"] = probe.category === "win" || probe.category === "cursed-win" ? 2 : probe.category === "loss" || probe.category === "blessed-loss" ? -2 : 0;
  return { supported: true, wdl, dtz: probe.precise_dtz ?? probe.dtz ?? undefined, precise: probe.precise_dtz != null, queriedFen: probe.fen, url: probe.url };
}

export function clearTablebaseCache() { cache.clear(); }
