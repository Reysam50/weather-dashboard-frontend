"use client";

import { useEffect, useMemo, useState } from "react";
import { useStationContext } from "@/lib/StationContext";
import { useHydrated } from "@/lib/useHydrated";
import { useCompareData } from "@/lib/useCompareData";
import { getStationHardware } from "@/lib/stationHardware";
import {
  assignStationColors,
  buildFindings,
  buildMatrixRows,
  buildDailyAggregate,
  fieldSeries,
} from "@/lib/compareData";
import CompareLoading from "./loading";
import StationSummaryCards from "@/components/compare/StationSummaryCards";
import FindingsRibbon from "@/components/compare/FindingsRibbon";
import MultiStationTrendChart from "@/components/compare/MultiStationTrendChart";
import ComparisonMatrixTable from "@/components/compare/ComparisonMatrixTable";
import AddStationModal, { MAX_COMPARE_STATIONS } from "@/components/compare/AddStationModal";

type RangeTab = "today" | "7d" | "30d" | "custom";

/**
 * Station Compare — rebuilt to match
 * multi_station_comparison_correlation_redesigned. This screen didn't
 * exist as a real route before (the old dashboard had an inline "Compare
 * Stations" toggle mode, removed when the Live Telemetry screen became
 * the fixed redesign layout) — components/dashboard/CompareStationsPanel,
 * CompareMetricsPanel, ComparisonChart, and ComparisonTable were orphaned
 * by that change and have since been removed; this screen's charts use the
 * same custom-SVG approach as the Live Telemetry screen.
 *
 * All data comes from GET /stations/compare via lib/useCompareData.ts:
 * the last 24h at hourly resolution for every chart and the analytics
 * matrix, plus daily-resolution rows for the hero temperature chart when a
 * multi-day tab is selected. "Past 7 Days"/"Past 30 Days"/"Custom" only
 * re-scope that hero chart — the secondary charts and matrix stay on
 * "Today" hourly detail in every tab, labeled as such.
 */
