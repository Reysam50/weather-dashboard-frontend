"use client";

import GeneratedReportsCard from "@/components/reports/GeneratedReportsCard";
import ManualRecoveryUploadCard from "@/components/reports/ManualRecoveryUploadCard";
import QuickExportCard from "@/components/reports/QuickExportCard";
import ScheduleReportCard from "@/components/reports/ScheduleReportCard";
import { useAuth } from "@/lib/AuthContext";
import { useStationContext } from "@/lib/StationContext";
import { useReports } from "@/lib/useReports";
import ReportsLoading from "./loading";

/**
 * Reports screen: quick export, scheduled tasks, saved reports and SD-card
 * recovery. A Station Operator only ever sees their assigned station(s).
 */
export default function ReportsPage() {
  const { user } = useAuth();
  const isOperator = user.role === "station_operator";
  const { stations: allStations } = useStationContext();
  const {
    schedules,
    generated,
    status,
    errorMessage,
    notice,
    showError,
    dismissNotice,
    createSchedule,
    deleteSchedule,
    refetch,
  } = useReports();

  const assigned = user.stations === "all" ? [] : user.stations;
  const stations = isOperator ? allStations.filter((s) => assigned.includes(s.id)) : allStations;
  const defaultStationId = stations.find((s) => s.id === assigned[0])?.id ?? stations[0]?.id ?? "";

  if (status === "loading") return <ReportsLoading />;

  if (status === "error") {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
        <span className="material-symbols-outlined text-[36px] text-rose-400">cloud_off</span>
        <p className="text-white font-semibold">Couldn&apos;t load reports</p>
        <p className="text-sm text-slate-400 max-w-sm">{errorMessage}</p>
        <button
          type="button"
          onClick={refetch}
          className="mt-2 px-4 py-2 rounded-lg bg-primary-container text-slate-950 font-bold text-sm hover:bg-primary transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white tracking-tight">Data Export &amp; Automated Reporting</h1>

      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-mono ${
            notice.kind === "error" ? "bg-error/10 border-error/25 text-error" : "bg-success/10 border-success/25 text-success"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={dismissNotice} aria-label="Dismiss">
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-1">
          <QuickExportCard stations={stations} defaultStationId={defaultStationId} />
        </div>
        <div className="lg:col-span-2">
          <ScheduleReportCard
            stations={stations}
            schedules={schedules}
            allowAllStations={!isOperator}
            defaultStationId={defaultStationId}
            onCreateSchedule={createSchedule}
            onDeleteSchedule={deleteSchedule}
          />
        </div>
      </div>

      {/* allStations so names resolve even for reports of other stations */}
      <GeneratedReportsCard reports={generated} stations={allStations} onError={showError} />

      <ManualRecoveryUploadCard stations={stations} defaultStationId={defaultStationId} />
    </div>
  );
}
