"use client";

import type { ReactNode } from "react";
import type { Band } from "@/lib/definitions";

export type Resolution = "minute" | "hourly" | "daily";
const OPTIONS: [Resolution, string][] = [["minute", "Minute"], ["hourly", "Hourly"], ["daily", "Daily"]];

export function ResolutionToggle({ value, onChange }: { value: Resolution; onChange: (r: Resolution) => void }) {
  return (
    <div className="flex rounded-lg border border-border-line overflow-hidden font-mono text-[11px]">
      {OPTIONS.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`px-3 py-1 ${value === key ? "bg-primary-container text-slate-950 font-bold" : "text-on-surface-variant"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function SeriesLegend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-3 font-mono text-[11px] text-on-surface-variant">
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
          {item.label}
        </span>
      ))}
    </div>
  );
}

export function BandLegend({ bands, unit }: { bands: Band[]; unit: string }) {
  const range = (i: number) => {
    if (i === 0) return `below ${bands[0].max}${unit}`;
    if (bands[i].max === Infinity) return `above ${bands[i - 1].max}${unit}`;
    return `${bands[i - 1].max}–${bands[i].max}${unit}`;
  };
  return <SeriesLegend items={bands.map((b, i) => ({ label: `${b.label} (${range(i)})`, color: b.color }))} />;
}

interface ChartCardProps {
  title: string;
  sensor?: string;
  /** Leave out to hide the Minute/Hourly/Daily buttons. */
  resolution?: Resolution;
  onResolutionChange?: (r: Resolution) => void;
  onDownload?: () => void;
  badge?: ReactNode;
  /** Extra controls in the header. */
  actions?: ReactNode;
  note: string;
  legend?: ReactNode;
  updating?: boolean;
  children: ReactNode;
}

export default function ChartCard(props: ChartCardProps) {
  return (
    <section className="rounded-2xl bg-card-bg border border-border-line p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-white">
          {props.title} <span className="font-mono text-[11px] text-on-surface-variant">{props.sensor}</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {props.badge && <span className="font-mono text-[11px] text-primary-container">{props.badge}</span>}
          {props.actions}
          {props.updating && <span role="status" className="font-mono text-[11px] text-on-surface-variant">Updating…</span>}
          {props.resolution && props.onResolutionChange && (
            <ResolutionToggle value={props.resolution} onChange={props.onResolutionChange} />
          )}
          {props.onDownload && (
            <button type="button" onClick={props.onDownload} aria-label={`Download ${props.title} CSV`} className="text-on-surface-variant">
              <span className="material-symbols-outlined text-[18px]">download</span>
            </button>
          )}
        </div>
      </div>
      {props.children}
      {props.legend}
      <p className="font-mono text-[11px] text-on-surface-variant">{props.note}</p>
    </section>
  );
}
