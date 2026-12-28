"use client";

import { useEffect, useState } from "react";
import LocationFields, { parseLocation } from "./LocationFields";

interface NewStationInput {
  name: string;
  particleDeviceId: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
}

export default function ProvisionStationModal({
  initialLatitude,
  initialLongitude,
  onRepickLocation,
  onSave,
  onClose,
  isSaving = false,
  error = null,
  hidden = false,
}: {
  hidden?: boolean;
  initialLatitude?: number;
  initialLongitude?: number;
  onRepickLocation: () => void;
  onSave: (station: NewStationInput) => void;
  onClose: () => void;
  isSaving?: boolean;
  error?: string | null;
}) {
  const [name, setName] = useState("");
  const [particleDeviceId, setParticleDeviceId] = useState("");
  const [location, setLocation] = useState({
    latitude: String(initialLatitude ?? ""),
    longitude: String(initialLongitude ?? ""),
    elevation: "",
  });

  useEffect(() => {
    if (initialLatitude !== undefined && initialLongitude !== undefined) {
      setLocation((l) => ({ ...l, latitude: String(initialLatitude), longitude: String(initialLongitude) }));
    }
  }, [initialLatitude, initialLongitude]);

  const parsed = parseLocation(location);
  const canSave =
    name.trim().length > 0 &&
    particleDeviceId.trim().length > 0 &&
    parsed !== null;

  function handleSave() {
    if (!canSave || !parsed) return;
    onSave({
      name: name.trim(),
      particleDeviceId: particleDeviceId.trim(),
      ...parsed,
    });
  }

  return (
    <div className={`fixed inset-0 z-[1000] ${hidden ? "hidden" : "flex"} items-center justify-center p-4`}>
      <button
        type="button"
        aria-label="Close provisioning modal"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-md bg-card-bg border border-border-hover rounded-2xl shadow-2xl">
        <div className="p-5 border-b border-border-line flex items-start justify-between">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span className="material-symbols-outlined text-primary-container text-[20px]">
                add_circle
              </span>
              Add Station
            </h2>
            <p className="text-xs font-mono text-on-surface-variant mt-1">
              Pair a Particle Boron device ID with a new station record.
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
            <span className="text-xs font-mono font-semibold text-slate-300 block mb-1.5">
              Station Name
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Namiwawa Compound"
              className="w-full bg-[#080c14] border border-border-line rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
            />
          </label>

          <label className="block">
            <span className="text-xs font-mono font-semibold text-slate-300 block mb-1.5">
              Particle Device ID (coreid)
            </span>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={particleDeviceId}
                onChange={(e) => setParticleDeviceId(e.target.value)}
                placeholder="e.g. 3a0021000747343232363230"
                className="flex-1 min-w-0 bg-[#080c14] border border-border-line rounded-lg px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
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
            {isSaving ? "Adding…" : "Add Station"}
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