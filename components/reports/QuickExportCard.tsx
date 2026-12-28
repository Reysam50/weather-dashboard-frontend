"use client";

import { useState } from "react";
import { useAdminSettings } from "@/lib/AdminSettingsContext";
import { apiDownload, ApiError } from "@/lib/api";
import { downloadBlob } from "@/lib/csv";
import { exportWindow, FORMAT_LABELS, type ExportPreset } from "@/lib/reportsDisplay";
import { todayCatISODate } from "@/lib/stationDay";
import type { ReportFormat, Station } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import StationScopeSelect from "./StationScopeSelect";

interface QuickExportCardProps {
  stations: Station[];
  defaultStationId: string;
}

const MEASUREMENTS = [
  { id: "airTemp", label: "Air temperature" },
  { id: "humidity", label: "Relative humidity" },
  { id: "pressure", label: "Pressure" },
  { id: "minAvgRain_mm", label: "Rainfall (average of both gauges)" },
  { id: "minRainRaw", label: "Rainfall (Gauge 1 and Gauge 2, separately)" },
  { id: "windVector", label: "Wind speed and direction" },
];

const PRESETS: { id: ExportPreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7d", label: "Last 7 days" },
  { id: "month", label: "This month" },
  { id: "custom", label: "Custom" },
];

const INPUT =
  "w-full bg-[#080c14] border border-border-line rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-cyan-400";

/**
 * One-off data export for one station, in whole station days
 * (GET /telemetry/{id}/export).
 */
export default function QuickExportCard({ stations, defaultStationId }: QuickExportCardProps) {
  const { settings } = useAdminSettings();
  const now = useNow(60_000);
  const [picked, setPicked] = useState(defaultStationId);
  const [preset, setPreset] = useState<ExportPreset>("today");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [format, setFormat] = useState<ReportFormat>("csv");
  const [selected, setSelected] = useState<string[]>(MEASUREMENTS.map((m) => m.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The station list may arrive after this card is first drawn.
  const stationId = stations.some((s) => s.id === picked) ? picked : defaultStationId;
  const maxDate = todayCatISODate(now);
  const range = exportWindow(preset, custom, now, settings.stationDayStart);
  const allSelected = selected.length === MEASUREMENTS.length;

  function setDate(field: "from" | "to", raw: string) {
    const value = raw > maxDate ? maxDate : raw;
    setCustom((prev) => {
      const next = { ...prev, [field]: value };
      // Keep to >= from: the field being edited wins.
      if (value && (!next.from || !next.to || next.from > next.to)) {
        next.from = value;
        next.to = value;
      }
      return next;
    });
  }

  function choosePreset(id: ExportPreset) {
    setPreset(id);
    setError(null);
    if (id === "custom" && !custom.from) setCustom({ from: maxDate, to: maxDate });
  }

  async function handleExport(e: React.FormEvent) {
    e.preventDefault();
    // Recomputed here so "up to now" means the moment of the click.
    const current = exportWindow(preset, custom, Date.now(), settings.stationDayStart);
    if (!current || !stationId || selected.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const query = new URLSearchParams({
        from: current.from,
        to: current.to,
        format,
        channels: selected.join(","),
        timeCat: "1",
      });
      const file = await apiDownload(`/telemetry/${stationId}/export?${query}`, `export.${format}`);
      downloadBlob(file.filename, file.blob);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-card-bg rounded-2xl p-5 border border-border-line shadow-md h-full flex flex-col gap-4">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-lg bg-primary-container/10 text-primary-container flex items-center justify-center flex-shrink-0">
          <span className="material-symbols-outlined text-[20px]">download</span>
        </div>
        <div>
          <h2 className="text-sm font-bold text-white">Quick Data Export</h2>
          <p className="text-xs text-on-surface-variant">Download one station’s readings.</p>
        </div>
      </div>

      <form onSubmit={handleExport} className="space-y-4 font-mono text-xs">
        <div>
          <p className="text-on-surface-variant uppercase text-[11px] mb-1.5">Station</p>
          <StationScopeSelect
            stations={stations}
            value={stationId}
            onChange={(v) => v && setPicked(v)}
            allowAllStations={false}
          />
        </div>

        <div>
          <p className="text-on-surface-variant uppercase text-[11px] mb-1.5">Period</p>
          <div className="flex flex-wrap gap-1 bg-[#080c14] p-1 rounded-lg border border-border-line mb-2">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={preset === p.id}
                onClick={() => choosePreset(p.id)}
                className={`flex-auto px-2 py-1.5 rounded transition-colors ${
                  preset === p.id ? "bg-cyan-500/20 text-primary-container font-semibold" : "text-slate-400 hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {preset === "custom" && (
            <div className="grid grid-cols-2 gap-2 mb-2">
              <label className="block text-on-surface-variant">
                From
                <input type="date" value={custom.from} max={maxDate} onChange={(e) => setDate("from", e.target.value)} className={INPUT} />
              </label>
              <label className="block text-on-surface-variant">
                To
                <input type="date" value={custom.to} max={maxDate} onChange={(e) => setDate("to", e.target.value)} className={INPUT} />
              </label>
            </div>
          )}
          <p className="text-[11px] text-on-surface-variant">
            {range ? range.text : "No data yet for these dates: that station day has not started."}
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-on-surface-variant uppercase text-[11px]">What to include</p>
            <button
              type="button"
              onClick={() => setSelected(allSelected ? [] : MEASUREMENTS.map((m) => m.id))}
              className="text-primary-container hover:text-primary text-[11px]"
            >
              {allSelected ? "Deselect all" : "Select all"}
            </button>
          </div>
          <div className="space-y-1.5 bg-[#080c14] border border-border-line rounded-lg p-3">
            {MEASUREMENTS.map((m) => (
              <label key={m.id} className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.includes(m.id)}
                  onChange={() =>
                    setSelected((prev) => (prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id]))
                  }
                  className="accent-cyan-400"
                />
                {m.label}
              </label>
            ))}
          </div>
        </div>

        <label className="block text-on-surface-variant uppercase text-[11px]">
          File format
          <select value={format} onChange={(e) => setFormat(e.target.value as ReportFormat)} className={`${INPUT} mt-1.5 text-xs normal-case`}>
            {(Object.keys(FORMAT_LABELS) as ReportFormat[]).map((f) => (
              <option key={f} value={f}>
                {FORMAT_LABELS[f]}
              </option>
            ))}
          </select>
        </label>

        {selected.length === 0 && <p className="text-secondary">Select at least one measurement</p>}
        {error && <p role="alert" className="text-error">{error}</p>}

        <button
          type="submit"
          disabled={busy || !range || !stationId || selected.length === 0}
          className="w-full py-2.5 rounded-lg bg-primary-container hover:bg-primary text-slate-950 font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <span className="material-symbols-outlined text-[16px]">download</span>
          {busy ? "Preparing…" : "Download"}
        </button>
      </form>
    </div>
  );
}
