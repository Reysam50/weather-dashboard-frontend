"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiFetch } from "./api";
import { mapReading, type ApiStationReading } from "./apiMappers";
import { stationDayStartForDate } from "./stationDay";
import type { FetchStatus, StationReading } from "./types";
import { useStationDay } from "./useStationDay";
import { dashboardSocket, type SocketConnectionState } from "./websocket";

export const WEEK_DAYS = 7;
const DAY = 86_400_000;
const MINUTE = 60_000;
const REFRESH_MS = 2 * MINUTE;

async function fetchRows(stationId: string, resolution: "minute" | "hour" | "day", from: number, to: number) {
  if (to < from) return [];
  const params = new URLSearchParams({ resolution, from: new Date(from).toISOString(), to: new Date(to).toISOString() });
  if (resolution !== "minute") {
    params.set("align", "station");
    params.set("extremes", "1");
  }
  const res = await apiFetch<{ readings: ApiStationReading[] }>(`/telemetry/${stationId}?${params}`);
  return res.readings.map(mapReading);
}

async function fetchLatest(stationId: string): Promise<StationReading | null> {
  try {
    return mapReading(await apiFetch<ApiStationReading>(`/telemetry/${stationId}/latest`));
  } catch (err) {
    if (err instanceof ApiError && err.status === 404 && err.code === "NO_DATA") return null;
    throw err;
  }
}

/** Data is only returned while it belongs to `key`, so another station's numbers
 * never show. A new `version` reloads silently and keeps the screen on failure. */
function useKeyed<T>(key: string, version: string, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: "", data: null, error: null });
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    loadRef.current().then(
      (data) => !cancelled && setState({ key, data, error: null }),
      (err) => {
        if (cancelled) return;
        const error = err instanceof ApiError ? err.message : "Could not reach the server. Check your network and try again.";
        setState((s) => (s.key === key && s.data !== null ? s : { key, data: null, error }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, version]);

  const current = key !== "" && state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : null };
}

function merge(a: StationReading[], b: StationReading[]) {
  const byTime = new Map(a.concat(b).map((r) => [Date.parse(r.timestamp), r]));
  return Array.from(byTime.entries()).sort((x, y) => x[0] - y[0]).map(([, r]) => r);
}

export function useLiveTelemetry(stationId: string, { dayOffset, monthStartMs }: { dayOffset: number; monthStartMs: number }) {
  const today = useStationDay(0);
  const todayStart = today.start.getTime();
  const dayStartMs = todayStart + dayOffset * DAY;
  const [reload, setReload] = useState(0);
  const [tick, setTick] = useState(0);
  const [socketState, setSocketState] = useState<SocketConnectionState>("closed");
  const [live, setLive] = useState<{ id: string; rows: StationReading[] }>({ id: "", rows: [] });

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!stationId) return;
    const offResync = dashboardSocket.onResync(() => setReload((n) => n + 1));
    const offState = dashboardSocket.onConnectionStateChange(setSocketState);
    const offMessages = dashboardSocket.subscribe(stationId, (msg) => {
      if (msg.station_id !== stationId || !("reading" in msg)) return;
      const reading = mapReading(msg.reading as unknown as ApiStationReading);
      setLive((prev) => {
        const rows = prev.id === stationId ? prev.rows : [];
        // Keep a little over one day of pushed readings.
        const recent = rows.filter((r) => Date.parse(r.timestamp) > Date.now() - DAY - 2 * 60 * MINUTE);
        return { id: stationId, rows: merge(recent, [reading]) };
      });
    });
    dashboardSocket.connect();
    return () => {
      offResync();
      offState();
      offMessages();
    };
  }, [stationId]);

  const base = useKeyed(stationId, `${todayStart}|${reload}`, async () => {
    const now = Date.now();
    const [latest, minute] = await Promise.all([
      fetchLatest(stationId),
      fetchRows(stationId, "minute", Math.min(todayStart, now - 120 * MINUTE), now),
    ]);
    return { latest, minute, dayStartMs: todayStart };
  });

  const week = useKeyed(stationId, `${todayStart}|${reload}|${tick}`, () =>
    fetchRows(stationId, "day", todayStart - (WEEK_DAYS - 1) * DAY, Date.now()),
  );

  // Past periods don't change, so only periods that include now follow `tick`.
  const dayVersion = dayOffset === 0 ? `${reload}|${tick}` : `${reload}`;
  const day = useKeyed(stationId && `${stationId}|${dayStartMs}`, dayVersion, async () => {
    const end = Math.min(dayStartMs + DAY - MINUTE, Date.now());
    const [hourly, minute] = await Promise.all([
      fetchRows(stationId, "hour", dayStartMs, end),
      dayOffset === 0 ? Promise.resolve(null) : fetchRows(stationId, "minute", dayStartMs, end),
    ]);
    return { hourly, minute };
  });

  const cat = new Date(monthStartMs + 120 * MINUTE);
  const next = new Date(Date.UTC(cat.getUTCFullYear(), cat.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  const monthEndMs = stationDayStartForDate(next, today.dayStart).getTime();
  const monthVersion = monthEndMs > todayStart ? `${reload}|${tick}` : `${reload}`;
  const month = useKeyed(stationId && `${stationId}|${monthStartMs}`, monthVersion, () =>
    fetchRows(stationId, "day", monthStartMs, Math.min(monthEndMs - MINUTE, Date.now())),
  );

  const merged = useMemo(() => {
    if (!base.data) return null;
    const pushed = live.id === stationId ? live.rows : [];
    const since = Math.min(base.data.dayStartMs, Date.now() - 120 * MINUTE);
    const minute = merge(base.data.minute, pushed.filter((r) => Date.parse(r.timestamp) >= since));
    const newest = merge(base.data.latest ? [base.data.latest] : [], pushed);
    return { minute, latest: newest[newest.length - 1] ?? null, dayStartMs: base.data.dayStartMs };
  }, [base.data, live, stationId]);

  const data = merged && {
    stationId,
    latest: merged.latest,
    today: { dayStartMs: merged.dayStartMs, minute: merged.minute },
    week: week.data ?? [],
    view: {
      day: {
        startMs: dayStartMs,
        minute: dayOffset === 0 ? merged.minute : (day.data?.minute ?? []),
        hourly: day.data?.hourly ?? [],
      },
      month: { startMs: monthStartMs, endMs: monthEndMs, daily: month.data ?? [] },
    },
  };

  const status: FetchStatus = data ? (data.latest ? "ready" : "offline") : base.error ? "error" : "loading";

  return {
    data,
    status,
    errorMessage: base.error ?? week.error ?? day.error ?? month.error,
    socketState,
    refetch: () => setReload((n) => n + 1),
    viewLoading: (!day.data && !day.error) || (!month.data && !month.error),
  };
}

export type LiveData = NonNullable<ReturnType<typeof useLiveTelemetry>["data"]>;
