"use client";

import { useMemo, useState } from "react";
import AddStationModal, { MAX_COMPARE_STATIONS } from "@/components/compare/AddStationModal";
import CompareChart, { type ChartKind } from "@/components/compare/CompareChart";
import ComparisonMatrixTable, { cell, summaryRows } from "@/components/compare/ComparisonMatrixTable";
import FindingsRibbon from "@/components/compare/FindingsRibbon";
import StationSummaryCards from "@/components/compare/StationSummaryCards";
import PageLoader from "@/components/layout/PageLoader";
import StationSwitchLoader from "@/components/layout/StationSwitchLoader";
import { useAdminSettings } from "@/lib/AdminSettingsContext";
import { useStationContext } from "@/lib/StationContext";
import {
  DETAIL_LABEL, PERIODS, findings, periodFor, summarise,
  type Basis, type PeriodKey, type StationSummary,
} from "@/lib/compareMetrics";
import { downloadText, toCatIso, toCsv } from "@/lib/csv";
import { COMPARE_COLORS } from "@/lib/definitions";
import { seaLevelPressure } from "@/lib/liveMetrics";
import { formatCatDateTime, todayCatISODate } from "@/lib/stationDay";
import type { Station } from "@/lib/types";
import { useCompareData } from "@/lib/useCompareData";
import { useNow } from "@/lib/useNow";

const GRID_CHARTS: ChartKind[] = ["humidity", "pressure", "rain", "wind", "direction"];
const box = "bg-card-bg rounded-2xl border border-border-line p-10 text-center text-on-surface-variant";

