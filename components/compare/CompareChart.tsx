"use client";

import { useMemo, type ReactNode } from "react";
import EChart from "@/components/charts/EChart";
import ChartCard, { SeriesLegend } from "@/components/dashboard/live/ChartCard";
import { valuesOf, yAxisFor } from "@/lib/chartHelpers";
import { buildTimeOption, type TimeSeries, type YAxis } from "@/lib/chartOptions";
import {
  DETAIL_LABEL, MAX_GAP_MS, differenceText, plotTime, rainRunning, samples,
  type Basis, type Period, type StationSummary,
} from "@/lib/compareMetrics";

export type ChartKind = "temp" | "humidity" | "pressure" | "rain" | "wind" | "direction";

const DAY = 86_400_000;
const UNIT: Record<ChartKind, string> = {
  temp: "°C", humidity: "%", pressure: "hPa", rain: "mm", wind: "km/h", direction: "°",
};
const POINTS = ["N", "E", "S", "W", "N"];

interface Props {
  kind: ChartKind;
  summaries: StationSummary[];
  period: Period;
  basis: Basis;
  now: number;
  height?: number;
  actions?: ReactNode;
}

export default function CompareChart({ kind, summaries, period, basis, now, height = 260, actions }: Props) {
  const { startMs, endMs, detail } = period;
  const unit = UNIT[kind];
  const title = {
    temp: "Air Temperature",
    humidity: "Relative Humidity",
    pressure: basis === "sea" ? "Sea-Level Pressure" : "Station Pressure",
    rain: "Rainfall",
    wind: "Wind Speed",
    direction: "Wind Direction",
  }[kind];

  const { option, drawn, notes } = useMemo(() => {
    const notes: string[] = [];
    const drawn: StationSummary[] = [];
    const series: TimeSeries[] = [];
    const values: number[] = [];

    for (const s of summaries) {
      const { name, elevationM } = s.station;
      if (!s.rows.length) {
        notes.push(`${name}: no readings in this period`);
        continue;
      }
      if (kind === "pressure" && basis === "sea" && elevationM == null) {
        notes.push(`${name}: elevation not set (Map → Edit station)`);
        continue;
      }
      const common = { name, color: s.color, unit, maxGapMs: MAX_GAP_MS[detail] };
      let next: TimeSeries;
      if (kind === "rain") {
        next = { ...common, data: rainRunning(s.rows, detail) };
      } else if (kind === "direction") {
        // Every nth reading on long periods: dots stay real readings, not min/max picks.
        const step = Math.ceil(s.rows.length / 1500);
        next = {
          ...common, type: "scatter", decimals: 0,
          data: s.rows.filter((_, i) => i % step === 0).map((r) => [plotTime(r, detail), r.windDirectionDeg]),
        };
      } else {
        const points = samples(s.rows, kind, detail, basis, elevationM);
        next = { ...common, data: points.map((p) => [p.t, p.value]) };
        if (detail !== "minute") {
          next.envelope = points.map((p) => [p.t, p.low, p.high]);
          values.push(...valuesOf(points, (p) => p.low), ...valuesOf(points, (p) => p.high));
        }
      }
      const present = valuesOf(next.data, (p) => p[1]);
      if (!present.length) {
        notes.push(`${name}: no ${title.toLowerCase()} readings in this period`);
        continue;
      }
      values.push(...present);
      series.push(next);
      drawn.push(s);
    }

    const y: YAxis =
      kind === "humidity"
        ? { min: 0, max: 100, step: 20, decimals: 0, unit }
        : kind === "direction"
          ? { min: 0, max: 360, step: 90, decimals: 0, unit, format: (v) => POINTS[v / 90] ?? "" }
          : yAxisFor(values, { unit, includeZero: kind === "rain" || kind === "wind", minSpan: 1 });

    const days = Math.round((endMs - startMs) / DAY);
    const dayLines = days >= 2 && days <= 14 ? Array.from({ length: days - 1 }, (_, i) => startMs + (i + 1) * DAY) : [];

    const option = buildTimeOption({
      series, y, dayLines, xMin: startMs, xMax: endMs, nowMs: now,
      zoom: detail !== "day", dateOnlyTooltip: detail === "day",
    });
    return { option, drawn, notes };
  }, [kind, summaries, basis, startMs, endMs, detail, now, unit, title]);

  const badge =
    kind === "direction"
      ? null
      : differenceText(
          drawn.map((s) => ({ name: s.station.name, value: kind === "rain" ? s.rainTotal : s[kind].avg })),
          unit,
        );
  const note = [
    `Detail: ${DETAIL_LABEL[detail]}`,
    kind === "rain" ? "Running total since the start of the period" : null,
    kind !== "rain" && kind !== "direction" && detail !== "minute" ? "Line: average. Shading: lowest to highest" : null,
    kind === "direction" ? "Direction the wind blows from" : null,
  ].filter(Boolean).join(". ");

  return (
    <ChartCard title={title} badge={badge} actions={actions} note={note}
      legend={<SeriesLegend items={drawn.map((s) => ({ label: s.station.name, color: s.color }))} />}>
      {notes.map((text) => (
        <p key={text} className="font-mono text-[11px] text-secondary">{text}</p>
      ))}
      <EChart option={option} height={height} keepZoom label={`${title} by station`} />
    </ChartCard>
  );
}