export default function ComparePage() {
  const { stations } = useStationContext();

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    stations.slice(0, MAX_COMPARE_STATIONS).map((s) => s.id)
  );
  // Stations arrive asynchronously from GET /stations, so the initial
  // default selection above is usually empty — fill it in once they load,
  // but only if the user hasn't picked anything themselves yet.
  useEffect(() => {
    setSelectedIds((prev) => (prev.length === 0 ? stations.slice(0, MAX_COMPARE_STATIONS).map((s) => s.id) : prev));
  }, [stations]);
  const [rangeTab, setRangeTab] = useState<RangeTab>("today");
  const [customDays, setCustomDays] = useState(14);
  const [isAdding, setIsAdding] = useState(false);

  const selectedStations = useMemo(
    () => stations.filter((s) => selectedIds.includes(s.id)),
    [stations, selectedIds]
  );
  const colors = useMemo(() => assignStationColors(selectedStations), [selectedStations]);
  const hydrated = useHydrated();

  const heroDays = rangeTab === "7d" ? 7 : rangeTab === "30d" ? 30 : rangeTab === "custom" ? customDays : null;
  const { hourly, daily, status, errorMessage, refetch } = useCompareData(selectedIds, heroDays);

  // buildFindings computes offline-duration text from Date.now(), which
  // would otherwise mismatch between server render and client hydration
  // (see lib/useHydrated.ts) — hold off until mounted.
  const findings = useMemo(
    () => (hydrated ? buildFindings(selectedStations, hourly) : []),
    [selectedStations, hourly, hydrated]
  );
  const matrixRows = useMemo(() => buildMatrixRows(selectedStations, hourly), [selectedStations, hourly]);
  const latestTemp = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const s of selectedStations) {
      const temps = fieldSeries(hourly[s.id], "airTemp");
      out[s.id] = temps.length ? temps[temps.length - 1] : null;
    }
    return out;
  }, [selectedStations, hourly]);

  const onlineStations = selectedStations.filter((s) => s.status === "online");
  const offlineStations = selectedStations.filter((s) => s.status === "offline");
  const primary = onlineStations[0];

  // Full 24h series (00:00-23:00), not the old 8-point 06:00-13:00
  // window — that was the actual bug behind "not showing the 24hr time
  // frame": hourLabels/tempHistory/humidityHistory/pressureHistory only
  // ever covered 8 morning hours, regardless of what the "Today 24h" tab
  // label claimed.
  const fullDayHourLabels = primary
    ? (hourly[primary.id] ?? []).map((r) =>
        new Date(r.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
      )
    : [];

  const heroSeries = useMemo(() => {
    if (heroDays) {
      return selectedStations.map((s) => ({
        station: s,
        color: colors[s.id],
        values: buildDailyAggregate(daily[s.id]).avg,
      }));
    }
    return selectedStations.map((s) => ({
      station: s,
      color: colors[s.id],
      values: fieldSeries(hourly[s.id], "airTemp"),
    }));
  }, [selectedStations, colors, heroDays, hourly, daily]);

  const heroLabels = heroDays ? buildDailyAggregate(daily[selectedStations[0]?.id ?? ""]).labels : fullDayHourLabels;

  const humiditySeries = onlineStations.slice(0, 2).map((s) => ({
    station: s,
    color: colors[s.id],
    values: fieldSeries(hourly[s.id], "humidity"),
  }));
  const pressureSeries = onlineStations.slice(0, 2).map((s) => ({
    station: s,
    color: colors[s.id],
    values: fieldSeries(hourly[s.id], "pressure"),
  }));
  const rainSeries = onlineStations.slice(0, 2).map((s) => ({
    station: s,
    color: colors[s.id],
    values: fieldSeries(hourly[s.id], "rollAvgRain_mm"),
  }));
  const windSpeedSeries = onlineStations.slice(0, 2).map((s) => ({
    station: s,
    color: colors[s.id],
    values: fieldSeries(hourly[s.id], "windSpeedKmh"),
  }));
  const windDirectionSeries = onlineStations.slice(0, 2).map((s) => ({
    station: s,
    color: colors[s.id],
    values: fieldSeries(hourly[s.id], "windDirectionDeg"),
  }));

  function avgOf(values: number[]) {
    return values.length ? values.reduce((a, v) => a + v, 0) / values.length : 0;
  }

  const humidityDelta =
    humiditySeries.length === 2
      ? Number((avgOf(humiditySeries[0].values) - avgOf(humiditySeries[1].values)).toFixed(1))
      : 0;
  const pressureDelta =
    pressureSeries.length === 2
      ? Number((avgOf(pressureSeries[0].values) - avgOf(pressureSeries[1].values)).toFixed(1))
      : 0;
  const rainDelta =
    rainSeries.length === 2
      ? Number((avgOf(rainSeries[0].values) - avgOf(rainSeries[1].values)).toFixed(1))
      : 0;
  const windSpeedDelta =
    windSpeedSeries.length === 2
      ? Number((avgOf(windSpeedSeries[0].values) - avgOf(windSpeedSeries[1].values)).toFixed(1))
      : 0;

  function toggleStation(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : prev.length < MAX_COMPARE_STATIONS ? [...prev, id] : prev
    );
  }

  function handleExportHeroCsv() {
    const header = ["Label", ...selectedStations.map((s) => s.name)];
    const rows = heroLabels.map((label, i) => [label, ...heroSeries.map((s) => String(s.values[i] ?? ""))]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${v}"`).join(",")).join("\n");
    downloadCsv(csv, "station-comparison-temperature.csv");
  }

  function handleExportMatrixCsv() {
    const header = [
      "Parameter",
      ...onlineStations.flatMap((s) => [`${s.name} High`, `${s.name} Low`, `${s.name} Avg`]),
      ...offlineStations.map((s) => `${s.name} (est)`),
    ];
    const rows = matrixRows.map((row) => [
      `${row.label} (${row.unit})`,
      ...onlineStations.flatMap((s) => {
        const stat = row.perOnlineStation[s.id];
        return [String(stat?.high ?? ""), String(stat?.low ?? ""), String(stat?.avg ?? "")];
      }),
      ...offlineStations.map((s) => String(row.perOfflineStation[s.id] ?? "")),
    ]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${v}"`).join(",")).join("\n");
    downloadCsv(csv, "station-comparison-matrix.csv");
  }

  return (
    <div className="space-y-6">
      {/* Comparison grid HUD strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 rounded-2xl bg-card-bg border border-border-line font-mono text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5 text-primary-container font-semibold">
            <span className="material-symbols-outlined text-[16px]">grid_view</span>
            STATION COMPARISON GRID
          </span>
        </div>

      </div>

      {/* Title + control ribbon */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mt-1">
            <h1 className="text-2xl font-bold text-white tracking-tight">Multi-Station Synchronized Analysis</h1>
          </div>
          <p className="text-sm text-on-surface-variant mt-1 max-w-2xl">
            Real-time synchronized telemetry and topographic comparison
            selected Weather Station (AWS) network.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-card-bg border border-border-line rounded-xl p-1 font-mono text-xs">
            {(
              [
                ["today", "Today 24h"],
                ["7d", "Past 7 Days"],
                ["30d", "Past 30 Days"],
                ["custom", "Custom"],
              ] as [RangeTab, string][]
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setRangeTab(tab)}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  rangeTab === tab ? "bg-cyan-500/20 text-primary-container font-semibold" : "text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {rangeTab === "custom" && (
            <div className="flex items-center gap-1.5 bg-card-bg border border-border-line rounded-xl px-2.5 py-1.5 font-mono text-xs text-slate-300">
              <span>Last</span>
              <input
                type="number"
                min={2}
                max={90}
                value={customDays}
                onChange={(e) => setCustomDays(Math.min(90, Math.max(2, Number(e.target.value) || 2)))}
                className="w-12 bg-transparent text-center focus:outline-none text-primary-container font-bold"
              />
              <span>days</span>
            </div>
          )}
          <button
            type="button"
            onClick={handleExportHeroCsv}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-card-bg-subtle hover:bg-slate-700 text-white font-mono text-xs transition-colors border border-border-line"
          >
            <span className="material-symbols-outlined text-[16px]">file_download</span>
            Export CSV
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setIsAdding(true)}
        disabled={selectedIds.length >= MAX_COMPARE_STATIONS}
        className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-slate-950 font-bold text-sm shadow-md transition-all disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <span className="material-symbols-outlined text-[18px]">add_circle</span>
        + Add Station
      </button>

      <StationSummaryCards
        stations={selectedStations}
        colors={colors}
        latestTemp={latestTemp}
        onRemove={toggleStation}
      />


      {selectedStations.length === 0 ? (
        <div className="bg-card-bg rounded-2xl border border-border-line p-10 text-center text-on-surface-variant">
          No stations selected — add one above to start comparing.
        </div>
      ) : status === "loading" ? (
        <CompareLoading />
      ) : status === "error" ? (
        <div className="bg-card-bg rounded-2xl border border-border-line p-10 text-center space-y-3">
          <span className="material-symbols-outlined text-[32px] text-rose-400">cloud_off</span>
          <p className="text-white font-semibold">Couldn&apos;t load comparison data</p>
          <p className="text-sm text-slate-400">{errorMessage}</p>
          <button
            type="button"
            onClick={refetch}
            className="px-4 py-2 rounded-lg bg-primary-container text-slate-950 font-bold text-sm hover:bg-primary transition-colors"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <MultiStationTrendChart
            title={`Air Temperature (°C)${heroDays ? ` (${heroDays}d)` : ""}`}
            subtitle={
              ``
            }
            series={heroSeries}
            unit="°C"
            hourLabels={heroLabels}
            showArea
            showPeakAnnotation={!heroDays}
          />

          {!heroDays && humiditySeries.length > 0 && pressureSeries.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <MultiStationTrendChart
                title="Relative Humidity (%)"
                subtitle=""
                series={humiditySeries}
                unit="%"
                hourLabels={fullDayHourLabels}
                height={200}
                deltaBadge={
                  humiditySeries.length === 2
                    ? { text: `Δ ${humidityDelta >= 0 ? "+" : ""}${humidityDelta}% Offset`, colorClass: "text-secondary" }
                    : undefined
                }
              />
              <MultiStationTrendChart
                title="Pressure (hPa)"
                subtitle=""
                series={pressureSeries}
                unit=" hPa"
                hourLabels={fullDayHourLabels}
                height={200}
                deltaBadge={
                  pressureSeries.length === 2
                    ? { text: `Δ ${pressureDelta >= 0 ? "+" : ""}${pressureDelta} hPa Differential`, colorClass: "text-primary-container" }
                    : undefined
                }
              />
              <MultiStationTrendChart
                title="Rainfall (mm)"
                subtitle=""
                series={rainSeries}
                unit=" mm"
                hourLabels={fullDayHourLabels}
                height={200}
                showArea
                deltaBadge={
                  rainSeries.length === 2
                    ? { text: `Δ ${rainDelta >= 0 ? "+" : ""}${rainDelta} mm Offset`, colorClass: "text-secondary" }
                    : undefined
                }
              />
              <MultiStationTrendChart
                title="Wind Speed (km/h)"
                subtitle=""
                series={windSpeedSeries}
                unit=" km/h"
                hourLabels={fullDayHourLabels}
                height={200}
                deltaBadge={
                  windSpeedSeries.length === 2
                    ? { text: `Δ ${windSpeedDelta >= 0 ? "+" : ""}${windSpeedDelta} km/h Offset`, colorClass: "text-primary-container" }
                    : undefined
                }
              />
            </div>
          )}

          {!heroDays && windDirectionSeries.length > 0 && (
            <MultiStationTrendChart
              title="Wind Direction (°)"
              subtitle=""
              series={windDirectionSeries}
              unit="°"
              hourLabels={fullDayHourLabels}
              height={200}
            />
          )}

          <ComparisonMatrixTable
            stations={selectedStations}
            colors={colors}
            rows={matrixRows}
            rangeLabel="Today"
            onExportXls={handleExportMatrixCsv}
          />
        </>
      )}

      {isAdding && (
        <AddStationModal
          allStations={stations}
          selectedIds={selectedIds}
          onToggle={toggleStation}
          onClose={() => setIsAdding(false)}
        />
      )}
    </div>
  );
}

function downloadCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}