export default function ComparePage() {
  const { stations, status, error: stationError, refetch: refetchStations } = useStationContext();
  const { settings } = useAdminSettings();
  const now = useNow(60_000);
  const today = todayCatISODate(now);

  /** null = not touched yet, so the first stations are shown. An empty list stays empty. */
  const [picked, setPicked] = useState<string[] | null>(null);
  const [periodKey, setPeriodKey] = useState<PeriodKey>("today");
  const [custom, setCustom] = useState(() => ({
    from: todayCatISODate(Date.now() - 13 * 86_400_000),
    to: todayCatISODate(),
  }));
  const [basisChoice, setBasisChoice] = useState<Basis | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const selectedIds = (picked ?? stations.slice(0, MAX_COMPARE_STATIONS).map((s) => s.id))
    .filter((id) => stations.some((s) => s.id === id));
  const { period, error: periodError } = periodFor(periodKey, now, settings.stationDayStart, custom);
  const { load, key, error, refetch } = useCompareData(
    period && selectedIds.length ? { ...period, ids: selectedIds } : null,
  );

  // Everything below is drawn from the last completed load.
  const shown = (load?.query.ids ?? [])
    .map((id) => stations.find((s) => s.id === id))
    .filter((s): s is Station => !!s);
  const withElevation = shown.filter((s) => s.elevationM != null).length;
  const basis: Basis = !withElevation ? "station" : basisChoice ?? (withElevation === shown.length ? "sea" : "station");

  // Live status messages replace station objects often; rebuild only when something shown changes.
  const shownKey = shown.map((s) => `${s.id}:${s.name}:${s.elevationM}`).join("|");
  const { summaries, statements } = useMemo(() => {
    if (!load) return { summaries: [] as StationSummary[], statements: [] as string[] };
    const build = (b: Basis) =>
      shown.map((s, i) => summarise(s, COMPARE_COLORS[i], load.series[s.id] ?? [], load.query.detail, b));
    return { summaries: build(basis), statements: findings(build("sea")) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, shownKey, basis]);
  // Status on the cards stays live.
  const cards = summaries.map((s) => ({ ...s, station: shown.find((x) => x.id === s.station.id) ?? s.station }));

  const updating = !!load && !!key && load.key !== key && !error;
  const view = load?.query;

  function toggleStation(id: string) {
    setPicked(
      selectedIds.includes(id)
        ? selectedIds.filter((s) => s !== id)
        : selectedIds.length < MAX_COMPARE_STATIONS ? [...selectedIds, id] : selectedIds,
    );
  }

  function exportReadings() {
    if (!view) return;
    const round = (v: number | null) => (v == null ? null : Number(v.toFixed(2)));
    const rows = summaries.flatMap(({ station, rows }) =>
      rows.map((r) => [
        station.name, toCatIso(r.timestamp), DETAIL_LABEL[view.detail], r.airTemp, r.humidity, r.pressure,
        round(seaLevelPressure(r.pressure, r.airTemp, station.elevationM)),
        r.minAvgRain_mm, r.windSpeedKmh, r.windDirectionDeg,
      ]),
    );
    downloadText("station-comparison.csv", toCsv(
      ["Station", "Time (CAT)", "Detail", "Air temperature (°C)", "Humidity (%)", "Station pressure (hPa)",
        "Sea-level pressure (hPa)", "Rain (mm)", "Wind speed (km/h)", "Wind direction (°)"],
      rows,
    ));
  }

  function exportSummary() {
    const value = (v: number | null) => (v == null ? "" : cell(v));
    const header = ["Measurement", ...summaries.flatMap(({ station: s }) =>
      [`${s.name} highest`, `${s.name} lowest`, `${s.name} average`])];
    const rows = summaryRows(basis).map((row) => [
      row.label,
      ...summaries.flatMap((s) => [s[row.key].high, s[row.key].low, s[row.key].avg].map(value)),
    ]);
    rows.push(["Wind direction (prevailing)", ...summaries.flatMap((s) => ["", "", s.direction ?? ""])]);
    rows.push(["Rainfall total (mm)", ...summaries.flatMap((s) => ["", "", value(s.rainTotal)])]);
    downloadText("station-comparison-summary.csv", toCsv(header, rows));
  }

  if (status === "loading") return <PageLoader label="Loading comparison…" />;
  if (status === "error") {
    return (
      <div className={box}>
        <p>{stationError}</p>
        <button type="button" onClick={refetchStations} className="mt-3 underline">Try again</button>
      </div>
    );
  }

  const chart = (kind: ChartKind, height?: number) => (
    <CompareChart key={kind} kind={kind} summaries={summaries} period={view!} basis={basis} now={now} height={height}
      actions={kind === "pressure" && withElevation > 0 ? (
        <div className="flex rounded-lg border border-border-line overflow-hidden font-mono text-[11px]">
          {([["sea", "Sea level"], ["station", "Measured at station"]] as [Basis, string][]).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={basis === value} onClick={() => setBasisChoice(value)}
              className={`px-3 py-1 ${basis === value ? "bg-primary-container text-slate-950 font-bold" : "text-on-surface-variant"}`}>
              {label}
            </button>
          ))}
        </div>
      ) : undefined} />
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Compare Stations</h1>
          {period && (
            <p className="font-mono text-[11px] text-on-surface-variant mt-1">
              {formatCatDateTime(period.startMs)} to {formatCatDateTime(period.endMs - 60_000)} CAT. {DETAIL_LABEL[period.detail]}.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <div className="flex flex-wrap bg-card-bg border border-border-line rounded-xl p-1">
            {PERIODS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={periodKey === value} onClick={() => setPeriodKey(value)}
                className={`px-3 py-1.5 rounded-lg ${periodKey === value ? "bg-primary-container text-slate-950 font-bold" : "text-on-surface-variant"}`}>
                {label}
              </button>
            ))}
          </div>
          {periodKey === "custom" && (["from", "to"] as const).map((field) => (
            <label key={field} className="flex items-center gap-1.5 text-on-surface-variant">
              {field === "from" ? "From" : "To"}
              <input type="date" value={custom[field]} max={today}
                onChange={(e) => setCustom((c) => ({ ...c, [field]: e.target.value }))}
                className="bg-card-bg border border-border-line rounded-lg px-2 py-1.5 text-white [color-scheme:dark]" />
            </label>
          ))}
          <button type="button" onClick={() => setIsAdding(true)}
            className="px-3 py-2 rounded-xl bg-primary-container text-slate-950 font-bold">
            Add or remove stations
          </button>
          <button type="button" onClick={exportReadings} disabled={!summaries.length || updating || !selectedIds.length}
            className="px-3 py-2 rounded-xl bg-card-bg-subtle border border-border-line text-white disabled:opacity-40">
            Export CSV
          </button>
        </div>
      </div>

      {periodError && <p role="alert" className="text-sm text-error">{periodError}</p>}
      {error && (
        <p role="alert" className="text-sm text-error">
          Couldn&apos;t load the comparison: {error}{" "}
          <button type="button" onClick={refetch} className="underline">Try again</button>
        </p>
      )}

      {selectedIds.length === 0 ? (
        <div className={box}>No stations selected. Use “Add or remove stations” to start comparing.</div>
      ) : !load || !view ? (
        !error && !periodError && (
          <StationSwitchLoader
            stationName={`comparison for ${stations.filter((s) => selectedIds.includes(s.id)).map((s) => s.name).join(", ")}`} />
        )
      ) : (
        <div className="relative">
          {updating && (
            <span role="status" className="sticky top-2 z-10 block w-fit mx-auto px-3 py-1 rounded-full bg-card-bg-subtle border border-border-line font-mono text-[11px] text-white">
              Updating…
            </span>
          )}
          <div key={load.key} className={`space-y-6 animate-station-in ${updating || periodError ? "opacity-50" : ""}`}>
            <StationSummaryCards summaries={cards} onRemove={toggleStation} />
            {chart("temp", 320)}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">{GRID_CHARTS.map((kind) => chart(kind))}</div>
            <ComparisonMatrixTable summaries={summaries} basis={basis} onDownload={exportSummary} />
            <FindingsRibbon items={statements} />
          </div>
        </div>
      )}

      {isAdding && (
        <AddStationModal allStations={stations} selectedIds={selectedIds} onToggle={toggleStation}
          onClose={() => setIsAdding(false)} />
      )}
    </div>
  );
}
