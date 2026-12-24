import { formatCatTime } from "./stationDay";
import { stationState, type StationState } from "./stationStatus";
import type { Station } from "./types";

export type NotificationSeverity = "critical" | "warning" | "info";

export interface AppNotification {
  id: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  timestamp: string; // ISO
  read: boolean;
  stationId?: string;
}

export const SEVERITY_STYLES: Record<NotificationSeverity, { icon: string; color: string; bg: string }> = {
  critical: { icon: "error", color: "text-error", bg: "bg-error/10 border-error/25" },
  warning: { icon: "warning", color: "text-secondary", bg: "bg-secondary/10 border-secondary/25" },
  info: { icon: "info", color: "text-primary-container", bg: "bg-primary-container/10 border-primary-container/25" },
};

export const MAX_NOTIFICATIONS = 100;

export interface StatusEvent {
  severity: NotificationSeverity;
  title: string;
  message: string;
  stationId: string;
}

/**
 * Compares each station with the state last seen for it (and updates `seen`).
 *   first time seen          -> remembered only
 *   online  -> offline       -> "Station offline" (critical)
 *   offline -> online        -> "Station back online" (info)
 *   no_data -> online        -> nothing (it was never offline)
 * Example: last data 2026-11-04T06:05:00Z reads "Last data at 08:05 CAT."
 */
export function detectStatusChanges(seen: Map<string, StationState>, stations: Station[]): StatusEvent[] {
  const events: StatusEvent[] = [];
  for (const station of stations) {
    const before = seen.get(station.id);
    const now = stationState(station);
    seen.set(station.id, now);
    if (before === "online" && now === "offline") {
      const last = station.lastSeenAt ? formatCatTime(station.lastSeenAt) : "—";
      events.push({
        severity: "critical",
        title: "Station offline",
        message: `${station.name} has stopped reporting. Last data at ${last} CAT.`,
        stationId: station.id,
      });
    } else if (before === "offline" && now === "online") {
      events.push({
        severity: "info",
        title: "Station back online",
        message: `${station.name} is reporting again.`,
        stationId: station.id,
      });
    }
  }
  return events;
}

const storageKey = (userId: string) => `notifications:v1:${userId}`;

export function loadNotifications(userId: string): AppNotification[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey(userId)) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return (parsed as AppNotification[]).filter((n) => typeof n?.id === "string" && n.severity in SEVERITY_STYLES);
  } catch {
    return [];
  }
}

export function saveNotifications(userId: string, list: AppNotification[]) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(list));
  } catch {
    // Storage full or blocked — the list still works until reload.
  }
}
