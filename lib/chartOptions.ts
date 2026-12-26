import type { EChartsCoreOption } from "echarts/core";
import type { Band } from "./definitions";
import { decimate, withGaps } from "./liveMetrics";

const CAT = 7_200_000;
type Point = [number, number | null];

export interface TimeSeries {
  name: string;
  data: Point[];
  color: string;
  unit: string;
  decimals?: number;
  type?: "line" | "bar" | "scatter";
  dashed?: boolean;
  area?: boolean;
  /** 1 = right-hand axis */
  yIndex?: 0 | 1;
  maxGapMs?: number;
  /** [time, lowest, highest] */
  envelope?: [number, number | null, number | null][];
}

export interface YAxis {
  min: number;
  max: number;
  step: number;
  decimals: number;
  unit: string;
  name?: string;
  format?: (v: number) => string;
}

export interface TimeOptionInput {
  series: TimeSeries[];
  xMin: number;
  xMax: number;
  y: YAxis;
  y2?: YAxis;
  bands?: Band[];
  dayLines?: number[];
  nowMs?: number;
  zoom?: boolean;
  dateOnlyTooltip?: boolean;
  emptyText?: string;
}

const stamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Blantyre", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});
const dateOnly = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Blantyre", day: "numeric", month: "short" });

const shift = (points: Point[]): Point[] => points.map(([t, v]) => [t + CAT, v]);

function axis(a: YAxis, right = false) {
  return {
    type: "value", min: a.min, max: a.max, interval: a.step,
    name: a.name ?? a.unit, position: right ? "right" : "left",
    nameTextStyle: { color: "#94a3b8" },
    splitLine: { show: !right, lineStyle: { color: "rgba(255,255,255,0.07)" } },
    axisLabel: { color: "#94a3b8", formatter: a.format ?? ((v: number) => v.toFixed(a.decimals)) },
  };
}

export function buildTimeOption(input: TimeOptionInput): EChartsCoreOption {
  const { series, xMin, xMax, y, y2, bands, dayLines = [], nowMs, zoom, dateOnlyTooltip, emptyText } = input;
  const empty = !series.some((s) => s.data.some((p) => p[1] != null));

  const drawn = series.flatMap((s, i) => {
    const type = s.type ?? "line";
    const gap = s.maxGapMs;
    const data = type === "line" && gap ? withGaps(s.data, gap) : s.data;
    const main = {
      name: s.name, type, yAxisIndex: s.yIndex ?? 0, data: shift(decimate(data)),
      connectNulls: false, showSymbol: s.data.length <= 40, symbolSize: type === "scatter" ? 4 : 6, z: 3,
      itemStyle: { color: s.color }, lineStyle: { color: s.color, type: s.dashed ? "dashed" : "solid" },
      ...(s.area ? { areaStyle: { color: s.color, opacity: 0.08 } } : {}),
    };
    if (!s.envelope) return [main];
    const gapped = (values: Point[]) => shift(gap ? withGaps(values, gap) : values);
    const base = {
      type: "line", stack: `envelope-${i}`, stackStrategy: "all", showSymbol: false,
      silent: true, lineStyle: { opacity: 0 }, yAxisIndex: s.yIndex ?? 0, z: 1,
    };
    return [
      { ...base, data: gapped(s.envelope.map(([t, lo]) => [t, lo])) },
      {
        ...base, areaStyle: { color: s.color, opacity: 0.18 },
        data: gapped(s.envelope.map(([t, lo, hi]) => [t, lo == null || hi == null ? null : hi - lo])),
      },
      main,
    ];
  });

  // Band areas and marker lines sit on an empty series of their own.
  const areas = (bands ?? []).flatMap((b, i) => {
    const from = Math.max(y.min, i === 0 ? y.min : (bands as Band[])[i - 1].max);
    const to = Math.min(y.max, b.max);
    return to > from ? [[{ yAxis: from, itemStyle: { color: b.color, opacity: 0.07 } }, { yAxis: to }]] : [];
  });
  const lines = [...dayLines, ...(nowMs && nowMs > xMin && nowMs < xMax ? [nowMs] : [])];
  const marks = {
    type: "line", data: [],
    markArea: { silent: true, data: areas },
    markLine: {
      silent: true, symbol: "none", label: { show: false },
      lineStyle: { color: "#64748b", type: "dashed" },
      data: lines.map((t) => ({ xAxis: t + CAT })),
    },
  };

  const tooltip = (params: { axisValue: number }[]) => {
    if (!params.length) return "";
    const t = params[0].axisValue - CAT;
    const rows = series.flatMap((s) => {
      const point = s.data.find((p) => p[0] === t);
      if (!point || point[1] == null) return [];
      const show = (v: number) => v.toFixed(s.decimals ?? 1);
      const range = s.envelope?.find((e) => e[0] === t);
      const spread = range && range[1] != null && range[2] != null ? ` (${show(range[1])} to ${show(range[2])})` : "";
      return [`${s.name}: ${show(point[1])} ${s.unit}${spread}`];
    });
    const when = dateOnlyTooltip ? dateOnly.format(t) : `${stamp.format(t)} CAT`;
    return [when, ...rows].join("<br/>");
  };

  return {
    useUTC: true,
    animation: false,
    grid: { left: 52, right: y2 ? 52 : 16, top: 32, bottom: zoom ? 64 : 32 },
    tooltip: {
      trigger: "axis", formatter: tooltip, confine: true,
      backgroundColor: "#0e1320", borderColor: "#1e293b", textStyle: { color: "#f1f4fd" },
    },
    xAxis: { type: "time", min: xMin + CAT, max: xMax + CAT, axisLabel: { color: "#94a3b8", hideOverlap: true } },
    yAxis: y2 ? [axis(y), axis(y2, true)] : [axis(y)],
    dataZoom: zoom ? [{ type: "inside", filterMode: "none" }, { type: "slider", height: 18, bottom: 8, filterMode: "none" }] : [],
    graphic: empty
      ? [{ type: "text", left: "center", top: "middle", style: { text: emptyText ?? "No data in this period", fill: "#94a3b8" } }]
      : [],
    series: [...drawn, marks],
  };
}

export const WIND_BIN_LABELS = ["1–5", "6–11", "12–19", "20–28", "29–38", "39+"];
export const WIND_BIN_COLORS = ["#bae6fd", "#38bdf8", "#34d399", "#fbbf24", "#fb923c", "#fb7185"];

/** petals[sector][bin] as percentages, sector 0 = north. */
export function buildWindRoseOption(petals: number[][], sectors: string[]): EChartsCoreOption {
  return {
    animation: false,
    polar: { radius: "72%" },
    tooltip: { confine: true, formatter: (p: { name: string; seriesName: string; value: number }) => `${p.name}, ${p.seriesName} km/h: ${p.value.toFixed(1)} %` },
    angleAxis: { type: "category", data: sectors, startAngle: 101.25, axisLabel: { color: "#94a3b8", fontSize: 10 } },
    radiusAxis: { axisLabel: { show: false }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.07)" } } },
    series: WIND_BIN_LABELS.map((name, bin) => ({
      name, type: "bar", coordinateSystem: "polar", stack: "wind",
      itemStyle: { color: WIND_BIN_COLORS[bin] }, data: petals.map((p) => p[bin]),
    })),
  };
}
