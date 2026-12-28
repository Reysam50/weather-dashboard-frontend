"use client";

import type { Station } from "@/lib/types";

interface StationScopeSelectProps {
  stations: Station[];
  /** null represents "All stations". */
  value: string | null;
  onChange: (value: string | null) => void;
  /** Administrator/Technical Team only — a Station Operator's requests must
   * always name a concrete station. */
  allowAllStations: boolean;
  disabled?: boolean;
}

/** Station dropdown shared by the three report forms. */
export default function StationScopeSelect({
  stations,
  value,
  onChange,
  allowAllStations,
  disabled,
}: StationScopeSelectProps) {
  return (
    <select
      aria-label="Station"
      value={value ?? "__all__"}
      onChange={(e) => onChange(e.target.value === "__all__" ? null : e.target.value)}
      disabled={disabled}
      className="w-full bg-[#080c14] border border-border-line rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400 disabled:opacity-50 transition-colors"
    >
      {allowAllStations && <option value="__all__">All stations</option>}
      {stations.map((station) => (
        <option key={station.id} value={station.id}>
          {station.name}
        </option>
      ))}
    </select>
  );
}
