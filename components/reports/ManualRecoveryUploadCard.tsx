"use client";

import { useRef, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import {
  MAX_UPLOAD_BYTES,
  parseUploadFile,
  summarizeUpload,
  type ParsedUpload,
  type UploadSummary,
} from "@/lib/manualUpload";
import { formatCatDateTime } from "@/lib/stationDay";
import type { Station } from "@/lib/types";
import StationScopeSelect from "./StationScopeSelect";

interface ManualRecoveryUploadCardProps {
  stations: Station[];
  defaultStationId: string;
}

interface SessionUpload extends UploadSummary {
  id: number;
  time: number;
  stationName: string;
  fileName: string;
}

const COLUMNS = ["Time (CAT)", "Station", "File", "Rows read", "New", "Already stored", "Not stored", "Result"];

/**
 * SD-card recovery (POST /telemetry/{station_id}/upload). The file is checked
 * in the browser first, then sent unchanged. The server enforces who may upload
 * to which station. The table is only kept while this page is open.
 */
export default function ManualRecoveryUploadCard({ stations, defaultStationId }: ManualRecoveryUploadCardProps) {
  const [picked, setPicked] = useState(defaultStationId);
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedUpload | null>(null);
  const [result, setResult] = useState<UploadSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploads, setUploads] = useState<SessionUpload[]>([]);
  // So a slow read of an earlier file can't replace a later choice.
  const latestPick = useRef(0);

  const stationId = stations.some((s) => s.id === picked) ? picked : defaultStationId;

  async function loadFile(next: File) {
    if (isUploading) return;
    const pick = ++latestPick.current;
    setFile(null);
    setParsed(null);
    setResult(null);
    setError(null);
    if (!/\.(csv|txt)$/i.test(next.name)) {
      setError("Choose a .csv or .txt file.");
      return;
    }
    if (next.size > MAX_UPLOAD_BYTES) {
      setError("This file is larger than 25 MB.");
      return;
    }
    try {
      const checked = parseUploadFile(await next.text());
      if (pick !== latestPick.current) return;
      setFile(next);
      setParsed(checked);
    } catch {
      if (pick === latestPick.current) setError("Couldn't read this file.");
    }
  }

  async function handleUpload() {
    if (!file || !parsed || parsed.problems.length > 0 || !stationId) return;
    setIsUploading(true);
    setError(null);
    setResult(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await apiFetch<{ rows_received: number; rows_inserted: number; rows_duplicate: number }>(
        `/telemetry/${stationId}/upload`,
        { method: "POST", body: formData }
      );
      const summary = summarizeUpload(response.rows_received, response.rows_inserted, response.rows_duplicate);
      setResult(summary);
      setUploads((prev) => [
        {
          ...summary,
          id: prev.length + 1,
          time: Date.now(),
          stationName: stations.find((s) => s.id === stationId)?.name ?? stationId,
          fileName: file.name,
        },
        ...prev,
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server to upload this file. Please try again.");
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="bg-card-bg rounded-2xl border border-border-line p-5 shadow-md space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-secondary/10 text-secondary flex items-center justify-center flex-shrink-0">
            <span className="material-symbols-outlined text-[20px]">sd_card</span>
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">Offline Data Recovery (SD Card)</h2>
            <p className="text-xs text-on-surface-variant">Add readings from a station’s SD card after a network outage.</p>
          </div>
        </div>
        <div className="font-mono text-xs">
          <p className="text-on-surface-variant mb-1 text-[11px] uppercase">Station</p>
          <StationScopeSelect
            stations={stations}
            value={stationId}
            onChange={(v) => {
              if (!v) return;
              setPicked(v);
              setResult(null);
              setError(null);
            }}
            allowAllStations={false}
            disabled={isUploading}
          />
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) loadFile(dropped);
        }}
        className={`border-2 border-dashed rounded-xl p-8 flex flex-col items-center gap-3 text-center transition-colors ${
          isDragOver ? "border-cyan-400 bg-cyan-500/5" : "border-border-line bg-[#080c14]"
        }`}
      >
        <span className="material-symbols-outlined text-[28px] text-primary-container">upload_file</span>
        <div>
          <p className="text-sm font-bold text-white">Drop a .csv or .txt file here (up to 25 MB)</p>
          <p className="text-xs text-on-surface-variant mt-0.5">
            It needs a “timestamp” column and at least one measurement column.
          </p>
        </div>
        <label className="px-3 py-2 rounded-lg bg-card-bg-subtle hover:bg-slate-700 text-slate-200 font-mono text-xs cursor-pointer border border-border-line focus-within:border-cyan-400">
          Browse files
          <input
            type="file"
            accept=".csv,.txt"
            disabled={isUploading}
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.target.value = ""; // so the same file can be chosen again
              if (chosen) loadFile(chosen);
            }}
            className="sr-only"
          />
        </label>
      </div>

      {file && parsed && (
        <div className="text-xs font-mono bg-[#080c14] border border-border-line rounded-lg p-3 space-y-1">
          <p className="text-slate-300">
            <span className="font-semibold text-white">{file.name}</span> — {parsed.rowCount} row{parsed.rowCount === 1 ? "" : "s"}
          </p>
          <p className="text-on-surface-variant break-words">Columns: {parsed.headers.join(", ") || "—"}</p>
          <p className="text-on-surface-variant">Period: {parsed.period ?? "—"}</p>
          {parsed.problems.map((problem) => (
            <p key={problem} className="text-error">{problem}</p>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="text-xs font-mono text-error bg-error/10 border border-error/20 rounded-lg p-3">{error}</div>
      )}

      {result && (
        <div
          role="status"
          className={`text-xs font-mono rounded-lg p-3 border ${
            result.notStored === 0 ? "bg-success/10 border-success/20 text-success" : "bg-amber-400/10 border-amber-400/30 text-amber-300"
          }`}
        >
          {result.message}
        </div>
      )}

      <button
        type="button"
        onClick={handleUpload}
        disabled={!file || !parsed || parsed.problems.length > 0 || isUploading || !stationId}
        className="px-4 py-2.5 rounded-lg bg-primary-container hover:bg-primary text-slate-950 font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {isUploading ? "Uploading…" : "Upload"}
      </button>

      <div>
        <p className="font-mono text-[11px] text-on-surface-variant uppercase mb-2">
          Uploads this session (cleared when you leave this page)
        </p>
        <div className="overflow-x-auto rounded-lg border border-border-line">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-[#080c14] text-on-surface-variant uppercase text-[10px]">
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c} className="px-3 py-2.5">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-line text-slate-300">
              {uploads.length === 0 ? (
                <tr>
                  <td colSpan={COLUMNS.length} className="px-3 py-4 text-center text-on-surface-variant">No uploads yet.</td>
                </tr>
              ) : (
                uploads.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3 py-2.5 whitespace-nowrap">{formatCatDateTime(u.time)}</td>
                    <td className="px-3 py-2.5 text-white font-semibold">{u.stationName}</td>
                    <td className="px-3 py-2.5">{u.fileName}</td>
                    <td className="px-3 py-2.5">{u.received}</td>
                    <td className="px-3 py-2.5">{u.inserted}</td>
                    <td className="px-3 py-2.5">{u.duplicate}</td>
                    <td className="px-3 py-2.5">{u.notStored}</td>
                    <td className={`px-3 py-2.5 ${u.notStored === 0 ? "text-success" : "text-amber-300"}`}>{u.message}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
