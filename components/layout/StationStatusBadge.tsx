"use client";

import { STATE_STYLES, stationState, stationStatusText } from "@/lib/stationStatus";
import type { Station } from "@/lib/types";
import { useNow } from "@/lib/useNow";

interface StationStatusBadgeProps {
  station: Pick<Station, "status" | "lastSeenAt">;
  variant?: "pill" | "text" | "dot";
  showDuration?: boolean;
}

/** The only way station status is shown anywhere in the app. */
export default function StationStatusBadge({ station, variant = "pill", showDuration = false }: StationStatusBadgeProps) {
  const now = useNow(15_000);
  const styles = STATE_STYLES[stationState(station)];
  const label = stationStatusText(station, now, showDuration);
  const dot = (
    <span aria-hidden="true" className="inline-block w-2 h-2 shrink-0 rounded-full" style={{ backgroundColor: styles.color }} />
  );

  if (variant === "dot") {
    return (
      <span role="img" aria-label={label} title={label} className="inline-flex">
        {dot}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[11px] whitespace-nowrap ${
        variant === "pill" ? "px-2.5 py-1 rounded-full border" : ""
      }`}
      style={{
        color: styles.color,
        ...(variant === "pill" ? { backgroundColor: styles.background, borderColor: styles.border } : {}),
      }}
    >
      {dot}
      {label}
    </span>
  );
}
