"use client";

import { useState } from "react";
import { apiUrl } from "@/lib/api";
import { downloadBlob } from "@/lib/csv";
import { formatCatTime, formatStationDayLabel, stationDayStartForDate, todayCatISODate } from "@/lib/stationDay";
import type { StationReading } from "@/lib/types";
import type { LiveData } from "@/lib/useLiveTelemetry";

const COLUMNS: [string, (r: StationReading) => number | null, number][] = [
  ["Air Temp", (r) => r.airTemp, 1],
  ["BMP360", (r) => r.bmpTemp, 1],
  ["SHT31", (r) => r.shtTemp, 1],
  ["Humidity", (r) => r.humidity, 0],
  ["Pressure", (r) => r.pressure, 1],
  ["Rain (mm, 1 min)", (r) => r.minAvgRain_mm, 2],
  ["Wind (km/h)", (r) => r.windSpeedKmh, 1],
  ["Wind Dir", (r) => r.windDirectionDeg, 0],
];

/** (5, 12) -> 1 … 4 5 6 … 12 */
function pageList(current: number, total: number): (number | "…")[] {
  const keep = Array.from({ length: total }, (_, i) => i + 1).filter((p) => p === 1 || p === total || Math.abs(p - current) <= 1);
  return keep.flatMap((p, i) => (i > 0 && p - keep[i - 1] > 1 ? ["…" as const, p] : [p]));
}

export default function RecentReadings({ data, stationName, dayStart }: { data: LiveData; stationName: string; dayStart: string }) {
  const [search, setSearch] = useState("");
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);
  const [date, setDate] = useState("");
  const [exportError, setExportError] = useState("");
  const [busy, setBusy] = useState(false);
  const start = data.today.dayStartMs;
  const maxDate = todayCatISODate(start);
  const exportDate = date || maxDate;

  const all = data.today.minute
    .filter((r) => Date.parse(r.timestamp) >= start)
    .reverse()
    .map((r) => ({
      time: Date.parse(r.timestamp),
      cells: [formatCatTime(r.timestamp), ...COLUMNS.map(([, pick, digits]) => pick(r)?.toFixed(digits) ?? "—")],
    }));
  const query = search.trim().toLowerCase();
  const found = query ? all.filter((row) => row.cells.some((c) => c.toLowerCase().includes(query))) : all;
  const pages = Math.max(1, Math.ceil(found.length / size));
  const current = Math.min(page, pages);
  const first = (current - 1) * size;

  async function exportDay() {
    setBusy(true);
    setExportError("");
    try {
      const from = stationDayStartForDate(exportDate, dayStart).getTime();
      const params = new URLSearchParams({
        from: new Date(from).toISOString(), to: new Date(from + 86_399_000).toISOString(), format: "csv", timeCat: "1",
      });
      const res = await fetch(apiUrl(`/telemetry/${data.stationId}/export?${params}`), { credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setExportError(body?.error?.message ?? `Export failed (${res.status})`);
        return;
      }
      downloadBlob(`${stationName}_station-day_${exportDate}.csv`, await res.blob());
    } catch {
      setExportError("Could not reach the server. Check your network and try again.");
    } finally {
      setBusy(false);
    }
  }

  const control = "input-dark rounded-lg px-3 py-1.5 text-sm text-white";
  const button = "px-3 py-1 rounded border border-border-line disabled:opacity-40";
  return (
    <section className="rounded-2xl bg-card-bg border border-border-line p-5 space-y-3">
      <div>
        <h2 className="font-semibold text-white">Recent Readings (1-minute intervals)</h2>
        <p className="font-mono text-[11px] text-on-surface-variant">Station day {formatStationDayLabel(new Date(start))} · newest first · times in CAT</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={control} placeholder="Search time or value" aria-label="Search readings" value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className={control} aria-label="Rows per page" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}>
          {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} rows</option>)}
        </select>
        <span className="grow" />
        <input type="date" className={control} aria-label="Station day to export" value={exportDate} max={maxDate} onChange={(e) => setDate(e.target.value)} />
        <button type="button" className={`${button} text-white text-sm`} disabled={busy} onClick={exportDay}>{busy ? "Exporting…" : "Export CSV"}</button>
      </div>
      {exportError && <p role="alert" className="text-sm text-error">{exportError}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-center data-value">
          <thead className="font-mono text-[11px] text-on-surface-variant">
            <tr>{["Time (CAT)", ...COLUMNS.map((c) => c[0])].map((h) => <th key={h} className="px-3 py-2 text-center">{h}</th>)}</tr>
          </thead>
          <tbody className="text-slate-300">
            {found.slice(first, first + size).map((row) => (
              <tr key={row.time} className="border-t border-border-line">
                {row.cells.map((cell, i) => (
                  <td key={i} className="px-3 py-2 whitespace-nowrap">
                    {cell}
                    {i === 0 && row.time === all[0].time && Date.now() - row.time < 120_000 && (
                      <span className="ml-2 text-[10px] font-bold text-emerald-400">LIVE</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-on-surface-variant">
        <span>{found.length ? `Showing ${first + 1}–${Math.min(first + size, found.length)} of ${found.length} readings since ${formatCatTime(start)}` : "No readings to show"}</span>
        <div className="flex gap-1">
          <button type="button" className={button} disabled={current === 1} onClick={() => setPage(current - 1)}>Prev</button>
          {pageList(current, pages).map((p, i) =>
            p === "…" ? <span key={`gap-${i}`} className="px-1">…</span> : (
              <button type="button" key={p} aria-current={p === current ? "page" : undefined} onClick={() => setPage(p)}
                className={`${button} ${p === current ? "bg-primary-container text-slate-950" : ""}`}>{p}</button>
            ),
          )}
          <button type="button" className={button} disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
        </div>
      </div>
    </section>
  );
}
