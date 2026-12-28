import { Fragment } from "react";
import type { Basis, StationSummary } from "@/lib/compareMetrics";

type StatKey = "temp" | "humidity" | "pressure" | "wind";

export function summaryRows(basis: Basis): { key: StatKey; label: string }[] {
  return [
    { key: "temp", label: "Air temperature (°C)" },
    { key: "humidity", label: "Relative humidity (%)" },
    { key: "pressure", label: `${basis === "sea" ? "Sea-level" : "Station"} pressure (hPa)` },
    { key: "wind", label: "Wind speed (km/h)" },
  ];
}

export const cell = (v: number | null) => (v == null ? "—" : v.toFixed(1));

export default function ComparisonMatrixTable({
  summaries,
  basis,
  onDownload,
}: {
  summaries: StationSummary[];
  basis: Basis;
  onDownload: () => void;
}) {
  const label = "py-2.5 px-3 text-left whitespace-nowrap sticky left-0 bg-card-bg";
  return (
    <section className="bg-card-bg p-5 rounded-2xl border border-border-line space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-white">Comparison Summary</h2>
        <button type="button" onClick={onDownload}
          className="px-2.5 py-1 rounded font-mono text-[11px] bg-card-bg-subtle text-primary-container border border-border-line">
          Download CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border-line">
        <table className="w-full min-w-max font-mono text-xs text-center text-on-surface-variant">
          <thead>
            <tr>
              <th className={label}>Measurement</th>
              {summaries.map((s) => (
                <th key={s.station.id} colSpan={3} className="py-2.5 px-3" style={{ color: s.color }}>{s.station.name}</th>
              ))}
            </tr>
            <tr className="text-[10px]">
              <th className={label} />
              {summaries.map((s) => (
                <Fragment key={s.station.id}>
                  <th className="px-2 font-normal">Highest</th>
                  <th className="px-2 font-normal">Lowest</th>
                  <th className="px-2 font-normal">Average</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-line">
            {summaryRows(basis).map((row) => (
              <tr key={row.key}>
                <th className={`${label} text-white`}>{row.label}</th>
                {summaries.map((s) => {
                  // A station without elevation has no sea-level pressure, so these show a dash.
                  const stat = s[row.key];
                  return (
                    <Fragment key={s.station.id}>
                      <td className="px-2">{cell(stat.high)}</td>
                      <td className="px-2">{cell(stat.low)}</td>
                      <td className="px-2 font-bold text-white">{cell(stat.avg)}</td>
                    </Fragment>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th className={`${label} text-white`}>Wind direction (prevailing)</th>
              {summaries.map((s) => <td key={s.station.id} colSpan={3}>{s.direction ?? "—"}</td>)}
            </tr>
            <tr>
              <th className={`${label} text-white`}>Rainfall total (mm)</th>
              {summaries.map((s) => <td key={s.station.id} colSpan={3}>{cell(s.rainTotal)}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="font-mono text-[11px] text-on-surface-variant">
        Temperature highest and lowest come from the station&apos;s 24-hour values, so they can include readings from before this period.
      </p>
    </section>
  );
}
