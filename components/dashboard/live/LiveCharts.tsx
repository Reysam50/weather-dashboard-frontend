"use client";

import { useState } from "react";
import { useAdminSettings } from "@/lib/AdminSettingsContext";
import EChart from "@/components/charts/EChart";
import { valuesOf, yAxisFor } from "@/lib/chartHelpers";
import { buildTimeOption, type TimeSeries, type YAxis } from "@/lib/chartOptions";
import { downloadText, toCatIso, toCsv } from "@/lib/csv";
import { HUMIDITY_BANDS, SEA_LEVEL_BANDS, TEMP_BANDS, type Band } from "@/lib/definitions";
import { compass16, dewPoint, gaugeVariance, rainRate, rainTotals, seaLevelPressure } from "@/lib/liveMetrics";
import { formatCatDate, formatStationDayLabel } from "@/lib/stationDay";
import type { StationReading } from "@/lib/types";
import type { LiveData } from "@/lib/useLiveTelemetry";
import ChartCard, { BandLegend, SeriesLegend, type Resolution } from "./ChartCard";

const DAY = 86_400_000;
const GAP: Record<Resolution, number> = { minute: 300_000, hourly: 7_200_000, daily: 2 * DAY };
type Pick = (r: StationReading) => number | null | undefined;

interface Props {
  data: LiveData;
  elevationM: number | null;
  viewLoading: boolean;
}

/** Rows and time window for one resolution. */
function useView(data: LiveData) {
  const [resolution, setResolution] = useState<Resolution>("minute");
  const { day, month } = data.view;
  const daily = resolution === "daily";
  const xMin = daily ? month.startMs : day.startMs;
  const xMax = daily ? month.endMs : day.startMs + DAY;
  const source = daily ? month.daily : resolution === "hourly" ? day.hourly : day.minute;
  const rows = source.filter((r) => Date.parse(r.timestamp) >= xMin && Date.parse(r.timestamp) < xMax);
  const note = daily
    ? `Daily values for station days from ${formatCatDate(xMin)} to ${formatCatDate(xMax - DAY)}`
    : `${resolution === "hourly" ? "Hourly values" : "Raw 1-minute readings"}, station day ${formatStationDayLabel(new Date(xMin))}`;
  return { resolution, setResolution, rows, xMin, xMax, daily, note };
}

type View = ReturnType<typeof useView>;

function series(view: View, name: string, unit: string, color: string, pick: Pick, low?: Pick, high?: Pick): TimeSeries {
  const time = (r: StationReading) => Date.parse(r.timestamp);
  return {
    name, unit, color,
    maxGapMs: GAP[view.resolution],
    data: view.rows.map((r) => [time(r), pick(r) ?? null]),
    ...(low && high && view.resolution !== "minute"
      ? { envelope: view.rows.map((r): [number, number | null, number | null] => [time(r), low(r) ?? null, high(r) ?? null]) }
      : {}),
  };
}

function download(name: string, list: TimeSeries[]) {
  const times = Array.from(new Set(list.flatMap((s) => s.data.map((p) => p[0])))).sort((a, b) => a - b);
  const headers = ["time_cat", ...list.flatMap((s) => {
    const title = `${s.name} (${s.unit})`;
    return s.envelope ? [title, `${s.name} lowest (${s.unit})`, `${s.name} highest (${s.unit})`] : [title];
  })];
  const rows = times.map((t) => [toCatIso(t), ...list.flatMap((s) => {
    const value = s.data.find((p) => p[0] === t)?.[1];
    if (!s.envelope) return [value];
    const range = s.envelope.find((e) => e[0] === t);
    return [value, range?.[1], range?.[2]];
  })]);
  downloadText(`${name}.csv`, toCsv(headers, rows));
}

const axisValues = (list: TimeSeries[]) => [
  ...valuesOf(list.flatMap((s) => s.data), (p) => p[1]),
  ...list.flatMap((s) => (s.envelope ?? []).flatMap((e) => [e[1], e[2]]).filter((v): v is number => v != null)),
];

