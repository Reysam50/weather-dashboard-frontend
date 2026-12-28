"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { mapReading, type ApiStationReading } from "@/lib/apiMappers";
import {
  fetchCalibration, previewValue, saveCalibration,
  PRESSURE_LIMIT_HPA, TEMP_LIMIT_C, type CalibrationChange,
} from "@/lib/calibration";
import type { Station, StationReading } from "@/lib/types";

const INPUT = "input-dark w-full rounded-lg px-3 py-2 text-sm font-mono text-white disabled:opacity-60";

const catTime = (iso: string | null) =>
  iso
    ? `${new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Blantyre", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso))} CAT`
    : "—";

function parse(text: string, limit: number): number | null {
  const n = Number(text);
  return text.trim() !== "" && Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

export default function CalibrationDrawer({
  station, canEdit, onSaved, onClose,
}: {
  station: Station;
  canEdit: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [saved, setSaved] = useState(station.calibration);
  const [temp, setTemp] = useState(String(saved.tempOffsetC));
  const [pressure, setPressure] = useState(String(saved.pressureOffsetHpa));
  const [note, setNote] = useState("");
  const [latest, setLatest] = useState<StationReading | null>(null);
  const [history, setHistory] = useState<CalibrationChange[] | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    setHistoryError(false);
    fetchCalibration(station.id).then(setHistory).catch(() => setHistoryError(true));
    apiFetch<ApiStationReading>(`/telemetry/${station.id}/latest`)
      .then((r) => setLatest(mapReading(r)))
      .catch(() => setLatest(null));
  }, [station.id]);

  useEffect(load, [load]);

  const t = parse(temp, TEMP_LIMIT_C);
  const p = parse(pressure, PRESSURE_LIMIT_HPA);

  async function handleSave() {
    if (t === null || p === null) return;
    setSaving(true);
    setMessage(null);
    try {
      await saveCalibration(station.id, t, p, note.trim());
      setSaved({ ...saved, tempOffsetC: t, pressureOffsetHpa: p });
      setNote("");
      setMessage({ ok: true, text: "Offsets saved." });
      load();
      onSaved();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? `Couldn't save: ${e.message}` : "Couldn't save." });
    } finally {
      setSaving(false);
    }
  }

  const field = (
    label: string, value: string, set: (v: string) => void, valid: boolean, limit: number,
    shown: number | null | undefined, savedOffset: number, typed: number | null, unit: string,
  ) => (
    <label className="block space-y-1.5">
      <span className="text-xs font-mono font-semibold text-slate-300 block">{label}</span>
      <input type="number" step="0.1" min={-limit} max={limit} value={value} disabled={!canEdit}
        aria-invalid={!valid} onChange={(e) => set(e.target.value)} className={INPUT} />
      {!valid && <span className="text-xs text-error block">Enter a number from -{limit} to {limit}.</span>}
      <span className="text-xs font-mono text-on-surface-variant block">
        Latest reading: {shown == null ? "—" : `${shown.toFixed(1)} ${unit}`}
        {canEdit && shown != null && typed !== null && ` → ${previewValue(shown, savedOffset, typed).toFixed(1)} ${unit}`}
      </span>
    </label>
  );

  return (
    <div className="fixed inset-0 z-[1000] flex justify-end">
      <button type="button" aria-label="Close calibration panel" onClick={onClose} className="absolute inset-0 bg-black/60" />
      <div role="dialog" aria-label="Calibration" className="relative w-full max-w-sm h-full bg-card-bg border-l border-border-line flex flex-col">
        <div className="p-5 border-b border-border-line flex items-start justify-between">
          <div>
            <h2 className="text-base font-bold text-white">{canEdit ? "Calibrate station" : "View calibration"}</h2>
            <p className="text-xs font-mono text-on-surface-variant mt-1">{station.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-on-surface-variant hover:text-white">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <p className="text-xs text-on-surface-variant leading-relaxed">
            The offset is added to every reading from this station on every screen, export and report, past and new.
            The stored data is not changed, so it can be corrected later.
          </p>
          {field("Temperature offset (°C), MCP9808", temp, setTemp, t !== null, TEMP_LIMIT_C, latest?.airTemp, saved.tempOffsetC, t, "°C")}
          {field("Pressure offset (hPa), BMP360", pressure, setPressure, p !== null, PRESSURE_LIMIT_HPA, latest?.pressure, saved.pressureOffsetHpa, p, "hPa")}
          {canEdit && (
            <>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono font-semibold text-slate-300 block">Reason (optional)</span>
                <textarea maxLength={200} rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={INPUT} />
              </label>
              <button type="button" onClick={() => { setTemp("0"); setPressure("0"); }} className="text-xs font-mono underline text-on-surface-variant hover:text-white">
                Set to 0
              </button>
            </>
          )}
          {message && <p role="status" className={`text-xs ${message.ok ? "text-secondary" : "text-error"}`}>{message.text}</p>}

          <section className="space-y-2">
            <h3 className="text-xs font-mono font-semibold text-slate-300">Change history</h3>
            {historyError ? (
              <p className="text-xs text-error">
                Couldn&apos;t load the history. <button type="button" onClick={load} className="underline">Retry</button>
              </p>
            ) : history === null ? (
              <p className="text-xs text-on-surface-variant">Loading…</p>
            ) : history.length === 0 ? (
              <p className="text-xs text-on-surface-variant">No changes yet.</p>
            ) : (
              history.map((h, i) => (
                <div key={i} className="text-xs font-mono text-on-surface-variant border-t border-border-line pt-2">
                  <p className="text-slate-300">{catTime(h.at)} · {h.by ?? "—"}</p>
                  <p>Temp {h.tempOffsetC ?? "—"} °C · Pressure {h.pressureOffsetHpa ?? "—"} hPa</p>
                  {h.note && <p>{h.note}</p>}
                </div>
              ))
            )}
          </section>
        </div>

        {canEdit && (
          <div className="p-5 border-t border-border-line">
            <button type="button" onClick={handleSave} disabled={saving || t === null || p === null}
              className="w-full py-2.5 rounded-lg bg-primary-container text-slate-950 font-bold text-sm disabled:opacity-50">
              {saving ? "Saving…" : "Save offsets"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
