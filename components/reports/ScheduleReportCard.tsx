"use client";

import { useState } from "react";
import { COVERAGE_LABELS, FORMAT_LABELS, FORMAT_STYLES, FREQUENCY_LABELS, scheduleConflict } from "@/lib/reportsDisplay";
import { formatCatDateTime } from "@/lib/stationDay";
import type { ReportFormat, ReportFrequency, ReportSchedule, Station } from "@/lib/types";
import StationScopeSelect from "./StationScopeSelect";

interface ScheduleReportCardProps {
  stations: Station[];
  schedules: ReportSchedule[];
  allowAllStations: boolean;
  defaultStationId: string;
  onCreateSchedule: (input: {
    stationId: string | null;
    frequency: ReportFrequency;
    format: ReportFormat;
  }) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
}

const SELECT =
  "bg-[#0e1320] border border-border-line rounded-lg px-3 py-2 text-white focus:outline-none focus:border-cyan-400";

/**
 * Scheduled reports. "All stations" is Administrator/Technical Team only; the
 * page passes allowAllStations=false and only the assigned station(s) to a
 * Station Operator.
 */
export default function ScheduleReportCard({
  stations,
  schedules,
  allowAllStations,
  defaultStationId,
  onCreateSchedule,
  onDeleteSchedule,
}: ScheduleReportCardProps) {
  const [picked, setPicked] = useState<string | null>(defaultStationId);
  const [frequency, setFrequency] = useState<ReportFrequency>("daily");
  const [format, setFormat] = useState<ReportFormat>("csv");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const stationId =
    (picked === null && allowAllStations) || stations.some((s) => s.id === picked) ? picked : defaultStationId;
  const conflict = scheduleConflict(schedules, stationId, frequency, format);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (conflict.duplicate || stationId === "") return;
    setBusy(true);
    await onCreateSchedule({ stationId, frequency, format });
    setBusy(false);
  }

  function stationName(id: string | null) {
    if (id === null) return "All stations";
    return stations.find((s) => s.id === id)?.name ?? "Unknown station";
  }

  return (
    <div className="bg-card-bg rounded-2xl p-5 border border-border-line shadow-md h-full flex flex-col gap-4">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-lg bg-secondary/10 text-secondary flex items-center justify-center flex-shrink-0">
          <span className="material-symbols-outlined text-[20px]">schedule</span>
        </div>
        <div>
          <h2 className="text-sm font-bold text-white">Scheduled Tasks</h2>
          <p className="text-xs text-on-surface-variant">Reports made automatically and kept under Saved Reports.</p>
        </div>
      </div>

      <div className="p-3 rounded-xl bg-[#080c14] border border-border-line font-mono text-xs">
        <p className="text-[11px] text-on-surface-variant uppercase mb-2">New schedule</p>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <StationScopeSelect stations={stations} value={stationId} onChange={setPicked} allowAllStations={allowAllStations} />
          <select aria-label="How often" value={frequency} onChange={(e) => setFrequency(e.target.value as ReportFrequency)} className={SELECT}>
            {(Object.keys(FREQUENCY_LABELS) as ReportFrequency[]).map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABELS[f]}
              </option>
            ))}
          </select>
          <select aria-label="File format" value={format} onChange={(e) => setFormat(e.target.value as ReportFormat)} className={SELECT}>
            {(Object.keys(FORMAT_LABELS) as ReportFormat[]).map((f) => (
              <option key={f} value={f}>
                {FORMAT_LABELS[f]}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy || conflict.duplicate || stationId === ""}
            className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-primary-container hover:bg-primary text-slate-950 font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[16px]">add_circle</span>
            Schedule
          </button>
        </form>
        {conflict.hint && <p className="mt-2 text-[11px] text-secondary">{conflict.hint}</p>}
      </div>

      <div>
        <p className="mb-2 font-mono text-[11px] text-on-surface-variant uppercase">Active Schedules ({schedules.length})</p>
        {schedules.length === 0 ? (
          <p className="py-4 text-sm text-on-surface-variant text-center">No scheduled reports yet.</p>
        ) : (
          <div className="divide-y divide-border-line border-t border-border-line font-mono text-xs">
            {schedules.map((schedule) => (
              <div key={schedule.id} className="flex flex-wrap items-center justify-between py-3 gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white truncate">{stationName(schedule.stationId)}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${FORMAT_STYLES[schedule.format]}`}>
                      {schedule.format}
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant">{COVERAGE_LABELS[schedule.frequency]}</p>
                  <p className="text-[11px] text-on-surface-variant">Set up by {schedule.createdByName}</p>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <div className="text-right">
                    <div className="text-[10px] text-on-surface-variant uppercase">Next report</div>
                    <div className="text-primary-container font-semibold">{formatCatDateTime(schedule.nextRunAt)} CAT</div>
                  </div>
                  {confirmingId === schedule.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteSchedule(schedule.id);
                          setConfirmingId(null);
                        }}
                        className="px-2.5 py-1 rounded bg-error/20 text-error font-semibold"
                      >
                        Delete
                      </button>
                      <button type="button" onClick={() => setConfirmingId(null)} className="px-2.5 py-1 rounded bg-card-bg-subtle text-slate-300">
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingId(schedule.id)}
                      className="px-2.5 py-1 rounded bg-error/10 hover:bg-error/20 text-error font-semibold transition-colors"
                    >
                      Delete Schedule
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
