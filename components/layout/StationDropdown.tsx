"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import StationStatusBadge from "./StationStatusBadge";
import { useStationContext } from "@/lib/StationContext";
import { stationStatusText } from "@/lib/stationStatus";

const CHIP = "flex items-center gap-1.5 min-w-0 bg-card-bg border border-border-line rounded-xl px-2.5 py-1.5";
const NAME = "truncate text-xs font-mono text-slate-200 max-w-[5rem] sm:max-w-[10rem] lg:max-w-[6rem] xl:max-w-[12rem]";
const LIST_WIDTH = 288;

const optionId = (stationId: string) => `station-option-${stationId}`;

function Icon({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary-container">
      {name}
    </span>
  );
}

/**
 * Header station picker: a listbox portaled to document.body so nothing clips
 * it. Station Operators can't switch, so they get a read-only chip.
 */
export default function StationDropdown() {
  const { stations, selectedStation, selectedStationId, setSelectedStationId, canSelectStation } =
    useStationContext();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState("");
  const [position, setPosition] = useState({ top: 0, left: 0, width: LIST_WIDTH });

  useEffect(() => {
    if (!open) return;
    listRef.current?.focus();
    const close = () => setOpen(false);
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(optionId(activeId))?.scrollIntoView({ block: "nearest" });
  }, [open, activeId]);

  if (!selectedStation) return null;

  if (!canSelectStation) {
    return (
      <div className={CHIP}>
        <Icon name="sensors" />
        <span className={NAME} title={selectedStation.name}>{selectedStation.name}</span>
        <StationStatusBadge station={selectedStation} variant="dot" />
      </div>
    );
  }

  function openList() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(LIST_WIDTH, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setPosition({ top: rect.bottom + 8, left, width });
    setActiveId(selectedStationId);
    setOpen(true);
  }

  function closeList() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  function pick(id: string) {
    setSelectedStationId(id);
    closeList();
  }

  function handleListKeyDown(e: React.KeyboardEvent) {
    const index = Math.max(0, stations.findIndex((s) => s.id === activeId));
    const last = stations.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(last, index + 1),
      ArrowUp: Math.max(0, index - 1),
      Home: 0,
      End: last,
    };
    if (e.key in moves) {
      e.preventDefault();
      setActiveId(stations[moves[e.key]].id);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(stations[index].id);
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      closeList();
    }
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={openList}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            openList();
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Station: ${selectedStation.name}, ${stationStatusText(selectedStation, Date.now())}`}
        className={`${CHIP} hover:border-cyan-500/40 transition-colors`}
      >
        <Icon name="sensors" />
        <span className={NAME}>{selectedStation.name}</span>
        <StationStatusBadge station={selectedStation} variant="dot" />
        <Icon name="expand_more" />
      </button>

      {open &&
        createPortal(
          <>
            <div aria-hidden="true" className="fixed inset-0 z-[1150]" onClick={closeList} />
            <ul
              ref={listRef}
              role="listbox"
              aria-label="Stations"
              aria-activedescendant={optionId(activeId)}
              tabIndex={-1}
              onKeyDown={handleListKeyDown}
              className="fixed z-[1200] max-h-[60vh] overflow-y-auto rounded-xl bg-[#141b2e] border border-border-line shadow-2xl py-1 outline-none"
              style={position}
            >
              {stations.map((station) => (
                <li
                  key={station.id}
                  id={optionId(station.id)}
                  role="option"
                  aria-selected={station.id === selectedStationId}
                  onClick={() => pick(station.id)}
                  onMouseEnter={() => setActiveId(station.id)}
                  className={`flex items-center gap-2 px-3 py-2 cursor-pointer font-mono text-xs ${
                    station.id === activeId ? "bg-slate-800/70" : ""
                  }`}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px] w-4 text-primary-container">
                    {station.id === selectedStationId ? "check" : ""}
                  </span>
                  <span className="flex-1 min-w-0 truncate text-slate-200">{station.name}</span>
                  <StationStatusBadge station={station} variant="text" showDuration />
                </li>
              ))}
            </ul>
          </>,
          document.body
        )}
    </>
  );
}
