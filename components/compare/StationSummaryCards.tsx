"use client";

import StationStatusBadge from "@/components/layout/StationStatusBadge";
import type { StationSummary } from "@/lib/compareMetrics";
import { formatCatDateTime } from "@/lib/stationDay";

export default function StationSummaryCards({
  summaries,
  onRemove,
}: {
  summaries: StationSummary[];
  onRemove: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
      {summaries.map(({ station, color, temp, rainTotal, lastTime }) => (
        <div key={station.id} className="bg-card-bg rounded-xl p-4 border border-border-line border-t-2 space-y-3 font-mono"
          style={{ borderTopColor: color }}>
          <div className="flex items-start justify-between gap-2">
            <span className="font-bold text-white text-sm">{station.name}</span>
            <button type="button" onClick={() => onRemove(station.id)} aria-label={`Remove ${station.name}`}
              className="text-on-surface-variant hover:text-error">
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
          <StationStatusBadge station={station} showDuration />
          <dl className="grid grid-cols-2 gap-2 text-[11px] text-on-surface-variant">
            <div>
              <dt>Average temperature</dt>
              <dd className="text-2xl font-bold tabular-nums" style={{ color }}>
                {temp.avg == null ? "—" : `${temp.avg.toFixed(1)} °C`}
              </dd>
            </div>
            <div>
              <dt>Rain total</dt>
              <dd className="text-2xl font-bold tabular-nums text-white">
                {rainTotal == null ? "—" : `${rainTotal.toFixed(1)} mm`}
              </dd>
            </div>
          </dl>
          <p className="text-[11px] text-on-surface-variant">
            {station.elevationM == null ? "Elevation not set" : `Elevation ${station.elevationM} m`}
            <br />
            {lastTime ? `Last reading ${formatCatDateTime(lastTime)} CAT` : "No readings in this period"}
          </p>
        </div>
      ))}
    </div>
  );
}