interface SimpleProps {
  view: View;
  title: string;
  sensor: string;
  list: TimeSeries[];
  y: YAxis;
  bands?: Band[];
  y2?: YAxis;
  emptyText?: string;
  updating: boolean;
  extra?: React.ReactNode;
}

function Chart({ view, title, sensor, list, y, y2, bands, emptyText, updating, extra }: SimpleProps) {
  const option = buildTimeOption({
    series: list, y, y2, bands, emptyText,
    xMin: view.xMin, xMax: view.xMax, nowMs: Date.now(),
    zoom: !view.daily, dateOnlyTooltip: view.daily,
  });
  const shaded = list.some((s) => s.envelope) ? "; shaded = lowest to highest reading in each period" : "";
  return (
    <ChartCard
      title={title} sensor={sensor} note={view.note + shaded} updating={updating}
      resolution={view.resolution} onResolutionChange={view.setResolution}
      onDownload={() => download(`${title.toLowerCase().replace(/ /g, "-")}-${toCatIso(view.xMin).slice(0, 10)}`, list)}
      legend={
        <div className="space-y-1">
          <SeriesLegend items={list.map((s) => ({ label: s.name, color: s.color }))} />
          {bands && <BandLegend bands={bands} unit={y.unit} />}
        </div>
      }
    >
      {extra}
      <EChart option={option} label={`${title} chart`} />
    </ChartCard>
  );
}

function Temperature({ data, viewLoading }: Props) {
  const view = useView(data);
  const list = [
    { ...series(view, "Air temperature", "°C", "#fb923c", (r) => r.airTemp, (r) => r.airTempMin, (r) => r.airTempMax), area: true },
    { ...series(view, "Dew point", "°C", "#38bdf8", (r) => dewPoint(r.shtTemp ?? r.airTemp, r.humidity)), dashed: true },
  ];
  return <Chart view={view} updating={viewLoading} title="Air Temperature" sensor="MCP9808" list={list} bands={TEMP_BANDS} y={yAxisFor(axisValues(list), { unit: "°C" })} />;
}

function Humidity({ data, viewLoading }: Props) {
  const view = useView(data);
  const list = [series(view, "Humidity", "%", "#22d3ee", (r) => r.humidity, (r) => r.humidityMin, (r) => r.humidityMax)];
  const y = { min: 0, max: 100, step: 20, decimals: 0, unit: "%" };
  return <Chart view={view} updating={viewLoading} title="Humidity" sensor="SHT31" list={list} bands={HUMIDITY_BANDS} y={y} />;
}

function Pressure({ data, elevationM, viewLoading }: Props) {
  const view = useView(data);
  const [sea, setSea] = useState(false);
  const seaMode = sea && elevationM != null;
  const convert = (pick: Pick): Pick => (r) => (seaMode ? seaLevelPressure(pick(r), r.airTemp, elevationM) : pick(r));
  const list = [series(view, seaMode ? "Sea-Level Pressure" : "Station pressure", "hPa", "#a855f7",
    convert((r) => r.pressure), convert((r) => r.pressureMin), convert((r) => r.pressureMax))];
  const toggle = (
    <div className="flex gap-2 font-mono text-[11px]">
      {[false, true].map((mode) => (
        <button
          key={String(mode)} type="button" aria-pressed={seaMode === mode}
          disabled={mode && elevationM == null}
          title={mode && elevationM == null ? "Needs the station's elevation" : undefined}
          onClick={() => setSea(mode)}
          className={`px-2 py-1 rounded border border-border-line disabled:opacity-40 ${seaMode === mode ? "text-white bg-card-bg-subtle" : "text-on-surface-variant"}`}
        >
          {mode ? "Sea level" : "Station"}
        </button>
      ))}
    </div>
  );
  return <Chart view={view} updating={viewLoading} title="Barometric Pressure" sensor="BMP360" list={list} extra={toggle}
    bands={seaMode ? SEA_LEVEL_BANDS : undefined} y={yAxisFor(axisValues(list), { unit: "hPa", minSpan: 4 })} />;
}

