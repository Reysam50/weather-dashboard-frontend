"use client";

import { useState } from "react";
import { apiDownload, ApiError } from "@/lib/api";
import { downloadBlob } from "@/lib/csv";
import { formatBytes, FORMAT_ICONS, FORMAT_LABELS, FORMAT_STYLES } from "@/lib/reportsDisplay";
import { formatCatDateTime } from "@/lib/stationDay";
import type { GeneratedReport, ReportFormat, Station } from "@/lib/types";

interface GeneratedReportsCardProps {
  reports: GeneratedReport[];
  stations: Station[];
  onError: (message: string) => void;
}

const CONTROL = "bg-[#080c14] border border-border-line rounded-lg py-1.5 text-white focus:outline-none focus:border-cyan-400";

/** Saved report files (GET /reports/generated and …/{id}/download). */
export default function GeneratedReportsCard({ reports, stations, onError }: GeneratedReportsCardProps) {
  const [query, setQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<"all" | ReportFormat>("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  function stationName(id: string | null) {
    if (id === null) return "All stations";
    return stations.find((s) => s.id === id)?.name ?? "Unknown station";
  }

  const q = query.trim().toLowerCase();
  const filtered = reports.filter(
    (r) =>
      (formatFilter === "all" || r.format === formatFilter) &&
      (!q || r.fileName.toLowerCase().includes(q) || stationName(r.stationId).toLowerCase().includes(q))
  );

  async function download(report: GeneratedReport) {
    setBusyId(report.id);
    try {
      const file = await apiDownload(`/reports/generated/${report.id}/download`, report.fileName);
      downloadBlob(file.filename, file.blob);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Couldn't reach the server to download the report.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="bg-card-bg rounded-2xl border border-border-line overflow-hidden shadow-md">
      <div className="p-5 flex flex-wrap items-center justify-between gap-3 border-b border-border-line">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-primary-container/10 text-primary-container flex items-center justify-center flex-shrink-0">
            <span className="material-symbols-outlined text-[20px]">folder_open</span>
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">Saved Reports ({reports.length})</h2>
            <p className="text-xs text-on-surface-variant">Files made by your scheduled tasks.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <input
            type="search"
            aria-label="Filter by station or file name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Station or file name…"
            className={`${CONTROL} px-3 w-56 placeholder:text-slate-500`}
          />
          <select
            aria-label="Filter by file format"
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value as typeof formatFilter)}
            className={`${CONTROL} px-2.5`}
          >
            <option value="all">All formats</option>
            {(Object.keys(FORMAT_LABELS) as ReportFormat[]).map((f) => (
              <option key={f} value={f}>
                {FORMAT_LABELS[f]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono text-xs">
          <thead className="bg-[#080c14] text-on-surface-variant uppercase text-[10px] tracking-wider">
            <tr>
              <th className="px-4 py-3">File name</th>
              <th className="px-4 py-3">Station</th>
              <th className="px-4 py-3">Size</th>
              <th className="px-4 py-3">Created (CAT)</th>
              <th className="px-4 py-3">File Format</th>
              <th className="px-4 py-3 text-right">Download</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-line text-slate-300">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-on-surface-variant">
                  {reports.length === 0 ? "No saved reports yet. They appear here after a scheduled task runs." : "No files match your filters."}
                </td>
              </tr>
            ) : (
              filtered.map((report) => (
                <tr key={report.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2 text-white font-semibold">
                      <span className="material-symbols-outlined text-[16px]">{FORMAT_ICONS[report.format]}</span>
                      {report.fileName}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-on-surface-variant">{stationName(report.stationId)}</td>
                  <td className="px-4 py-3 text-on-surface-variant">{formatBytes(report.sizeBytes)}</td>
                  <td className="px-4 py-3 text-on-surface-variant">{formatCatDateTime(report.generatedAt)}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${FORMAT_STYLES[report.format]}`}>
                      {report.format}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => download(report)}
                      disabled={busyId === report.id}
                      className="px-2.5 py-1 rounded bg-primary-container/20 hover:bg-primary-container/30 text-primary-container font-semibold transition-colors disabled:opacity-40"
                    >
                      {busyId === report.id ? "Downloading…" : "Download"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
