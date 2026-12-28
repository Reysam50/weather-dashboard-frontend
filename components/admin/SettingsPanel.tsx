"use client";

import { useEffect, useState } from "react";
import type { AdminSettings } from "@/lib/adminSettings";
import { useAuth } from "@/lib/AuthContext";
import { useStationContext } from "@/lib/StationContext";
import { formatStationDayLabel, stationDayRange } from "@/lib/stationDay";
import { useNow } from "@/lib/useNow";

interface SettingsPanelProps {
  draft: AdminSettings;
  onChange: (patch: Partial<AdminSettings>) => void;
}

const CARD = "bg-card-bg p-4 rounded-2xl border border-border-line shadow-sm flex flex-col gap-3";
const INPUT =
  "w-28 bg-[#080c14] border border-border-line rounded-lg px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-cyan-400";
const HINT = "text-xs text-on-surface-variant";

const MAP_THEMES = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
] as const;

/** -15.388 -> "15.388°S"; 34.017 (longitude) -> "34.017°E" */
function degrees(value: number, positive: "N" | "E", negative: "S" | "W") {
  return `${Math.abs(value).toFixed(3)}°${value < 0 ? negative : positive}`;
}

/** Text is held locally so the field can be empty or half-typed ("0.") without
 * snapping back. With `max` it clamps as you type: 0 -> 1, 2000 -> 1440.
 * Without, values under `min` are raised when you leave the field. */
function NumberField({
  label,
  value,
  min,
  max,
  step,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max?: number;
  step: number;
  onCommit: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    setText((current) => (current !== "" && Number(current) === value ? current : String(value)));
  }, [value]);

  function handleChange(raw: string) {
    setText(raw);
    if (raw === "") return;
    let next = Number(raw);
    if (max !== undefined) {
      next = Math.min(max, Math.max(min, Math.round(next)));
      setText(String(next));
    }
    if (next >= min) onCommit(next);
  }

  function handleBlur() {
    if (text !== "" && Number(text) < min) {
      onCommit(min);
      setText(String(min));
    } else if (text === "") {
      setText(String(value));
    }
  }

  return (
    <label className="block">
      <span className="text-xs font-mono font-semibold text-slate-300 block mb-1.5">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={handleBlur}
        className={INPUT}
      />
    </label>
  );
}

function CardTitle({ icon, title }: { icon: string; title: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="material-symbols-outlined text-[20px] text-primary-container">{icon}</span>
      <h2 className="text-sm font-bold text-white">{title}</h2>
    </div>
  );
}

export default function SettingsPanel({ draft, onChange }: SettingsPanelProps) {
  const { user } = useAuth();
  const { stations } = useStationContext();
  const now = useNow(60_000);
  const day = stationDayRange(now, draft.stationDayStart);
  const lats = stations.map((s) => s.latitude);
  const lngs = stations.map((s) => s.longitude);
  const region =
    stations.length === 0
      ? "Region covered by your stations: no stations yet"
      : `Region covered by your stations: ${degrees(Math.min(...lats), "N", "S")} to ${degrees(Math.max(...lats), "N", "S")}, ` +
        `${degrees(Math.min(...lngs), "E", "W")} to ${degrees(Math.max(...lngs), "E", "W")} · ` +
        `${stations.length} ${stations.length === 1 ? "station" : "stations"}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-5 items-start">
      <div className={CARD}>
        <CardTitle icon="schedule" title="Station Day" />
        <div>
          <span className="text-xs font-mono font-semibold text-slate-300 block mb-1.5">
            Station day starts at (CAT)
          </span>
          <div className="flex items-center gap-2">
            {(["Hour", "Minute"] as const).map((part, index) => (
              <select
                key={part}
                aria-label={`Station day start ${part.toLowerCase()}`}
                value={draft.stationDayStart.split(":")[index]}
                onChange={(e) => {
                  const next = draft.stationDayStart.split(":");
                  next[index] = e.target.value;
                  onChange({ stationDayStart: next.join(":") });
                }}
                className="w-20 bg-[#080c14] border border-border-line rounded-lg px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-cyan-400 [color-scheme:dark]"
              >
                {Array.from({ length: index === 0 ? 24 : 60 }, (_, n) => String(n).padStart(2, "0")).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            ))}
          </div>
        </div>
        <p className={HINT}>
          A station day doesn&apos;t run midnight to midnight. It runs 24 hours from this time and ends one minute
          before the same time the next morning. Today&apos;s high and low, daily rain, exports and scheduled reports
          use it.
        </p>
        <p className="text-xs font-mono text-primary-container">
          Current station day: {formatStationDayLabel(day.start)}
        </p>
        <p className={HINT}>
          Changing this does not alter stored readings; it changes how they are grouped from now on.
        </p>
      </div>

      <div className={CARD}>
        <CardTitle icon="sensors_off" title="Offline Detection" />
        {user.role === "technical_team" ? (
          <>
            <NumberField
              label="Offline after (minutes without data)"
              value={draft.offlineThresholdMinutes}
              min={1}
              max={1440}
              step={1}
              onCommit={(offlineThresholdMinutes) => onChange({ offlineThresholdMinutes })}
            />
            <p className={HINT}>Visible to the Technical Team only. Applies to every station and every screen.</p>
          </>
        ) : (
          <p className={HINT}>
            A station is shown as offline after {draft.offlineThresholdMinutes}{" "}
            {draft.offlineThresholdMinutes === 1 ? "minute" : "minutes"} without data. This is set by the Technical
            Team.
          </p>
        )}
      </div>

      <div className={CARD}>
        <CardTitle icon="tune" title="Sensor & QA Tolerances" />
        <NumberField
          label="Sensor agreement tolerance (°C)"
          value={draft.sensorAgreementToleranceC}
          min={0.1}
          step={0.1}
          onCommit={(sensorAgreementToleranceC) => onChange({ sensorAgreementToleranceC })}
        />
        <p className={HINT}>
          How far a backup temperature sensor may differ from the main one before it is flagged. Minimum 0.1.
        </p>
        <NumberField
          label="Rain gauge variance tolerance (%)"
          value={draft.rainGaugeVarianceTolerancePct}
          min={0.5}
          step={0.5}
          onCommit={(rainGaugeVarianceTolerancePct) => onChange({ rainGaugeVarianceTolerancePct })}
        />
        <p className={HINT}>How far the two rain gauges may differ before a warning is shown. Minimum 0.5.</p>
      </div>

      <div className={CARD}>
        <CardTitle icon="map" title="Map Theme" />
        <p className={HINT}>Default map style; each person can still choose their own on the Map screen.</p>
        {MAP_THEMES.map((theme) => (
          <label
            key={theme.value}
            className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer border transition-colors ${
              draft.mapTheme === theme.value
                ? "bg-card-bg-subtle border-cyan-500/30"
                : "bg-[#080c14] border-transparent hover:bg-card-bg-subtle"
            }`}
          >
            <input
              type="radio"
              name="basemap"
              checked={draft.mapTheme === theme.value}
              onChange={() => onChange({ mapTheme: theme.value })}
              className="accent-cyan-400"
            />
            <span className="text-xs font-mono font-semibold text-white">{theme.label}</span>
          </label>
        ))}
      </div>

      <div className="col-span-full bg-card-bg p-4 rounded-2xl border border-border-line shadow-sm flex items-center gap-2">
        <span className="material-symbols-outlined text-[18px] text-primary-container">public</span>
        <span className="font-mono text-xs text-white">{region}</span>
      </div>
    </div>
  );
}
