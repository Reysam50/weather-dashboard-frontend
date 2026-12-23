/**
 * Station status: one place for the states, wording, colours and the rules that
 * keep the live list current. Pure functions, no React.
 */
import type { Station } from "./types";

export type StationState = "online" | "offline" | "no_data";

type StatusFields = Pick<Station, "status" | "lastSeenAt">;

export function stationState(station: StatusFields): StationState {
  if (station.status === "online") return "online";
  return station.lastSeenAt ? "offline" : "no_data";
}

/**
 * "4 min", "3 h 20 min", "2 d 4 h". Never seconds.
 *   12 min 59 s -> "12 min"      200 min -> "3 h 20 min"      3120 min -> "2 d 4 h"
 *   120 min     -> "2 h"         under a minute -> "< 1 min"
 */
export function formatOfflineDuration(sinceIso: string | null, nowMs: number): string {
  const since = sinceIso ? Date.parse(sinceIso) : NaN;
  if (Number.isNaN(since)) return "—";
  const minutes = Math.floor((nowMs - since) / 60_000);
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} d ${hours % 24} h` : `${days} d`;
}

export function stationStatusText(station: StatusFields, nowMs: number, withDuration = false): string {
  const state = stationState(station);
  if (state === "online") return "Online";
  if (state === "no_data") return "No data yet";
  return withDuration ? `Offline · ${formatOfflineDuration(station.lastSeenAt, nowMs)}` : "Offline";
}

/** Hex values (not Tailwind classes) so the map markers can use them too. */
export const STATE_STYLES: Record<StationState, { color: string; background: string; border: string }> = {
  online: { color: "#34d399", background: "rgba(52,211,153,0.12)", border: "rgba(52,211,153,0.35)" },
  offline: { color: "#f87171", background: "rgba(248,113,113,0.12)", border: "rgba(248,113,113,0.35)" },
  no_data: { color: "#94a3b8", background: "rgba(148,163,184,0.12)", border: "rgba(148,163,184,0.35)" },
};

/* ------------------------------------------------------------- live updates */

function newerIso(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

function heardWithin(lastSeenAt: string | null, nowMs: number, thresholdMs: number): boolean {
  return lastSeenAt !== null && nowMs - Date.parse(lastSeenAt) <= thresholdMs;
}

function sameStation(a: Station, b: Station): boolean {
  return (Object.keys(b) as (keyof Station)[]).every((key) => a[key] === b[key]);
}

/** Server list + what this browser already knows. The server decides which
 * stations exist; the newer "last seen" wins; a server "online" is trusted.
 * Unchanged stations (and an unchanged list) keep their identity, so the
 * 30-second poll doesn't re-run effects in screens that depend on them. */
export function mergeStations(local: Station[], server: Station[], nowMs: number, thresholdMs: number): Station[] {
  const known = new Map(local.map((s) => [s.id, s]));
  const next = server.map((s): Station => {
    const lastSeenAt = newerIso(known.get(s.id)?.lastSeenAt ?? null, s.lastSeenAt);
    const online = s.status === "online" || heardWithin(lastSeenAt, nowMs, thresholdMs);
    const merged: Station = { ...s, lastSeenAt, status: online ? "online" : "offline" };
    const previous = known.get(s.id);
    return previous && sameStation(previous, merged) ? previous : merged;
  });
  const unchanged = next.length === local.length && next.every((s, i) => s === local[i]);
  return unchanged ? local : next;
}

/** Marks silent stations offline. Returns the SAME array if nothing changed. */
export function markSilentStations(stations: Station[], nowMs: number, thresholdMs: number): Station[] {
  let changed = false;
  const next = stations.map((s): Station => {
    if (s.status !== "online" || heardWithin(s.lastSeenAt, nowMs, thresholdMs)) return s;
    changed = true;
    return { ...s, status: "offline" };
  });
  return changed ? next : stations;
}
