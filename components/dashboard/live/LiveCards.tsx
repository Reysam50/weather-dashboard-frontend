"use client";

import { useEffect, useState, type ReactNode } from "react";
import EChart from "@/components/charts/EChart";
import { useAdminSettings } from "@/lib/AdminSettingsContext";
import { apiFetch } from "@/lib/api";
import { mapReading, type ApiStationReading } from "@/lib/apiMappers";
import { buildWindRoseOption, WIND_BIN_COLORS, WIND_BIN_LABELS } from "@/lib/chartOptions";
import { bandFor, COMPASS_16, HUMIDITY_BANDS } from "@/lib/definitions";
import {
  compass16, dewPoint, extremes, hourChange, lastWindow, mean, pressureTendency, rainRate, rainTotals,
  seaLevelPressure, sensorAgreement, tempHighLow, vapourPressure, windRose, windStatus,
} from "@/lib/liveMetrics";
import { formatCatDate } from "@/lib/stationDay";
import type { StationReading } from "@/lib/types";
import type { LiveData } from "@/lib/useLiveTelemetry";
import { SeriesLegend } from "./ChartCard";

const DAY = 86_400_000;
const show = (v: number | null | undefined, unit = "", digits = 1) => (v == null ? "—" : `${v.toFixed(digits)}${unit}`);
const todayRows = (data: LiveData) => data.today.minute.filter((r) => Date.parse(r.timestamp) >= data.today.dayStartMs);
const weekday = (ms: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Blantyre", weekday: "short" }).format(ms);

/** The last seven station days, oldest first; `row` is missing for empty days. */
function weekDays(data: LiveData) {
  return Array.from({ length: 7 }, (_, i) => {
    const start = data.today.dayStartMs - (6 - i) * DAY;
    return { start, today: i === 6, row: data.week.find((r) => Date.parse(r.timestamp) === start) };
  });
}

function Card({ title, sensor, children }: { title: string; sensor?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-card-bg border border-border-line p-5 space-y-3">
      <h2 className="font-semibold text-white">
        {title} {sensor && <span className="font-mono text-[11px] text-on-surface-variant">{sensor}</span>}
      </h2>
      {children}
    </section>
  );
}

const Big = ({ children }: { children: ReactNode }) => <p className="data-value text-3xl font-bold text-white">{children}</p>;
const Line = ({ label, value }: { label: string; value: ReactNode }) => (
  <p className="flex justify-between gap-2 font-mono text-[11px] text-on-surface-variant">
    <span>{label}</span>
    <span className="data-value text-white text-right">{value}</span>
  </p>
);

function Spark({ values }: { values: (number | null)[] }) {
  const valid = values.filter((v): v is number => v != null);
  if (valid.length < 2) return <div className="h-8" />;
  const lo = valid.reduce((a, b) => Math.min(a, b));
  const span = valid.reduce((a, b) => Math.max(a, b)) - lo || 1;
  const step = Math.max(1, Math.floor(valid.length / 100));
  const picked = valid.filter((_, i) => i % step === 0);
  const points = picked.map((v, i) => `${(i / (picked.length - 1 || 1)) * 100},${30 - ((v - lo) / span) * 28}`).join(" ");
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="w-full h-8 text-primary-container" aria-hidden="true">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function HeroRow({ data, elevationM }: { data: LiveData; elevationM: number | null }) {
  const rows = todayRows(data);
  const latest = data.latest;
  const temp = tempHighLow(rows);
  const tempChange = hourChange(data.today.minute, (r) => r.airTemp);
  const dew = dewPoint(latest?.shtTemp ?? latest?.airTemp, latest?.humidity);
  const pressure = extremes(rows, (r) => r.pressure);
  const pressureChange = hourChange(data.today.minute, (r) => r.pressure);
  const rain = rainTotals(rows);
  const days = weekDays(data).map((d) => ({ ...d, mm: d.today ? rain.average : (d.row?.minAvgRain_mm ?? null) }));
  const wettest = Math.max(0, ...days.map((d) => d.mm ?? 0));
  const calc = (flag: boolean) => (flag ? " (calculated)" : "");
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <Card title="Air Temp" sensor="MCP9808">
        <Big>{show(latest?.airTemp, " °C")}</Big>
        <Line label="Last hour" value={tempChange == null ? "—" : Math.abs(tempChange) < 0.2 ? "Steady" : `${tempChange > 0 ? "+" : ""}${tempChange.toFixed(1)} °C/h`} />
        <div title="as reported by the station">
          <Line label="High" value={show(temp.high, " °C") + calc(temp.highCalculated)} />
          <Line label="Low" value={show(temp.low, " °C") + calc(temp.lowCalculated)} />
        </div>
        <Line label="Daily Temperature Range" value={show(temp.range, " °C")} />
        <Spark values={rows.map((r) => r.airTemp)} />
      </Card>
      <Card title="Humidity" sensor="SHT31">
        <Big>{show(latest?.humidity, " %", 0)}</Big>
        {latest?.humidity != null && (
          <p className="font-mono text-[11px]" style={{ color: bandFor(HUMIDITY_BANDS, latest.humidity).color }}>
            {bandFor(HUMIDITY_BANDS, latest.humidity).label}
          </p>
        )}
        <Line label="Dew point" value={show(dew, " °C")} />
        <Line label="Vapour pressure (actual)" value={show(dew == null ? null : vapourPressure(dew), " kPa", 2)} />
        <Spark values={rows.map((r) => r.humidity)} />
      </Card>
      <Card title="Rainfall Today">
        <Big>{show(rain.average, " mm", 2)}</Big>
        <Line label="Rate" value={show(rainRate(data.today.minute, Date.now()), " mm/h")} />
        <Line label="Gauge 1 / Gauge 2" value={`${show(rain.gauge1, "", 2)} / ${show(rain.gauge2, "", 2)} mm`} />
        <div className="flex items-end gap-1 h-14">
          {days.map((d) => (
            <div key={d.start} className="flex-1 flex flex-col items-center justify-end h-full" title={`${formatCatDate(d.start)}: ${d.mm == null ? "no data" : `${d.mm.toFixed(2)} mm`}`}>
              <span className={`w-full rounded-t ${d.today ? "bg-primary-container" : "bg-slate-600"}`} style={{ height: d.mm && wettest ? `${(d.mm / wettest) * 40}px` : "1px" }} />
              <span className="font-mono text-[9px] text-on-surface-variant">{weekday(d.start).charAt(0)}</span>
            </div>
          ))}
        </div>
        <Line label="Last 24 Hours" value={show(latest?.rollAvgRain_mm, " mm", 2)} />
        <Line label="Yesterday" value={show(latest?.yestAvgRain_mm, " mm", 2)} />
      </Card>
      <Card title="Pressure" sensor="BMP360">
        <Big>{show(latest?.pressure, " hPa")}</Big>
        <Line label="Trend" value={pressureChange == null ? "—" : `${pressureTendency(pressureChange)} ${pressureChange > 0 ? "+" : ""}${pressureChange.toFixed(1)} hPa/h`} />
        <Line label="High" value={show(pressure.high?.value, " hPa")} />
        <Line label="Low" value={show(pressure.low?.value, " hPa")} />
        <Line label="Sea-Level Pressure" value={elevationM == null ? "needs elevation" : show(seaLevelPressure(latest?.pressure, latest?.airTemp, elevationM), " hPa")} />
        <Spark values={rows.map((r) => r.pressure)} />
      </Card>
    </div>
  );
}

function Agreement({ data }: { data: LiveData }) {
  const tolerance = useAdminSettings().settings.sensorAgreementToleranceC;
  const latest = data.latest;
  const result = sensorAgreement(data.today.minute, Date.now(), tolerance);
  const delta = (v: number | null | undefined) =>
    v == null || latest?.airTemp == null ? "—" : `${v.toFixed(2)} °C (${v >= latest.airTemp ? "+" : ""}${(v - latest.airTemp).toFixed(2)})`;
  return (
    <Card title="Sensor Agreement">
      <Line label="MCP9808 (primary)" value={show(latest?.airTemp, " °C", 2)} />
      <Line label="BMP360" value={delta(latest?.bmpTemp)} />
      <Line label="SHT31" value={delta(latest?.shtTemp)} />
      <p className={`text-sm ${!result.known ? "text-on-surface-variant" : result.differing.length ? "text-rose-400" : "text-emerald-400"}`}>
        {!result.known ? "No readings in the last 10 minutes" : result.differing.length ? `${result.differing.join(" and ")} differ${result.differing.length === 1 ? "s" : ""} from the primary` : "Sensors agree"}
      </p>
    </Card>
  );
}

function Wind({ data }: { data: LiveData }) {
  const [period, setPeriod] = useState<"today" | "week">("today");
  const [history, setHistory] = useState<{ id: string; rows: StationReading[] | null; failed: boolean }>({ id: "", rows: [], failed: false });
  const id = data.stationId;

  useEffect(() => {
    if (period !== "week") return;
    let cancelled = false;
    setHistory({ id, rows: null, failed: false });
    const now = Date.now();
    const params = new URLSearchParams({ resolution: "hour", from: new Date(now - 7 * DAY).toISOString(), to: new Date(now).toISOString() });
    apiFetch<{ readings: ApiStationReading[] }>(`/telemetry/${id}?${params}`).then(
      (res) => !cancelled && setHistory({ id, rows: res.readings.map(mapReading), failed: false }),
      () => !cancelled && setHistory({ id, rows: [], failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [id, period]);

  const now = Date.now();
  const latest = data.latest;
  const status = windStatus(latest, data.today.minute, now);
  const recent = lastWindow(data.today.minute, now, 600_000).map((r) => r.windSpeedKmh);
  const highest = recent.reduce<number | null>((top, v) => (v != null && (top == null || v > top) ? v : top), null);
  const age = latest ? Math.max(0, Math.round((now - Date.parse(latest.timestamp)) / 60_000)) : null;
  const rows = period === "today" ? todayRows(data) : history.id === id ? history.rows : null;
  const rose = windRose(rows ?? []);
  const top = extremes(rows ?? [], (r) => r.windSpeedKmh).high?.value;
  const direction = latest?.windDirectionDeg;
  return (
    <Card title="Wind">
      <div className="flex items-center justify-between">
        <Big>{show(latest?.windSpeedKmh, " km/h")}</Big>
        {direction != null && (
          // The arrow points to where the wind blows from.
          <span className="material-symbols-outlined text-primary-container transition-transform duration-700" style={{ transform: `rotate(${direction}deg)` }}>north</span>
        )}
      </div>
      <Line label="From" value={direction == null ? "—" : `${compass16(direction)} (${direction.toFixed(0)}°)`} />
      <Line label="Sensor" value={status.reporting ? "Wind sensor reporting" : age != null && age > 5 ? `last reading ${age} min ago` : "not reporting"} />
      <Line label="Direction" value={status.steady == null ? "—" : status.steady ? "Direction steady" : "Direction variable"} />
      <Line label="10-minute average" value={show(mean(recent), " km/h")} />
      <Line label="10-minute highest" value={show(highest, " km/h")} />
      <div className="flex gap-2 font-mono text-[11px]">
        {(["today", "week"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)}
            className={`px-2 py-1 rounded border border-border-line ${period === key ? "text-white bg-card-bg-subtle" : "text-on-surface-variant"}`}>
            {key === "today" ? "Today" : "Last 7 days"}
          </button>
        ))}
      </div>
      {rows === null ? (
        <p className="text-sm text-on-surface-variant">Loading…</p>
      ) : rose.count === 0 ? (
        <p className="text-sm text-on-surface-variant">{history.failed && period === "week" ? "Couldn’t load the last 7 days" : "No wind readings in this period"}</p>
      ) : (
        <>
          <EChart option={buildWindRoseOption(rose.petals, COMPASS_16)} label="Wind rose" height={260} />
          <SeriesLegend items={WIND_BIN_LABELS.map((label, i) => ({ label: `${label} km/h`, color: WIND_BIN_COLORS[i] }))} />
          <Line label="Calm" value={`${rose.calm.toFixed(0)} %`} />
          <Line label="Prevailing" value={rose.prevailing ?? "—"} />
          <Line label={period === "week" ? "Highest hourly speed" : "Highest speed"} value={show(top, " km/h")} />
          <Line label="Readings" value={rose.count} />
          <p className="font-mono text-[11px] text-on-surface-variant">
            Each petal shows how often the wind blew from that direction; calm = under 1 km/h
            {period === "week" && "; based on hourly averages, so brief gusts are smoothed out"}.
          </p>
        </>
      )}
    </Card>
  );
}

function LastWeek({ data }: { data: LiveData }) {
  const rows = todayRows(data);
  const days = weekDays(data).map((d) => {
    const live = d.today ? tempHighLow(rows) : null;
    return {
      ...d,
      high: live?.high ?? d.row?.maxTemp24h ?? d.row?.airTempMax ?? null,
      low: live?.low ?? d.row?.minTemp24h ?? d.row?.airTempMin ?? null,
      mm: d.today ? rainTotals(rows).average : (d.row?.minAvgRain_mm ?? null),
    };
  });
  const highs = days.flatMap((d) => (d.high == null ? [] : [d.high]));
  const lows = days.flatMap((d) => (d.low == null ? [] : [d.low]));
  const rain = days.flatMap((d) => (d.mm == null ? [] : [d.mm]));
  return (
    <Card title="Last 7 Days (Observed)">
      {days.map((d) => (
        <Line key={d.start} label={`${weekday(d.start)} ${formatCatDate(d.start)}${d.today ? " · Today (partial)" : ""}`}
          value={d.high == null && d.mm == null ? "no data" : `${show(d.high)} / ${show(d.low)} °C · ${show(d.mm)} mm`} />
      ))}
      <Line label="Hottest" value={show(highs.length ? Math.max(...highs) : null, " °C")} />
      <Line label="Coolest" value={show(lows.length ? Math.min(...lows) : null, " °C")} />
      <Line label="Rain 7 days" value={show(rain.length ? rain.reduce((a, b) => a + b, 0) : null, " mm")} />
    </Card>
  );
}

export function SidePanels({ data }: { data: LiveData }) {
  return (
    <div className="space-y-8">
      <Agreement data={data} />
      <Wind data={data} />
      <LastWeek data={data} />
    </div>
  );
}
