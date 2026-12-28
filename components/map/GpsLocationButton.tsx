"use client";

import { useState } from "react";
import { getGpsFix, type GpsFix } from "@/lib/gps";

export default function GpsLocationButton({ onFix }: { onFix: (fix: GpsFix) => void }) {
  const [busy, setBusy] = useState(false);
  const [fix, setFix] = useState<GpsFix | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function locate() {
    setBusy(true);
    setError(null);
    setFix(null);
    try {
      const result = await getGpsFix();
      setFix(result);
      onFix(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't get your location.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1 text-xs">
      <button type="button" onClick={locate} disabled={busy}
        className="w-full py-2 rounded-lg border border-border-line bg-card-bg-subtle text-primary-container flex items-center justify-center gap-2 disabled:opacity-60">
        <span className={`material-symbols-outlined text-[16px] ${busy ? "animate-spin" : ""}`}>{busy ? "progress_activity" : "my_location"}</span>
        {busy ? "Getting your location…" : "Use my location (GPS)"}
      </button>
      {error && <p role="alert" className="text-error">{error}</p>}
      {fix && (
        <p role="status" className={fix.accuracyM > 100 ? "text-amber-400" : "text-on-surface-variant"}>
          Location set, accurate to about {Math.round(fix.accuracyM)} m. Stand next to the station when you press the button.
          {fix.altitudeM !== null && " GPS height is often off by 10–30 m."}
        </p>
      )}
    </div>
  );
}
