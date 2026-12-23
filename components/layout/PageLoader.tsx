interface PageLoaderProps {
  label?: string;
  /** Fill the whole window (used before the app shell exists). */
  fullScreen?: boolean;
}

export default function PageLoader({ label = "Loading…", fullScreen = false }: PageLoaderProps) {
  return (
    <div
      role="status"
      className={`w-full flex flex-col items-center justify-center gap-3 ${fullScreen ? "min-h-screen" : "min-h-[60vh]"}`}
    >
      <span
        aria-hidden="true"
        className="inline-block w-10 h-10 rounded-full border-[3px] border-primary-container border-t-transparent animate-spin"
      />
      <span className="font-mono text-xs text-on-surface-variant">{label}</span>
    </div>
  );
}
