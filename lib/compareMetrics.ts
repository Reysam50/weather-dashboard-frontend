/** Pure rules for the Compare screen. No React. */
import { COMPARE_LIMITS as L, COMPASS_16 } from "./definitions";
import { compass16, mean, seaLevelPressure, sum } from "./liveMetrics";
import { stationDayRange, stationDayStartForDate } from "./stationDay";
import type { Station, StationReading } from "./types";

const DAY = 86_400_000;
type Num = number | null | undefined;

export type PeriodKey = "today" | "yesterday" | "7d" | "30d" | "custom";
export type Detail = "minute" | "5min" | "hour" | "day";
export type Basis = "sea" | "station";
export type ReadingsByStation = Record<string, StationReading[]>;

export const PERIODS: [PeriodKey, string][] = [
  ["today", "Today"], ["yesterday", "Yesterday"], ["7d", "Last 7 days"], ["30d", "Last 30 days"], ["custom", "Custom"],
];
export const DETAIL_LABEL: Record<Detail, string> = {
  minute: "1-minute readings", "5min": "5-minute averages", hour: "Hourly averages", day: "Daily averages (station days)",
};
export const MAX_GAP_MS: Record<Detail, number> = { minute: 300_000, "5min": 900_000, hour: 7_200_000, day: 2 * DAY };

/** 1 and 2 days -> minute, 7 -> 5min, 31 -> hour, 32 -> day */
export function detailFor(days: number): Detail {
  if (days <= 2) return "minute";
  if (days <= 7) return "5min";
  return days <= 31 ? "hour" : "day";
}

/** `endMs` is the end of the last station day, even if that is still in the future. */
export interface Period { startMs: number; endMs: number; detail: Detail }

export function periodFor(
  key: PeriodKey, now: number, dayStart: string, custom: { from: string; to: string },
): { period: Period | null; error: string | null } {
  const make = (startMs: number, endMs: number) => ({
    period: { startMs, endMs, detail: detailFor(Math.round((endMs - startMs) / DAY)) },
    error: null,
  });
  const day = (offset: number) => stationDayRange(now, dayStart, offset);
  if (key === "today") return make(day(0).start.getTime(), day(0).end.getTime());
  if (key === "yesterday") return make(day(-1).start.getTime(), day(-1).end.getTime());
  if (key === "7d") return make(day(-6).start.getTime(), day(0).end.getTime());
  if (key === "30d") return make(day(-29).start.getTime(), day(0).end.getTime());

  const fail = (error: string) => ({ period: null, error });
  if (!custom.from || !custom.to) return fail("Choose both a From and a To date.");
  if (custom.to < custom.from) return fail("The To date must be the same as or after the From date.");
  const startMs = stationDayStartForDate(custom.from, dayStart).getTime();
  const endMs = stationDayStartForDate(custom.to, dayStart).getTime() + DAY;
  if (startMs > now) return fail(`That period hasn't started yet. A station day begins at ${dayStart} CAT.`);
  if ((endMs - startMs) / DAY > 365) return fail("Choose a period of 365 days or less.");
  return make(startMs, endMs);
}

export type Metric = "temp" | "humidity" | "pressure" | "wind";
export interface Sample { t: number; value: number | null; low: number | null; high: number | null }

/** Whole minutes, so stations that report a few seconds apart share a tooltip. */
export function plotTime(r: StationReading, detail: Detail): number {
  const t = Date.parse(r.timestamp);
  return detail === "minute" ? Math.floor(t / 60_000) * 60_000 : t;
}

/** Plotted value plus true lowest and highest. */
export function samples(
  rows: StationReading[], metric: Metric, detail: Detail, basis: Basis, elevationM: number | null,
): Sample[] {
  return rows.map((r) => {
    const [value, min, max] = {
      temp: [r.airTemp, r.airTempMin, r.airTempMax],
      humidity: [r.humidity, r.humidityMin, r.humidityMax],
      pressure: [r.pressure, r.pressureMin, r.pressureMax],
      wind: [r.windSpeedKmh, r.windSpeedMin, r.windSpeedMax],
    }[metric];
    const convert = (v: Num) =>
      metric === "pressure" && basis === "sea" ? seaLevelPressure(v, r.airTemp, elevationM) : v ?? null;
    // At minute detail the reading is its own lowest and highest. Means are never used as extremes.
    return {
      t: plotTime(r, detail),
      value: convert(value),
      low: convert(detail === "minute" ? value : min),
      high: convert(detail === "minute" ? value : max),
    };
  });
}

/** Running rain total since the start of the period. [0.2, null, 0.4] -> 0.2, null, 0.6 */
export function rainRunning(rows: StationReading[], detail: Detail): [number, number | null][] {
  let total = 0;
  return rows.map((r) => {
    if (r.minAvgRain_mm == null) return [plotTime(r, detail), null];
    total += r.minAvgRain_mm;
    return [plotTime(r, detail), Number(total.toFixed(2))];
  });
}

export interface Stats { high: number | null; low: number | null; avg: number | null }
const pick = (values: Num[], fn: (a: number, b: number) => number): number | null => {
  const found = values.filter((v): v is number => v != null);
  return found.length ? found.reduce((a, b) => fn(a, b)) : null;
};
const stats = (s: Sample[]): Stats => ({
  high: pick(s.map((x) => x.high), Math.max),
  low: pick(s.map((x) => x.low), Math.min),
  avg: mean(s.map((x) => x.value)),
});

