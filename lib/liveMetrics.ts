import { COMPASS_16, WIND_BIN_STARTS } from "./definitions";
import type { StationReading } from "./types";

type Num = number | null | undefined;
const MIN = 60_000;
const present = (values: Num[]): number[] => values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
export const sum = (values: Num[]) => (present(values).length ? present(values).reduce((a, b) => a + b, 0) : null);
export const mean = (values: Num[]) => (present(values).length ? (sum(values) as number) / present(values).length : null);
const at = (r: StationReading) => Date.parse(r.timestamp);
/** Readings in (end - ms, end]. */
export const lastWindow = (rows: StationReading[], end: number, ms: number) => rows.filter((r) => at(r) > end - ms && at(r) <= end);

/** Magnus. (27.59, 68.9) -> about 21.4 °C */
export function dewPoint(t: Num, rh: Num): number | null {
  if (t == null || rh == null || rh <= 0) return null;
  const g = (17.27 * t) / (237.3 + t) + Math.log(rh / 100);
  return (237.3 * g) / (17.27 - g);
}

/** kPa. 21.4 -> about 2.55 */
export const vapourPressure = (td: number) => 0.6108 * Math.exp((17.27 * td) / (td + 237.3));

/** hPa. (900, 20, 0) -> 900; higher elevation gives a larger result. */
export function seaLevelPressure(p: Num, t: Num, elevationM: Num): number | null {
  if (p == null || t == null || elevationM == null) return null;
  const lapse = 0.0065 * elevationM;
  return p * Math.pow(1 - lapse / (t + lapse + 273.15), -5.257);
}

/** Latest 5-minute mean minus the one an hour earlier; each needs 2 samples. */
export function hourChange(rows: StationReading[], pick: (r: StationReading) => Num): number | null {
  if (!rows.length) return null;
  const end = at(rows[rows.length - 1]);
  const around = (centre: number) => present(rows.filter((r) => Math.abs(at(r) - centre) <= 2.5 * MIN).map(pick));
  const now = around(end - 2.5 * MIN);
  const before = around(end - 62.5 * MIN);
  return now.length < 2 || before.length < 2 ? null : (mean(now) as number) - (mean(before) as number);
}

/** 0.3 -> Steady, 0.8 -> Rising, -1.6 -> Falling rapidly */
export function pressureTendency(delta: number): string {
  if (Math.abs(delta) < 0.5) return "Steady";
  return `${delta > 0 ? "Rising" : "Falling"}${Math.abs(delta) >= 1.5 ? " rapidly" : ""}`;
}

/** mm/h from the last 10 minutes. 1 mm in 10 min -> 6 */
export function rainRate(rows: StationReading[], now: number): number | null {
  const total = sum(lastWindow(rows, now, 10 * MIN).map((r) => r.minAvgRain_mm));
  return total == null ? null : total * 6;
}

/** (2.0, 2.2) -> about 9.5 %; null when the average is under 2 mm. */
export function gaugeVariance(g1: Num, g2: Num): number | null {
  if (g1 == null || g2 == null || (g1 + g2) / 2 < 2) return null;
  return (Math.abs(g1 - g2) / ((g1 + g2) / 2)) * 100;
}

/** Verdict from the 10-minute mean absolute difference to the primary sensor. */
export function sensorAgreement(rows: StationReading[], now: number, tolerance = 0.8) {
  const recent = lastWindow(rows, now, 10 * MIN);
  const delta = (key: "bmpTemp" | "shtTemp") =>
    mean(recent.map((r) => (r[key] != null && r.airTemp != null ? Math.abs((r[key] as number) - r.airTemp) : null)));
  const bmp = delta("bmpTemp");
  const sht = delta("shtTemp");
  const differing = [bmp != null && bmp > tolerance ? "BMP360" : "", sht != null && sht > tolerance ? "SHT31" : ""].filter(Boolean);
  return { bmp, sht, differing, known: bmp != null || sht != null };
}

