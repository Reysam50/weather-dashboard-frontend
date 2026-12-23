"use client";

import { useMemo } from "react";
import { useAdminSettings } from "./AdminSettingsContext";
import { formatStationDayLabel, stationDayLastMinute, stationDayName, stationDayRange } from "./stationDay";
import { useNow } from "./useNow";

/** The station day `offset` days from the current one (0 = today). Rolls over
 * by itself, and follows the Admin "station day start" setting. */
export function useStationDay(offset = 0) {
  const { settings } = useAdminSettings();
  const dayStart = settings.stationDayStart;
  const now = useNow(60_000);
  // A number, so the result keeps the same identity until the day changes.
  const startMs = stationDayRange(now, dayStart, offset).start.getTime();

  return useMemo(() => {
    const start = new Date(startMs);
    return {
      start,
      end: stationDayRange(start, dayStart).end,
      offset,
      dayStart,
      label: formatStationDayLabel(start),
      name: stationDayName(start),
      lastMinute: stationDayLastMinute(start),
    };
  }, [startMs, offset, dayStart]);
}
