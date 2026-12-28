import { formatCatDateTime, stationDayRange, stationDayStartForDate, todayCatISODate } from "./stationDay";
import type { ReportFormat, ReportFrequency, ReportSchedule } from "./types";

export const FORMAT_STYLES: Record<ReportFormat, string> = {
  csv: "bg-primary-container/15 text-primary-container",
  xlsx: "bg-secondary/15 text-secondary",
  xls: "bg-secondary/15 text-secondary",
  pdf: "bg-tertiary/15 text-tertiary",
};

export const FORMAT_ICONS: Record<ReportFormat, string> = {
  csv: "csv",
  xlsx: "table_view",
  xls: "table_view",
  pdf: "picture_as_pdf",
};

export const FORMAT_LABELS: Record<ReportFormat, string> = {
  csv: "CSV (.csv)",
  xlsx: "Excel (.xlsx)",
  xls: "Excel 97–2003 (.xls)",
  pdf: "PDF (.pdf)",
};

/** Matches the boundaries in accounts/report_runner.py. */
export const FREQUENCY_LABELS: Record<ReportFrequency, string> = {
  daily: "Daily",
  weekly: "Weekly (Mondays)",
  monthly: "Monthly (the 1st)",
};

export const COVERAGE_LABELS: Record<ReportFrequency, string> = {
  daily: "Every day · covers the previous station day",
  weekly: "Every Monday · covers the previous 7 station days",
  monthly: "On the 1st · covers the previous calendar month",
};

/** 512 -> "512 B", 1536 -> "1.5 KB", 2621440 -> "2.5 MB", null -> "—". */
export function formatBytes(bytes: number | null): string {
  if (bytes === null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** What the server would refuse, and what is merely worth knowing. */
export function scheduleConflict(
  schedules: ReportSchedule[],
  stationId: string | null,
  frequency: ReportFrequency,
  format: ReportFormat
): { duplicate: boolean; hint: string | null } {
  const sameCadence = schedules.filter((s) => s.frequency === frequency);
  const sameStation = sameCadence.filter((s) => s.stationId === stationId);
  if (sameStation.some((s) => s.format === format)) {
    return { duplicate: true, hint: "This schedule already exists. Choose another format or frequency." };
  }
  if (sameStation.length > 0) {
    const formats = sameStation.map((s) => s.format.toUpperCase()).join(", ");
    return { duplicate: false, hint: `This report is already scheduled as ${formats}.` };
  }
  if (stationId !== null && sameCadence.some((s) => s.stationId === null)) {
    return { duplicate: false, hint: "An “All stations” schedule already covers this station." };
  }
  return { duplicate: false, hint: null };
}

/* ------------------------------------------------------------ export window */

export type ExportPreset = "today" | "yesterday" | "7d" | "month" | "custom";

export interface ExportWindow {
  /** ISO instants to send to the server. `to` is inclusive. */
  from: string;
  to: string;
  /** "Exports 4 Nov 08:00 → 5 Nov 07:59 CAT (up to now)" */
  text: string;
}

const DAY_MS = 24 * 3_600_000;

/**
 * Whole station days, capped at now. Returns null if the dates are missing or
 * the first station day has not started yet.
 *
 * With days starting 08:00 and now = 2026-11-04T09:00:00Z (11:00 CAT):
 *   today     -> 2026-11-04T06:00:00.000Z … 2026-11-04T09:00:00.000Z
 *   yesterday -> 2026-11-03T06:00:00.000Z … 2026-11-04T05:59:59.999Z
 *   7d        -> 2026-10-29T06:00:00.000Z … now
 *   month     -> 2026-11-01T06:00:00.000Z … now
 */
export function exportWindow(
  preset: ExportPreset,
  custom: { from: string; to: string },
  now: number,
  dayStart: string
): ExportWindow | null {
  const today = stationDayRange(now, dayStart);
  let first = today.start;
  let end = today.end; // exclusive

  if (preset === "yesterday") {
    first = stationDayRange(now, dayStart, -1).start;
    end = today.start;
  } else if (preset === "7d") {
    first = stationDayRange(now, dayStart, -6).start;
  } else if (preset === "month") {
    // The 1st of the month that today's station day is named after.
    first = stationDayStartForDate(`${todayCatISODate(today.start).slice(0, 7)}-01`, dayStart);
  } else if (preset === "custom") {
    if (!custom.from || !custom.to) return null;
    first = stationDayStartForDate(custom.from, dayStart);
    end = new Date(stationDayStartForDate(custom.to, dayStart).getTime() + DAY_MS);
  }

  if (!(first.getTime() < now && first.getTime() < end.getTime())) return null;

  const upToNow = now < end.getTime();
  const last = new Date(end.getTime() - 60_000);
  const short = (at: Date) => formatCatDateTime(at).replace(",", "");
  return {
    from: first.toISOString(),
    to: new Date(upToNow ? now : end.getTime() - 1).toISOString(),
    text: `Exports ${short(first)} → ${short(last)} CAT${upToNow ? " (up to now)" : ""}`,
  };
}