function WindDirection({ data, viewLoading }: Props) {
  const view = useView(data);
  const list: TimeSeries[] = [{ ...series(view, "Wind direction (from)", "°", "#34d399", (r) => r.windDirectionDeg), type: "scatter", decimals: 0 }];
  const y = { min: 0, max: 360, step: 90, decimals: 0, unit: "°", format: (v: number) => `${compass16(v)} ${v}°` };
  return <Chart view={view} updating={viewLoading} title="Wind Direction" sensor="Wind vane" list={list} y={y} />;
}

function Rainfall({ data, viewLoading }: Props) {
  const view = useView(data);
  const tolerance = useAdminSettings().settings.rainGaugeVarianceTolerancePct;
  const bar = (name: string, color: string, pick: Pick): TimeSeries => ({ ...series(view, name, "mm", color, pick), type: "bar", decimals: 2 });
  const gauges = [bar("Rainfall (Gauge 1)", "#38bdf8", (r) => r.minRain1_mm), bar("Rainfall (Gauge 2)", "#818cf8", (r) => r.minRain2_mm)];
  let running = 0;
  const total: TimeSeries = {
    name: "Since station-day start", unit: "mm", color: "#fbbf24", decimals: 2, yIndex: 1, maxGapMs: GAP[view.resolution],
    data: view.rows.map((r) => [Date.parse(r.timestamp), (running += r.minAvgRain_mm ?? 0)]),
  };
  const wet = axisValues(gauges).some((v) => v > 0);
  const list = wet ? (view.daily ? gauges : [...gauges, total]) : [];
  const per = { minute: "minute", hourly: "hour", daily: "day" }[view.resolution];

  // Tiles always describe today.
  const todayRows = data.today.minute.filter((r) => Date.parse(r.timestamp) >= data.today.dayStartMs);
  const totals = rainTotals(todayRows);
  const variance = gaugeVariance(totals.gauge1, totals.gauge2);
  const mm = (v: number | null | undefined) => (v == null ? "—" : `${v.toFixed(2)} mm`);
  const rate = rainRate(data.today.minute, Date.now());
  const tiles = [
    ["Rain now", rate == null ? "—" : `${rate.toFixed(1)} mm/h`],
    ["Rainfall Today", mm(totals.average)],
    ["Last 24 Hours", mm(data.latest?.rollAvgRain_mm)],
    ["Gauge difference", variance == null ? "too little rain to compare" : `${variance.toFixed(1)} %`],
    ["Gauge totals", `${mm(totals.gauge1)} / ${mm(totals.gauge2)}`],
  ];
  const extra = (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      {tiles.map(([label, value]) => (
        <div key={label} className="rounded-lg bg-card-bg-subtle p-2">
          <p className="font-mono text-[10px] text-on-surface-variant">{label}</p>
          <p className="data-value text-sm text-white">{value}</p>
        </div>
      ))}
      {variance != null && (
        <p className={`col-span-full font-mono text-[11px] ${variance <= tolerance ? "text-emerald-400" : "text-rose-400"}`}>
          {variance <= tolerance ? "Gauges agree" : `Gauges differ by ${variance.toFixed(1)} %`}
        </p>
      )}
    </div>
  );
  return <Chart view={view} updating={viewLoading} title="Rainfall" sensor="Dual tipping bucket" list={list} extra={extra}
    emptyText="No rain recorded in this period"
    y={{ ...yAxisFor(axisValues(gauges), { unit: "mm", includeZero: true }), name: `mm per ${per}` }}
    y2={view.daily || !wet ? undefined : yAxisFor(axisValues([total]), { unit: "mm", includeZero: true })} />;
}

export default function LiveCharts(props: Props) {
  return (
    <div className="space-y-8">
      <Temperature {...props} />
      <Rainfall {...props} />
      <Humidity {...props} />
      <Pressure {...props} />
      <WindDirection {...props} />
    </div>
  );
}
