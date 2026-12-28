"use client";

import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "./api";
import { mapReading, type ApiStationReading } from "./apiMappers";
import type { StationReading } from "./types";

interface Snapshot {
  stationId: string;
  latest: StationReading | null;
  recent: StationReading[];
  /** Sum of hourly rain since the station-day start; null if nothing was reported. */
  rainToday: number | null;
  failed: boolean;
}

/** Map station card data, refreshed every 60 s. */
export function useStationSnapshot(stationId: string, dayStartMs: number) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function hourly(fromMs: number) {
      const params = new URLSearchParams({ resolution: "hour", from: new Date(fromMs).toISOString(), to: new Date().toISOString() });
      const res = await apiFetch<{ readings: ApiStationReading[] }>(`/telemetry/${stationId}?${params}`);
      return res.readings.map(mapReading);
    }

    async function load() {
      try {
        const [latest, recent, today] = await Promise.all([
          apiFetch<ApiStationReading>(`/telemetry/${stationId}/latest`)
            .then(mapReading)
            .catch((e) => {
              if (e instanceof ApiError && e.status === 404) return null; // never reported
              throw e;
            }),
          hourly(Date.now() - 12 * 3_600_000),
          hourly(dayStartMs),
        ]);
        const rain = today.map((r) => r.minAvgRain_mm).filter((v): v is number => v !== null);
        const rainToday = rain.length ? rain.reduce((a, b) => a + b, 0) : null;
        if (!cancelled) setSnapshot({ stationId, latest, recent, rainToday, failed: false });
      } catch {
        // Keep this station's last good values and say the refresh failed.
        if (!cancelled)
          setSnapshot((old) =>
            old?.stationId === stationId
              ? { ...old, failed: true }
              : { stationId, latest: null, recent: [], rainToday: null, failed: true },
          );
      }
    }

    void load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [stationId, dayStartMs]);

  const current = snapshot?.stationId === stationId ? snapshot : null;
  return {
    loading: !current,
    latest: current?.latest ?? null,
    recent: current?.recent ?? [],
    rainToday: current?.rainToday ?? null,
    failed: current?.failed ?? false,
  };
}
