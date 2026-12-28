"use client";

import StationStatusBadge from "@/components/layout/StationStatusBadge";
import type { Station } from "@/lib/types";

const catTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Blantyre", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`;

const BUTTON = "px-2.5 py-1 rounded-md bg-card-bg-subtle border border-border-line text-on-surface-variant hover:text-white text-[11px]";

export default function FleetInventoryTable({
  stations, total, canManage, onCalibrate, onEdit, onExportCsv,
}: {
  stations: Station[];
  total: number;
  canManage: boolean;
  onCalibrate: (station: Station) => void;
  onEdit: (station: Station) => void;
  onExportCsv: () => void;
}) {
  return (
    <section className="w-full bg-card-bg rounded-2xl p-5 border border-border-line space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-base font-bold text-white">Weather Stations</h2>
          {stations.length !== total && (
            <span className="font-mono text-xs text-on-surface-variant">{stations.length} of {total} shown</span>
          )}
        </div>
        <button type="button" onClick={onExportCsv} className={BUTTON}>Export CSV</button>
      </div>

      <div className="w-full overflow-x-auto rounded-lg border border-border-line">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-card-bg-subtle text-on-surface-variant font-mono text-[11px] uppercase">
              {["Station", "Device ID", "Status", "Elevation", "Calibration", "Actions"].map((h) => (
                <th key={h} className="py-3 px-4">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-line font-mono text-xs text-slate-300">
            {stations.map((station) => {
              const { tempOffsetC, pressureOffsetHpa, updatedAt, updatedBy } = station.calibration;
              return (
                <tr key={station.id} className="hover:bg-slate-800/30">
                  <td className="py-3 px-4">
                    <span className="font-bold text-white block">{station.name}</span>
                    <span className="text-[11px] text-on-surface-variant">
                      {station.latitude.toFixed(4)}°, {station.longitude.toFixed(4)}°
                    </span>
                  </td>
                  <td className="py-3 px-4">{station.particleDeviceId}</td>
                  <td className="py-3 px-4">
                    <StationStatusBadge station={station} showDuration />
                    {station.lastSeenAt && (
                      <span className="block text-[11px] text-on-surface-variant mt-1">
                        Last data {catTime(station.lastSeenAt)} CAT
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4">{station.elevationM === null ? "—" : `${station.elevationM} m`}</td>
                  <td className="py-3 px-4 text-[11px] text-on-surface-variant">
                    {tempOffsetC === 0 && pressureOffsetHpa === 0 ? (
                      <span className="block">No offsets</span>
                    ) : (
                      <>
                        <span className="block">Temp: {signed(tempOffsetC)} °C</span>
                        <span className="block">Pressure: {signed(pressureOffsetHpa)} hPa</span>
                      </>
                    )}
                    {updatedAt && <span className="block">{updatedBy ?? "—"}, {catTime(updatedAt)}</span>}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex gap-1">
                      {canManage && <button type="button" onClick={() => onEdit(station)} className={BUTTON}>Edit</button>}
                      <button type="button" onClick={() => onCalibrate(station)} className={BUTTON}>
                        {canManage ? "Calibrate" : "View calibration"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
