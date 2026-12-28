"use client";

import { useEffect, useState } from "react";
import StationStatusBadge from "@/components/layout/StationStatusBadge";
import { searchLocation } from "@/lib/geocode";
import { searchPlaces, type Place } from "@/lib/photon";
import type { Station } from "@/lib/types";

const ROW = "px-3 py-2 text-xs text-on-surface-variant";
const HEAD = "px-3 pt-2 text-[10px] font-mono uppercase text-slate-500";

export default function MapSearchBox({ value, onChange, matches, onSelectStation, onSelectPlace }: {
  value: string;
  onChange: (text: string) => void;
  matches: Station[];
  onSelectStation: (station: Station) => void;
  onSelectPlace: (place: Place) => void;
}) {
  const [open, setOpen] = useState(false);
  const [places, setPlaces] = useState<Place[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [active, setActive] = useState(-1);
  const [attempt, setAttempt] = useState(0);
  const query = value.trim();

  useEffect(() => {
    setActive(-1);
    setPlaces([]);
    if (query.length < 3) {
      setStatus("idle");
      return;
    }
    setStatus("loading");
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(query, controller.signal)
        .then((found) => {
          if (controller.signal.aborted) return;
          setPlaces(found);
          setStatus("done");
        })
        .catch(() => {
          if (!controller.signal.aborted) setStatus("error");
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, attempt]);

  const stations = query ? matches : [];
  const options = [
    ...stations.map((s) => () => onSelectStation(s)),
    ...places.map((p) => () => onSelectPlace(p)),
  ];

  function choose(index: number) {
    options[index]?.();
    setOpen(false);
  }

  /** Enter with no suggestions: one explicit Nominatim lookup (it forbids autocomplete). */
  async function fallback() {
    if (!query) return;
    setStatus("loading");
    try {
      const [top] = await searchLocation(query);
      if (!top) return setStatus("done");
      onSelectPlace({ lat: top.lat, lng: top.lon, label: top.displayName });
      setOpen(false);
    } catch {
      setStatus("error");
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") return setOpen(false);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      if (options.length) setActive((i) => (i < 0 && step < 0 ? options.length - 1 : (i + step + options.length) % options.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (options.length) choose(Math.max(active, 0));
      else void fallback();
    }
  }

  const option = (index: number, children: React.ReactNode) => (
    <li key={index} id={`map-option-${index}`} role="option" aria-selected={active === index}
      onMouseDown={(e) => e.preventDefault()} onClick={() => choose(index)} onMouseEnter={() => setActive(index)}
      className={`px-3 py-2 text-sm text-white cursor-pointer flex justify-between gap-2 ${active === index ? "bg-slate-700/60" : ""}`}>
      {children}
    </li>
  );
  const expanded = open && query.length > 0;

  return (
    <div className="relative flex-1 min-w-[220px]">
      <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-slate-500">search</span>
      <input type="text" role="combobox" aria-expanded={expanded} aria-controls="map-search-list" aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `map-option-${active}` : undefined}
        value={value} placeholder="Search stations or places..."
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}
        className="w-full bg-card-bg border border-border-line rounded-xl pl-10 pr-10 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400" />
      {status === "loading" && (
        <span className="material-symbols-outlined absolute right-3 top-1/2 -mt-[9px] text-[18px] text-slate-400 animate-spin">progress_activity</span>
      )}
      {expanded && (
        <ul id="map-search-list" role="listbox" className="absolute z-40 mt-1 w-full max-h-80 overflow-y-auto rounded-xl bg-card-bg border border-border-line shadow-2xl">
          <li role="presentation" className={HEAD}>Stations</li>
          {stations.length === 0 && (
            <li role="presentation" className={ROW}>No station matches “{query}”. All stations stay on the map.</li>
          )}
          {stations.map((s, i) => option(i, <><span>{s.name}</span><StationStatusBadge station={s} variant="text" /></>))}
          {query.length >= 3 && <li role="presentation" className={HEAD}>Places</li>}
          {status === "loading" && <li role="presentation" className={ROW}>Searching places…</li>}
          {status === "done" && places.length === 0 && (
            <li role="presentation" className={ROW}>No places found for “{query}”. Try a town, district or landmark name.</li>
          )}
          {status === "error" && (
            <li role="presentation" className={ROW}>
              Couldn&apos;t search places. Check your connection.{" "}
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setAttempt((n) => n + 1)} className="underline text-primary-container">Retry</button>
            </li>
          )}
          {places.map((p, i) => option(stations.length + i, <span>{p.label}</span>))}
        </ul>
      )}
    </div>
  );
}