/** 0 -> N, 350 -> N, 90 -> E */
export const compass16 = (deg: number) => COMPASS_16[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

/** Degrees. [350, 10] -> about 10; identical directions -> 0 */
export function circularStdDev(degrees: Num[]): number | null {
  const rad = present(degrees).map((d) => (d * Math.PI) / 180);
  if (!rad.length) return null;
  const r = Math.hypot(mean(rad.map(Math.sin)) as number, mean(rad.map(Math.cos)) as number);
  return (Math.sqrt(-2 * Math.log(Math.min(1, Math.max(r, 1e-12)))) * 180) / Math.PI;
}

/** petals[sector][bin] and calm are percentages of all valid observations. */
export function windRose(rows: StationReading[]) {
  const valid = rows.filter((r) => r.windSpeedKmh != null && r.windDirectionDeg != null);
  const petals = COMPASS_16.map(() => WIND_BIN_STARTS.map(() => 0));
  let calm = 0;
  for (const r of valid) {
    const speed = r.windSpeedKmh as number;
    const share = 100 / valid.length;
    if (speed < 1) calm += share;
    else {
      // Fractions fall in the bin below: 5.5 km/h counts as 1–5.
      const bin = WIND_BIN_STARTS.filter((start) => speed >= start).length - 1;
      petals[COMPASS_16.indexOf(compass16(r.windDirectionDeg as number))][bin] += share;
    }
  }
  const totals = petals.map((p) => p.reduce((a, b) => a + b, 0));
  const top = Math.max(...totals);
  return { petals, calm, count: valid.length, prevailing: top > 0 ? COMPASS_16[totals.indexOf(top)] : null };
}

/** Adds a null point inside each gap longer than maxGapMs, so lines break. */
export function withGaps(points: [number, number | null][], maxGapMs: number): [number, number | null][] {
  return points.flatMap((p, i) =>
    i > 0 && p[0] - points[i - 1][0] > maxGapMs ? [[points[i - 1][0] + 1, null] as [number, null], p] : [p],
  );
}

/** Nice y-axis. (931.2, 932.4) -> 930.5 to 933, step 0.5 */
export function niceAxis(lo: number, hi: number, ticks = 5) {
  const pad = (hi - lo || 1) * 0.08;
  const raw = (hi - lo + 2 * pad) / ticks;
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  const tidy = (v: number) => Number(v.toFixed(6));
  return { min: tidy(Math.floor((lo - pad) / step) * step), max: tidy(Math.ceil((hi + pad) / step) * step), step: tidy(step) };
}

/** Lowest and highest raw value with their times, plus the mean. */
export function extremes(rows: StationReading[], pick: (r: StationReading) => Num) {
  let low: { value: number; time: string } | null = null;
  let high: { value: number; time: string } | null = null;
  for (const r of rows) {
    const value = pick(r);
    if (value == null) continue;
    if (!low || value < low.value) low = { value, time: r.timestamp };
    if (!high || value > high.value) high = { value, time: r.timestamp };
  }
  return { low, high, mean: mean(rows.map(pick)) };
}

/** Hardware High/Low from the latest reading; raw extremes only when it is null. */
export function tempHighLow(rows: StationReading[]) {
  const latest = rows[rows.length - 1];
  const raw = extremes(rows, (r) => r.airTemp);
  const high = latest?.maxTemp24h ?? raw.high?.value ?? null;
  const low = latest?.minTemp24h ?? raw.low?.value ?? null;
  return {
    high,
    low,
    highCalculated: latest?.maxTemp24h == null && high != null,
    lowCalculated: latest?.minTemp24h == null && low != null,
    range: high != null && low != null ? high - low : null,
  };
}

/** Totals for rows of one station day. The average comes from the hardware. */
export const rainTotals = (rows: StationReading[]) => ({
  average: sum(rows.map((r) => r.minAvgRain_mm)),
  gauge1: sum(rows.map((r) => r.minRain1_mm)),
  gauge2: sum(rows.map((r) => r.minRain2_mm)),
});

export function windStatus(latest: StationReading | null, rows: StationReading[], now: number) {
  if (!latest) return { reporting: false, steady: null };
  const reporting = now - at(latest) <= 5 * MIN && latest.windSpeedKmh != null && latest.windDirectionDeg != null;
  const spread = circularStdDev(lastWindow(rows, now, 10 * MIN).map((r) => r.windDirectionDeg));
  return { reporting, steady: spread == null ? null : spread < 20 };
}

/** Keeps each bucket's lowest and highest point, and every gap marker. */
export function decimate(points: [number, number | null][], max = 1500): [number, number | null][] {
  if (points.length <= max) return points;
  const size = Math.ceil(points.length / (max / 2));
  const out: [number, number | null][] = [];
  for (let i = 0; i < points.length; i += size) {
    const bucket = points.slice(i, i + size);
    const valid = bucket.filter((p): p is [number, number] => p[1] != null).sort((a, b) => a[1] - b[1]);
    const keep = new Set([valid[0], valid[valid.length - 1]]);
    out.push(...bucket.filter((p) => p[1] == null || keep.has(p as [number, number])));
  }
  return out;
}
