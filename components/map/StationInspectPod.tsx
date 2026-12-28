"use client";

import Link from "next/link";
import StationStatusBadge from "@/components/layout/StationStatusBadge";
import { formatCatTime } from "@/lib/stationDay";
import type { Station, StationReading } from "@/lib/types";
import { useStationDay } from "@/lib/useStationDay";
import { useStationSnapshot } from "@/lib/useStationSnapshot";

const BUTTON = "px-2.5 py-1.5 rounded-lg border border-border-line bg-card-bg-subtle text-xs text-on-surface-variant hover:text-white";
const value = (v: number | null | undefined, unit: string) => (v == null ? "—" : `${v.toFixed(1)} ${unit}`);

/** 12-hour temperature line, placed by time and broken at gaps over 2 h. */
function Sparkline({ readings }: { readings: StationReading[] }) {
  const data = readings.flatMap((r) => (r.airTemp === null ? [] : [{ t: Date.parse(r.timestamp), v: r.airTemp }]));
  if (data.length === 0) return <p className="text-[11px] text-on-surface-variant">No temperature in the last 12 hours.</p>;
  const min = Math.min(...data.map((d) => d.v));
  const max = Math.max(...data.map((d) => d.v));
  const from = Date.now() - 12 * 3_600_000;
  const x = (t: number) => Math.max(3, Math.min(237, ((t - from) / (12 * 3_600_000)) * 240));
  const y = (v: number) => (max === min ? 20 : 37 - ((v - min) / (max - min)) * 34);
  const path = data
    .map((d, i) => `${i === 0 || d.t - data[i - 1].t > 2 * 3_600_000 ? "M" : "L"}${x(d.t)},${y(d.v)}`)
    .join(" ");

  return (
    <div>
      <p className="font-mono text-[10px] text-on-surface-variant flex justify-between">
        <span>Temperature, last 12 h (hourly)</span>
        <span>{min.toFixed(1)} to {max.toFixed(1)} °C</span>
      </p>
      <svg className="w-full h-10" viewBox="0 0 240 40">
        <path d={path} fill="none" stroke="#00e5ff" strokeWidth={2} strokeLinecap="round" />
        {data.map((d) => <circle key={d.t} cx={x(d.t)} cy={y(d.v)} r={1.5} fill="#00e5ff" />)}
      </svg>
    </div>
  );
}

export default function StationInspectPod({ station, onCalibrate, onEdit }: {
  station: Station;
  onCalibrate?: (station: Station) => void;
  onEdit?: (station: Station) => void;
}) {
  const day = useStationDay();
  const { latest, recent, rainToday, loading, failed } = useStationSnapshot(station.id, day.start.getTime());
  const { latitude: lat, longitude: lng, elevationM } = station;

  return (
    <div className="absolute top-4 right-4 w-80 max-w-[calc(100vw-4rem)] max-h-[calc(100%-2rem)] overflow-y-auto bg-card-bg/95 rounded-xl p-4 z-[1000] border border-border-hover space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold text-sm text-white">{station.name}</p>
          <p className="font-mono text-[10px] text-on-surface-variant">{station.particleDeviceId}</p>
        </div>
        <StationStatusBadge station={station} />
      </div>

      <div className="font-mono text-[11px] text-on-surface-variant">
        <p>{Math.abs(lat).toFixed(4)}°{lat < 0 ? "S" : "N"}, {Math.abs(lng).toFixed(4)}°{lng < 0 ? "W" : "E"}</p>
        <p>Elevation: {elevationM === null ? "—" : `${elevationM} m`}</p>
        <p>Last data received: {station.lastSeenAt ? `${formatCatTime(station.lastSeenAt)} CAT` : "—"}</p>
      </div>

      {loading ? (
        <p className="py-4 text-center text-[11px] text-on-surface-variant">Loading readings…</p>
      ) : (
        <>
          {failed && <p className="text-[11px] text-error">Couldn&apos;t refresh readings. Trying again within a minute.</p>}
          <div className="grid grid-cols-3 gap-1.5 bg-card-bg-subtle rounded-lg p-2 text-center font-mono">
            {[
              ["Air temp", value(latest?.airTemp, "°C")],
              ["Pressure", value(latest?.pressure, "hPa")],
              ["Rain Today", value(rainToday, "mm")],
            ].map(([label, text]) => (
              <div key={label}>
                <span className="block text-[10px] text-on-surface-variant">{label}</span>
                <span className="text-xs font-bold text-white">{text}</span>
              </div>
            ))}
          </div>
          <Sparkline readings={recent} />
        </>
      )}

      <div className="flex gap-1.5">
        <Link href="/dashboard" className="flex-1 py-1.5 rounded-lg text-xs font-semibold text-center bg-primary-container text-slate-950">
          Open live data
        </Link>
        {onEdit && <button type="button" onClick={() => onEdit(station)} className={BUTTON}>Edit</button>}
        {onCalibrate && <button type="button" onClick={() => onCalibrate(station)} className={BUTTON}>Calibrate</button>}
      </div>
    </div>
  );
}
