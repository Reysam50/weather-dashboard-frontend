"use client";

import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "./api";
import { mapReading, type ApiStationReading } from "./apiMappers";
import type { Period, ReadingsByStation } from "./compareMetrics";

export interface CompareQuery extends Period { ids: string[] }
export interface CompareLoad { key: string; query: CompareQuery; series: ReadingsByStation }

const REFRESH_MS = 60_000;

async function fetchCompare({ ids, startMs, endMs, detail }: CompareQuery): Promise<ReadingsByStation> {
  const params = new URLSearchParams({
    ids: ids.join(","),
    resolution: detail,
    from: new Date(startMs).toISOString(),
    to: new Date(Math.min(Date.now(), endMs - 60_000)).toISOString(),
    extremes: "1",
  });
  if (detail === "day") params.set("align", "station");
  const res = await apiFetch<{ series: Record<string, ApiStationReading[]> }>(`/stations/compare?${params}`);
  return Object.fromEntries(ids.map((id) => [id, (res.series?.[id] ?? []).map(mapReading)]));
}

/** `load` is the last completed load, so the page never shows a half-loaded state. */
export function useCompareData(query: CompareQuery | null) {
  const [load, setLoad] = useState<CompareLoad | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const key = query ? `${query.ids.join(",")}|${query.startMs}|${query.endMs}|${query.detail}` : "";

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    let latest = 0;
    function run() {
      const request = ++latest;
      fetchCompare(query!)
        .then((series) => {
          if (cancelled || request !== latest) return;
          setLoad({ key, query: query!, series });
          setFailure(null);
        })
        .catch((err) => {
          if (cancelled || request !== latest) return;
          setFailure({ key, message: err instanceof ApiError ? err.message : "Could not reach the station API." });
        });
    }
    setFailure(null);
    run();
    const timer = setInterval(() => {
      // One extra run just after the period ends picks up its last readings.
      if (Date.now() < query.endMs + REFRESH_MS) run();
    }, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // `key` covers every field of `query`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, retry]);

  return {
    load,
    key,
    error: failure && failure.key === key ? failure.message : null,
    refetch: () => setRetry((n) => n + 1),
  };
}
