"use client";

import { useState, type ReactNode } from "react";
import { HeroRow, SidePanels } from "@/components/dashboard/live/LiveCards";
import LiveCharts from "@/components/dashboard/live/LiveCharts";
import RecentReadings from "@/components/dashboard/live/RecentReadings";
import PageLoader from "@/components/layout/PageLoader";
import StationStatusBadge from "@/components/layout/StationStatusBadge";
import StationSwitchLoader from "@/components/layout/StationSwitchLoader";
import { useStationContext } from "@/lib/StationContext";
import { formatCatTime, stationDayStartForDate, todayCatISODate } from "@/lib/stationDay";
import { useLiveTelemetry } from "@/lib/useLiveTelemetry";
import { useNow } from "@/lib/useNow";
import { useStationDay } from "@/lib/useStationDay";

const DAY = 86_400_000;

function Message({ title, text, onRetry }: { title: string; text: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
      <p className="text-white font-semibold">{title}</p>
      <p className="text-sm text-on-surface-variant max-w-sm">{text}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="px-4 py-2 rounded-lg bg-primary-container text-slate-950 font-bold text-sm">Try again</button>
      )}
    </div>
  );
}

const Banner = ({ children }: { children: ReactNode }) => (
  <p className="px-4 py-2 rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-300 font-mono text-xs">{children}</p>
);

export default function DashboardPage() {
  const stations = useStationContext();
  const today = useStationDay(0);
  const now = useNow(15_000);
  const todayStart = today.start.getTime();
  const todayDate = todayCatISODate(todayStart);
  const [dayOffset, setDayOffset] = useState(0);
  // "" = the current month.
  const [pickedMonth, setPickedMonth] = useState("");
  const month = pickedMonth || todayDate.slice(0, 7);
  const monthStartMs = stationDayStartForDate(`${month}-01`, today.dayStart).getTime();
  const id = stations.selectedStationId;
  const { data, status, errorMessage, socketState, refetch, viewLoading } = useLiveTelemetry(id, { dayOffset, monthStartMs });
  const station = stations.selectedStation;

  if (!id) {
    if (stations.status === "error") return <Message title="Couldn’t load the station list" text={stations.error ?? ""} onRetry={stations.refetch} />;
    if (stations.status === "offline") return <Message title="No stations yet" text="No stations are set up for your account." />;
    return <PageLoader label="Loading stations…" />;
  }
  if (status === "error") return <Message title="Couldn’t load this station" text={errorMessage ?? ""} onRetry={refetch} />;
  if (status === "offline") return <Message title="No data yet" text="This station has never reported. This page fills in when the first reading arrives." />;
  if (!data || !station) return <StationSwitchLoader stationName={station?.name} />;

  const latestMs = data.latest ? Date.parse(data.latest.timestamp) : null;
  const dayDate = todayCatISODate(todayStart + dayOffset * DAY);
  const chooseDay = (value: string) => {
    if (value) setDayOffset(Math.min(0, Math.round((stationDayStartForDate(value, today.dayStart).getTime() - todayStart) / DAY)));
  };
  const stepMonth = (by: number) => {
    const [y, m] = month.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
    setPickedMonth(next >= todayDate.slice(0, 7) ? "" : next);
  };
  const button = "px-3 py-1 rounded-lg border border-border-line text-sm text-white disabled:opacity-40";
  const monthLabel = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(Date.parse(`${month}-01`));

  return (
    <div key={id} className="space-y-8 animate-station-in">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-white">{station.name}</h1>
            <StationStatusBadge station={station} showDuration />
          </div>
          <p className="font-mono text-[11px] text-on-surface-variant text-right">
            Latest reading {latestMs == null ? "—" : formatCatTime(latestMs, true)} CAT<br />Station day {today.label}
          </p>
        </div>
        <div className="flex flex-wrap gap-6">
          <div className="flex items-center gap-2">
            <button type="button" className={button} aria-label="Previous day" onClick={() => setDayOffset(dayOffset - 1)}>‹</button>
            <input type="date" aria-label="Station day" className="input-dark rounded-lg px-3 py-1 text-sm text-white" value={dayDate} max={todayDate} onChange={(e) => chooseDay(e.target.value)} />
            <button type="button" className={button} aria-label="Next day" disabled={dayOffset === 0} onClick={() => setDayOffset(dayOffset + 1)}>›</button>
            <button type="button" className={button} onClick={() => setDayOffset(0)}>Today</button>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className={button} aria-label="Previous month" onClick={() => stepMonth(-1)}>‹</button>
            <span className="font-mono text-sm text-white">{monthLabel}</span>
            <button type="button" className={button} aria-label="Next month" disabled={!pickedMonth} onClick={() => stepMonth(1)}>›</button>
            <button type="button" className={button} onClick={() => setPickedMonth("")}>This month</button>
          </div>
        </div>
      </header>

      {station.status === "offline" && latestMs != null && (
        <Banner>This station is offline. The numbers below are from its last reading, {Math.max(0, Math.round((now - latestMs) / 60_000))} minutes ago.</Banner>
      )}
      {socketState !== "open" && <Banner>{socketState === "connecting" ? "Reconnecting live feed…" : "Live feed disconnected — showing last fetched data."}</Banner>}
      {errorMessage && <Banner>Some data couldn’t be loaded: {errorMessage}</Banner>}

      <HeroRow data={data} elevationM={station.elevationM} />
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        <div className="xl:col-span-8 min-w-0">
          <LiveCharts data={data} elevationM={station.elevationM} viewLoading={viewLoading} />
        </div>
        <div className="xl:col-span-4 xl:sticky xl:top-24 xl:self-start xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto">
          <SidePanels data={data} />
        </div>
      </section>
      <RecentReadings data={data} stationName={station.name} dayStart={today.dayStart} />
    </div>
  );
}