/** Most frequent of the 16 compass points, ignoring calm (< 1 km/h). 44° and 46° -> "NE (45°)" */
export function prevailing(rows: StationReading[]): string | null {
  const counts = new Map<string, number>();
  for (const r of rows) {
    if (r.windDirectionDeg == null || (r.windSpeedKmh != null && r.windSpeedKmh < 1)) continue;
    const point = compass16(r.windDirectionDeg);
    counts.set(point, (counts.get(point) ?? 0) + 1);
  }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  return top ? `${top} (${COMPASS_16.indexOf(top) * 22.5}°)` : null;
}

export interface StationSummary {
  station: Station;
  color: string;
  rows: StationReading[];
  temp: Stats;
  humidity: Stats;
  pressure: Stats;
  wind: Stats;
  rainTotal: number | null;
  direction: string | null;
  lastTime: string | null;
}

export function summarise(
  station: Station, color: string, rows: StationReading[], detail: Detail, basis: Basis,
): StationSummary {
  const of = (metric: Metric) => stats(samples(rows, metric, detail, basis, station.elevationM));
  const temp = of("temp");
  return {
    station, color, rows,
    // Temperature High/Low come from the hardware; recorded extremes only when it sent none.
    temp: {
      avg: temp.avg,
      high: pick(rows.map((r) => r.maxTemp24h), Math.max) ?? temp.high,
      low: pick(rows.map((r) => r.minTemp24h), Math.min) ?? temp.low,
    },
    humidity: of("humidity"),
    pressure: of("pressure"),
    wind: of("wind"),
    rainTotal: sum(rows.map((r) => r.minAvgRain_mm)),
    direction: prevailing(rows),
    lastTime: rows.length ? rows[rows.length - 1].timestamp : null,
  };
}

/** Header badge: a difference for 2 stations, a spread for 3 or 4. (A 25, B 22.1) -> "A is 2.9 °C higher than B" */
export function differenceText(items: { name: string; value: number | null }[], unit: string): string | null {
  const known = items.filter((i): i is { name: string; value: number } => i.value != null);
  if (known.length < 2) return null;
  const values = known.map((i) => i.value);
  const spread = (Math.max(...values) - Math.min(...values)).toFixed(1);
  if (known.length > 2) return `Spread between stations ${spread} ${unit}`;
  const [a, b] = known;
  if (spread === "0.0") return `${a.name} and ${b.name} are level`;
  return `${a.name} is ${spread} ${unit} ${a.value > b.value ? "higher" : "lower"} than ${b.name}`;
}

/** Plain computed statements. `all` must use sea-level pressure where elevation is known. */
export function findings(all: StationSummary[]): string[] {
  const out = all.filter((s) => !s.rows.length).map((s) => `${s.station.name}: no readings in this period.`);
  const withData = all.filter((s) => s.rows.length);
  if (withData.length < 2) return [...out, "Two stations with readings are needed to compare."];

  /** Highest and lowest station for one value. */
  const ends = (list: StationSummary[], get: (s: StationSummary) => number | null) => {
    const known = list.filter((s) => get(s) != null).sort((a, b) => get(b)! - get(a)!);
    if (known.length < 2) return null;
    const top = known[0];
    const bottom = known[known.length - 1];
    return { top, bottom, gap: get(top)! - get(bottom)! };
  };
  const found: string[] = [];

  const t = ends(withData, (s) => s.temp.avg);
  if (t && t.gap >= L.tempC) {
    let text = `${t.top.station.name} was ${t.gap.toFixed(1)} °C warmer on average than ${t.bottom.station.name}.`;
    const a = t.top.station.elevationM;
    const b = t.bottom.station.elevationM;
    if (a != null && b != null && Math.abs(a - b) >= L.elevationM) {
      const higher = a > b ? t.top : t.bottom;
      const metres = Math.abs(a - b);
      text += ` From height alone, ${higher.station.name} (${metres.toFixed(0)} m higher) would be expected to be about ${((metres / 1000) * L.lapsePerKm).toFixed(1)} °C cooler.`;
    }
    found.push(text);
  }
  const p = ends(withData.filter((s) => s.station.elevationM != null), (s) => s.pressure.avg);
  if (p && p.gap >= L.seaPressureHpa) {
    found.push(`Sea-level pressure averaged ${p.gap.toFixed(1)} hPa higher at ${p.top.station.name} than at ${p.bottom.station.name}.`);
  }
  const r = ends(withData, (s) => s.rainTotal);
  if (r && r.top.rainTotal! >= L.rainWetMm && r.bottom.rainTotal! < L.rainDryMm) {
    found.push(`${r.top.station.name} recorded ${r.top.rainTotal!.toFixed(1)} mm of rain; ${r.bottom.station.name} recorded ${r.bottom.rainTotal!.toFixed(1)} mm.`);
  }
  const h = ends(withData, (s) => s.humidity.avg);
  if (h && h.gap >= L.humidityPts) {
    found.push(`Humidity averaged ${h.gap.toFixed(0)} points higher at ${h.top.station.name} than at ${h.bottom.station.name}.`);
  }
  const w = ends(withData, (s) => s.wind.avg);
  if (w && w.gap >= L.windKmh) {
    found.push(`Wind averaged ${w.gap.toFixed(1)} km/h stronger at ${w.top.station.name} than at ${w.bottom.station.name}.`);
  }
  if (!found.length) found.push("No large differences.");
  const missing = withData.filter((s) => s.station.elevationM == null).map((s) => s.station.name);
  if (missing.length) {
    found.push(`Add an elevation for ${missing.join(", ")} (Map → Edit station) to compare sea-level pressure.`);
  }
  return [...out, ...found];
}
