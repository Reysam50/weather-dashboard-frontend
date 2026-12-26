import { niceAxis } from "./liveMetrics";

/** Decimals needed so tick labels don't repeat. 0.5 -> 1, 2.5 -> 1, 0.25 -> 2, 5 -> 0 */
export function decimalsFor(step: number): number {
  let d = 0;
  while (d < 6 && Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) > 1e-6) d++;
  return d;
}

export const valuesOf = <T,>(rows: T[], pick: (row: T) => number | null | undefined): number[] =>
  rows.map(pick).filter((v): v is number => typeof v === "number" && Number.isFinite(v));

export function yAxisFor(values: number[], options: { unit: string; minSpan?: number; includeZero?: boolean }) {
  let lo = values.length ? values.reduce((a, b) => Math.min(a, b)) : 0;
  let hi = values.length ? values.reduce((a, b) => Math.max(a, b)) : 1;
  if (options.includeZero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  const short = (options.minSpan ?? 0) - (hi - lo);
  if (short > 0) {
    lo -= short / 2;
    hi += short / 2;
  }
  const axis = niceAxis(lo, hi);
  // Rain and wind speed start at zero, without padding below it.
  if (options.includeZero && lo === 0) axis.min = 0;
  return { ...axis, unit: options.unit, decimals: decimalsFor(axis.step) };
}
