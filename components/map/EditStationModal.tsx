"use client";

import { useEffect, useState } from "react";
import LocationFields, { parseLocation } from "./LocationFields";
import type { Station } from "@/lib/types";

export interface EditStationInput {
  name: string;
  particleDeviceId: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
}

/**
 * Edit an existing station's name, paired device ID, and coordinates —
 * the map previously only supported placing a *new* station (Provision)
 * with no way to fix a mis-placed pin or correct a typo'd device ID
 * afterwards. Mirrors ProvisionStationModal's location/re-pick UI so the
 * two feel consistent.
 */
export default function EditStationModal({
  station,
  pendingCoords,
  onRepickLocation,
  onSave,
  onClose,
  isSaving = false,
  error = null,
  hidden = false,
}: {
  hidden?: boolean;
  station: Station;
  /** Set while the user is mid re-pick — overrides the station's stored
   * coordinates in the form until saved. */
  pendingCoords?: { lat: number; lng: number } | null;
  onRepickLocation: () => void;
  onSave: (id: string, input: EditStationInput) => void;
  onClose: () => void;
  isSaving?: boolean;
  error?: string | null;
}) {
  const [name, setName] = useState(station.name);
  const [particleDeviceId, setParticleDeviceId] = useState(station.particleDeviceId);
  const [location, setLocation] = useState({
    latitude: String(pendingCoords?.lat ?? station.latitude),
    longitude: String(pendingCoords?.lng ?? station.longitude),
    elevation: String(station.elevationM ?? ""),
  });

  useEffect(() => {
    if (pendingCoords) {
      setLocation((l) => ({ ...l, latitude: String(pendingCoords.lat), longitude: String(pendingCoords.lng) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCoords?.lat, pendingCoords?.lng]);

  const parsed = parseLocation(location);
  const canSave =
    name.trim().length > 0 &&
    particleDeviceId.trim().length > 0 &&
    parsed !== null;

  function handleSave() {
    if (!canSave || !parsed) return;
    onSave(station.id, {
      name: name.trim(),
      particleDeviceId: particleDeviceId.trim(),
      ...parsed,
    });
  }

  return (
    <div className={`fixed inset-0 z-[1000] ${hidden ? "hidden" : "flex"} items-center justify-center p-4`}>
      <button
        type="button"
        aria-label="Close edit station modal"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-md bg-card-bg border border-border-hover rounded-2xl shadow-2xl">
        <div className="p-5 border-b border-border-line flex items-start justify-between">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span className="material-symbols-outlined text-primary-container text-[20px]">edit_location_alt</span>
              Edit Station
            </h2>
            <p className="text-xs font-mono text-on-surface-variant mt-1">
              Update {station.name}&apos;s record, including its coordinates.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-on-surface-variant hover:text-white transition-colors"
            aria-label="Close"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <label className="block">
            <span className="text-xs font-mono font-semibold text-slate-300 block mb-1.5">Station Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#080c14] border border-border-line rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
            />
          </label>

          <label className="block">
            <span className="text-xs font-mono font-semibold text-slate-300 block mb-1.5">
              Particle Device ID (coreid)
            </span>
            <input
              type="text"
              value={particleDeviceId}
              onChange={(e) => setParticleDeviceId(e.target.value)}
              className="w-full bg-[#080c14] border border-border-line rounded-lg px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-cyan-400"
            />
          </label>

          <LocationFields value={location} onChange={setLocation} onPickOnMap={onRepickLocation} />
        </div>

        <div className="px-5">
          {error && (
            <div className="p-3 rounded-xl bg-error/10 border border-error/25 text-error text-xs font-mono">
              {error}
            </div>
          )}
        </div>

        <div className="p-5 border-t border-border-line flex gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave || isSaving}
            className="flex-1 py-2.5 rounded-lg bg-primary-container text-slate-950 font-bold text-sm hover:bg-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSaving ? "Saving…" : "Save Changes"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg border border-border-line text-slate-300 hover:bg-slate-800/50 transition-colors text-sm"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}