import Papa from "papaparse";
import { formatCatDateTime } from "./stationDay";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Lower-case form of every column the server accepts (accounts/telemetry_fields.py). */
const MEASUREMENT_COLUMNS = new Set(
  [
    "airTemp", "bmpTemp", "shtTemp", "pressure", "humidity", "maxTemp24h", "minTemp24h",
    "minTips1", "minRain1_mm", "minTips2", "minRain2_mm", "minAvgRain_mm",
    "yestRain1_mm", "yestRain2_mm", "yestAvgRain_mm",
    "rollTips1", "rollRain1_mm", "rollTips2", "rollRain2_mm", "rollAvgRain_mm",
    "windSpeedKmh", "windDirectionDeg",
    "air_temp", "bmp_temp", "sht_temp", "max_temp_24h", "min_temp_24h",
    "min_tips1", "min_rain1_mm", "min_tips2", "min_rain2_mm", "min_avg_rain_mm",
    "yest_rain1_mm", "yest_rain2_mm", "yest_avg_rain_mm",
    "roll_tips1", "roll_rain1_mm", "roll_tips2", "roll_rain2_mm", "roll_avg_rain_mm",
    "wind_speed_kmh", "wind_direction_deg",
  ].map((c) => c.toLowerCase())
);

export interface ParsedUpload {
  headers: string[];
  rowCount: number;
  /** "4 Nov, 08:00 → 5 Nov, 07:59 CAT", or null if no timestamp could be read. */
  period: string | null;
  /** Anything listed here blocks the upload. */
  problems: string[];
}

/**
 * The same formats the server reads: ISO 8601 (no zone means UTC) or a UNIX
 * epoch in seconds or milliseconds. Returns epoch ms, or null if unreadable.
 *
 *   "1787139000"                -> 1787139000000
 *   "1787139000000"             -> 1787139000000
 *   "2026-08-19 11:30:00"       -> 2026-08-19T11:30:00Z
 *   "2026-08-19T13:30:00+02:00" -> 2026-08-19T11:30:00Z
 *   "19/08/2026 11:30"          -> null
 */
export function parseUploadTimestamp(raw: string): number | null {
  const value = raw.trim();
  if (/^\d{9,13}(\.\d+)?$/.test(value)) {
    const n = Number(value);
    return n > 1e11 ? n : n * 1000;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(value);
  if (!m) return null;
  const [, y, mo, d, time = "00:00", zone = "Z"] = m;
  // Reject dates such as 30 February, which some browsers roll over.
  if (new Date(Date.UTC(+y, +mo - 1, +d)).getUTCDate() !== +d) return null;
  const offset = zone.toUpperCase() === "Z" ? "Z" : `${zone.slice(0, 3)}:${zone.slice(-2)}`;
  const ms = Date.parse(`${y}-${mo}-${d}T${time}${offset}`);
  return Number.isNaN(ms) ? null : ms;
}

/** Checks a file before upload. papaparse handles quoted fields correctly. */
export function parseUploadFile(csvText: string): ParsedUpload {
  const result = Papa.parse<Record<string, string>>(csvText.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });

  const headers = result.meta.fields ?? [];
  const timeColumn = headers.find((h) => h.toLowerCase() === "timestamp");
  const rows = result.data;
  const problems: string[] = [];

  if (!timeColumn) problems.push("There is no “timestamp” column.");
  if (!headers.some((h) => MEASUREMENT_COLUMNS.has(h.toLowerCase()))) {
    problems.push("There are no measurement columns (for example airTemp or air_temp).");
  }
  if (rows.length === 0) problems.push("There are no data rows.");

  let first = Infinity;
  let last = -Infinity;
  let unreadable = 0;
  let firstBadRow = 0;
  if (timeColumn) {
    rows.forEach((row, i) => {
      const t = parseUploadTimestamp(row[timeColumn] ?? "");
      if (t === null) {
        unreadable += 1;
        firstBadRow ||= i + 1;
        return;
      }
      first = Math.min(first, t);
      last = Math.max(last, t);
    });
  }
  if (unreadable > 0) {
    problems.push(`${unreadable} row(s) have an unreadable timestamp (first: data row ${firstBadRow}).`);
  }

  return {
    headers,
    rowCount: rows.length,
    period: first <= last ? `${formatCatDateTime(first)} → ${formatCatDateTime(last)} CAT` : null,
    problems,
  };
}

export interface UploadSummary {
  received: number;
  inserted: number;
  duplicate: number;
  notStored: number;
  message: string;
}

/**
 * notStored = received − inserted − duplicate.
 *   (10, 7, 3) -> 0, "All 10 rows were checked: 7 new, 3 already stored."
 *   (10, 7, 1) -> 2, "2 of 10 rows could not be stored. 7 new, 1 already stored."
 */
export function summarizeUpload(received: number, inserted: number, duplicate: number): UploadSummary {
  const notStored = Math.max(0, received - inserted - duplicate);
  const counts = `${inserted} new, ${duplicate} already stored`;
  const message =
    notStored === 0
      ? `All ${received} rows were checked: ${counts}.`
      : `${notStored} of ${received} rows could not be stored. ${counts}.`;
  return { received, inserted, duplicate, notStored, message };
}
