/**
 * Time in CAT and the "station day". Pure functions, no React.
 *
 * Malawi is CAT = UTC+2 with no daylight saving. A station day starts at a
 * configurable CAT time (default 08:00), runs 24 hours, and is named by the
 * date it starts on.
 *
 *   shiftMs = (startMinutes - 120) * 60000      (how far the start is from 00:00 UTC)
 *   start   = floor((t - shiftMs) / 24 h) * 24 h + shiftMs
 *
 * Worked examples (start of the station day containing the instant):
 *   08:00  2026-11-04T09:00:00Z -> 2026-11-04T06:00:00Z
 *   08:00  2026-11-04T04:00:00Z -> 2026-11-03T06:00:00Z
 *   08:00  2026-11-04T06:00:00Z -> 2026-11-04T06:00:00Z  (new day)
 *   08:00  2026-11-04T05:59:59Z -> 2026-11-03T06:00:00Z  (previous day)
 *   00:00  2026-11-04T21:59:59Z -> 2026-11-03T22:00:00Z
 *   00:00  2026-11-04T22:00:00Z -> 2026-11-04T22:00:00Z
 *   06:30  2026-11-04T04:29:59Z -> 2026-11-03T04:30:00Z
 *   06:30  2026-11-04T04:30:00Z -> 2026-11-04T04:30:00Z
 */

export const STATION_TZ = "Africa/Blantyre";
export const STATION_TZ_LABEL = "CAT";
export const DEFAULT_STATION_DAY_START = "08:00";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const CAT_OFFSET_MINUTES = 120;
const DAY_START_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export type TimeInput = Date | number | string;

export interface StationDayRange {
  start: Date;
  /** Exclusive: the instant the next station day starts. */
  end: Date;
}

export function isValidDayStart(value: unknown): value is string {
  return typeof value === "string" && DAY_START_PATTERN.test(value);
}

/** "HH:MM" -> parts. Anything invalid means 08:00. */
export function parseDayStart(hhmm: string | null | undefined): { hour: number; minute: number; totalMinutes: number } {
  const value = isValidDayStart(hhmm) ? hhmm : DEFAULT_STATION_DAY_START;
  const hour = Number(value.slice(0, 2));
  const minute = Number(value.slice(3, 5));
  return { hour, minute, totalMinutes: hour * 60 + minute };
}

export function stationDayStart(at: TimeInput, dayStart: string = DEFAULT_STATION_DAY_START): Date {
  const shiftMs = (parseDayStart(dayStart).totalMinutes - CAT_OFFSET_MINUTES) * MINUTE_MS;
  const t = new Date(at).getTime();
  return new Date(Math.floor((t - shiftMs) / DAY_MS) * DAY_MS + shiftMs);
}

export function stationDayEnd(start: Date): Date {
  return new Date(start.getTime() + DAY_MS);
}

/** The last minute shown for a day: 07:59 when days start at 08:00. */
export function stationDayLastMinute(start: Date): Date {
  return new Date(start.getTime() + DAY_MS - MINUTE_MS);
}

/** offset 0 = the current station day, -1 = the one before it, and so on. */
export function stationDayRange(now: TimeInput, dayStart: string, offset = 0): StationDayRange {
  const start = new Date(stationDayStart(now, dayStart).getTime() + offset * DAY_MS);
  return { start, end: stationDayEnd(start) };
}

/** The last `count` station days, oldest first; the final one is today. */
export function lastStationDays(count: number, now: TimeInput, dayStart: string): StationDayRange[] {
  const days = Math.max(0, Math.floor(count));
  return Array.from({ length: days }, (_, i) => stationDayRange(now, dayStart, i - (days - 1)));
}

/* ------------------------------------------------------------- formatting */

const catFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: STATION_TZ,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

// Fixed names: locale data differs between browsers ("Sep" / "Sept").
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** CAT calendar parts, or null for an unreadable date. */
function catParts(at: TimeInput) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;
  const parts: Record<string, string> = {};
  for (const p of catFormat.formatToParts(date)) parts[p.type] = p.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    time: `${parts.hour}:${parts.minute}`,
    second: parts.second,
  };
}

/** "10:59", or "10:59:30" with seconds. */
export function formatCatTime(at: TimeInput, withSeconds = false): string {
  const p = catParts(at);
  if (!p) return "—";
  return withSeconds ? `${p.time}:${p.second}` : p.time;
}

/** "4 Nov, 10:59" */
export function formatCatDateTime(at: TimeInput): string {
  const p = catParts(at);
  return p ? `${p.day} ${MONTHS[p.month - 1]}, ${p.time}` : "—";
}

/** "4 Nov 2026" */
export function formatCatDate(at: TimeInput): string {
  const p = catParts(at);
  return p ? `${p.day} ${MONTHS[p.month - 1]} ${p.year}` : "—";
}

/** "4 Nov 08:00 → 5 Nov 07:59 CAT" */
export function formatStationDayLabel(start: Date): string {
  const short = (at: Date) => formatCatDateTime(at).replace(",", "");
  return `${short(start)} → ${short(stationDayLastMinute(start))} ${STATION_TZ_LABEL}`;
}

/** A station day is named by the date it starts on. Change it here only. */
export function stationDayName(start: Date): string {
  return formatCatDate(start);
}

/** Today's calendar date in CAT as "YYYY-MM-DD", for `max` on date inputs. */
export function todayCatISODate(now: TimeInput = Date.now()): string {
  const p = catParts(now);
  if (!p) return "";
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Start of the station day named by a CAT date. ("2026-11-04", "08:00") -> 2026-11-04T06:00Z */
export function stationDayStartForDate(dateIso: string, dayStart: string = DEFAULT_STATION_DAY_START): Date {
  const minutes = parseDayStart(dayStart).totalMinutes - CAT_OFFSET_MINUTES;
  return new Date(Date.parse(`${dateIso}T00:00:00Z`) + minutes * MINUTE_MS);
}
