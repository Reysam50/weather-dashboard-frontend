"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiError } from "./api";
import { mapGeneratedReport, mapReportSchedule } from "./apiMappers";
import type { FetchStatus, GeneratedReport, ReportSchedule } from "./types";

type ScheduleInput = {
  stationId: string | null;
  frequency: ReportSchedule["frequency"];
  format: ReportSchedule["format"];
};

/** How often the lists pick up new reports and next-run times. */
const REFRESH_MS = 60_000;

export interface ReportsNotice {
  kind: "error" | "success";
  text: string;
}

async function fetchLists() {
  const [s, g] = await Promise.all([
    apiFetch<Parameters<typeof mapReportSchedule>[0][]>("/reports/schedules"),
    apiFetch<Parameters<typeof mapGeneratedReport>[0][]>("/reports/generated"),
  ]);
  return { schedules: s.map(mapReportSchedule), generated: g.map(mapGeneratedReport) };
}

/**
 * Reports screen data — GET/POST/DELETE /reports/schedules and
 * GET /reports/generated. A failed create/delete leaves the list untouched and
 * shows the server's message.
 */
export function useReports() {
  const [schedules, setSchedules] = useState<ReportSchedule[]>([]);
  const [generated, setGenerated] = useState<GeneratedReport[]>([]);
  const [status, setStatus] = useState<FetchStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<ReportsNotice | null>(null);
  const [refetchToken, setRefetchToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setErrorMessage(null);

    const apply = (lists: Awaited<ReturnType<typeof fetchLists>>) => {
      setSchedules(lists.schedules);
      setGenerated(lists.generated);
      setStatus("ready");
    };

    fetchLists()
      .then((lists) => {
        if (!cancelled) apply(lists);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(err instanceof ApiError ? err.message : "Could not reach the reports API.");
        setStatus("error");
      });

    const timer = setInterval(() => {
      fetchLists()
        .then((lists) => {
          if (!cancelled) apply(lists);
        })
        .catch(() => {
          // Quiet refresh: keep what is on screen.
        });
    }, REFRESH_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [refetchToken]);

  const showError = useCallback((text: string) => setNotice({ kind: "error", text }), []);
  const dismissNotice = useCallback(() => setNotice(null), []);

  const createSchedule = useCallback(async (input: ScheduleInput) => {
    setNotice(null);
    try {
      const created = await apiFetch<Parameters<typeof mapReportSchedule>[0]>("/reports/schedules", {
        method: "POST",
        body: JSON.stringify({
          station_id: input.stationId,
          frequency: input.frequency,
          format: input.format,
        }),
      });
      setSchedules((prev) => [mapReportSchedule(created), ...prev]);
      setNotice({ kind: "success", text: "Schedule created." });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Couldn't create the schedule. Please try again.",
      });
    }
  }, []);

  const deleteSchedule = useCallback(async (id: string) => {
    setNotice(null);
    try {
      await apiFetch(`/reports/schedules/${id}`, { method: "DELETE" });
      setSchedules((prev) => prev.filter((s) => s.id !== id));
      setNotice({ kind: "success", text: "Schedule deleted." });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Couldn't delete the schedule. Please try again.",
      });
    }
  }, []);

  return {
    schedules,
    generated,
    status,
    errorMessage,
    notice,
    showError,
    dismissNotice,
    createSchedule,
    deleteSchedule,
    refetch: () => setRefetchToken((n) => n + 1),
  };
}
