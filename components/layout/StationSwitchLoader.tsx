/**
 * Shown while a newly selected station's data loads.
 *
 * Usage:
 *   if (isSwitching) return <StationSwitchLoader stationName={station?.name} />;
 *   return <div key={station.id} className="animate-station-in">…</div>;
 */
export default function StationSwitchLoader({ stationName }: { stationName?: string }) {
  return (
    <div role="status" className="relative w-full min-h-[60vh] flex items-center justify-center">
      <div aria-hidden="true" className="absolute inset-0 grid grid-cols-1 sm:grid-cols-3 gap-4 content-center opacity-40">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-40 rounded-2xl bg-card-bg border border-border-line animate-pulse motion-reduce:animate-none" />
        ))}
      </div>
      <div className="relative flex flex-col items-center gap-5">
        <div aria-hidden="true" className="relative w-16 h-16 flex items-center justify-center">
          <span className="absolute inset-0 rounded-full border-2 border-primary-container station-ring" />
          <span className="absolute inset-0 rounded-full border-2 border-primary-container station-ring [animation-delay:0.8s]" />
          <span className="material-symbols-outlined text-primary-container text-[28px]">sensors</span>
        </div>
        <span className="font-mono text-xs text-on-surface-variant">Loading {stationName ?? "station"}…</span>
      </div>
    </div>
  );
}
