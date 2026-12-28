"use client";

import GpsLocationButton from "./GpsLocationButton";

export interface LocationText {
  latitude: string;
  longitude: string;
  elevation: string;
}

const inRange = (text: string, min: number, max: number) =>
  text.trim() !== "" && Number(text) >= min && Number(text) <= max;

/** null while anything is invalid. An empty elevation is allowed and means "not recorded". */
export function parseLocation({ latitude, longitude, elevation }: LocationText) {
  const noElevation = elevation.trim() === "";
  if (!inRange(latitude, -90, 90) || !inRange(longitude, -180, 180)) return null;
  if (!noElevation && !inRange(elevation, -500, 9000)) return null;
  return { latitude: Number(latitude), longitude: Number(longitude), elevationM: noElevation ? null : Number(elevation) };
}

const FIELDS = [
  { key: "latitude", label: "Latitude", min: -90, max: 90 },
  { key: "longitude", label: "Longitude", min: -180, max: 180 },
  { key: "elevation", label: "Elevation in m (optional)", min: -500, max: 9000 },
] as const;

export default function LocationFields({ value, onChange, onPickOnMap }: {
  value: LocationText;
  onChange: (next: LocationText) => void;
  onPickOnMap: () => void;
}) {
  return (
    <div className="p-3 rounded-lg border border-border-line space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-mono font-semibold text-slate-300">Location</span>
        <button type="button" onClick={onPickOnMap} className="text-[11px] font-mono underline text-primary-container">Pick on map</button>
      </div>
      <GpsLocationButton
        onFix={(fix) => onChange({
          latitude: fix.lat.toFixed(6),
          longitude: fix.lng.toFixed(6),
          elevation: value.elevation.trim() === "" && fix.altitudeM !== null ? String(Math.round(fix.altitudeM)) : value.elevation,
        })}
      />
      {FIELDS.map(({ key, label, min, max }) => {
        const bad = value[key].trim() !== "" && !inRange(value[key], min, max);
        return (
          <label key={key} className="block">
            <span className="text-[10px] font-mono text-slate-400 block mb-1">{label}</span>
            <input type="text" inputMode="decimal" value={value[key]} aria-invalid={bad}
              onChange={(e) => onChange({ ...value, [key]: e.target.value })}
              className="input-dark w-full rounded-lg px-3 py-2 text-sm font-mono text-white" />
            {bad && <span className="text-xs text-error">Enter a number from {min} to {max}.</span>}
          </label>
        );
      })}
    </div>
  );
}
