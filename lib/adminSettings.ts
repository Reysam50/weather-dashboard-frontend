import { apiFetch } from "./api";
import { DEFAULT_STATION_DAY_START, isValidDayStart } from "./stationDay";

const STORAGE_KEY = "admin-settings";

export interface AdminSettings {
  mapTheme: "light" | "dark";
  /** Max acceptable difference (°C) between the primary MCP9808 air-temp
   * reading and each diagnostic sensor (BMP390, SHT31) before the Live
   * Dashboard's Sensor Agreement panel flags it as degraded. */
  sensorAgreementToleranceC: number;
  /** Max acceptable % difference between the two rain gauges before the
   * dashboard's dual-gauge card flags a variance warning. */
  rainGaugeVarianceTolerancePct: number;
  /** "HH:MM" CAT: when a station day starts. */
  stationDayStart: string;
  /** A station is offline after this long without a reading (1-1440). Only
   * the Technical Team can change it. */
  offlineThresholdMinutes: number;
  /** The same duration in seconds. Read-only: the server derives it. */
  offlineThresholdSeconds: number;
}

export const DEFAULT_SETTINGS: AdminSettings = {
  mapTheme: "dark",
  sensorAgreementToleranceC: 0.8,
  rainGaugeVarianceTolerancePct: 5,
  stationDayStart: DEFAULT_STATION_DAY_START,
  offlineThresholdMinutes: 5,
  offlineThresholdSeconds: 300,
};

/**
 * Wire format of GET/PATCH /settings (backend views_settings.py — camelCase,
 * unlike users/schedules). The backend row also has `frequency`,
 * `fallbackModel`, `sdBackpressure` and `mtlsVerify`; no screen uses those
 * any more, so they're neither read nor sent here.
 *
 * `basemap` maps onto our `mapTheme`. The two tolerance fields are NOT in
 * the backend yet — it has to add them (11-screen-sync/admin.md). Until it
 * does, GET simply omits them and PATCH's unknown keys are ignored.
 */
export interface ApiSettings {
  basemap?: "dark" | "light" | "satellite";
  sensorAgreementToleranceC?: number;
  rainGaugeVarianceTolerancePct?: number;
  stationDayStart?: string;
  offlineThresholdMinutes?: number;
  offlineThresholdSeconds?: number;
}

function isThresholdMinutes(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 1440;
}

/** Overlays what the server returned onto `base`. A field the server didn't
 * send keeps `base`'s value (see the cache note on loadAdminSettings).
 * "satellite" has no UI yet (Settings shows it as coming soon), so it
 * falls back to the dark map. */
export function settingsFromApi(raw: ApiSettings, base: AdminSettings): AdminSettings {
  const offlineThresholdMinutes = isThresholdMinutes(raw.offlineThresholdMinutes)
    ? raw.offlineThresholdMinutes
    : base.offlineThresholdMinutes;
  const seconds = raw.offlineThresholdSeconds;
  return {
    stationDayStart: isValidDayStart(raw.stationDayStart) ? raw.stationDayStart : base.stationDayStart,
    offlineThresholdMinutes,
    offlineThresholdSeconds: typeof seconds === "number" && seconds > 0 ? seconds : offlineThresholdMinutes * 60,
    mapTheme: raw.basemap === undefined ? base.mapTheme : raw.basemap === "light" ? "light" : "dark",
    sensorAgreementToleranceC:
      typeof raw.sensorAgreementToleranceC === "number" ? raw.sensorAgreementToleranceC : base.sensorAgreementToleranceC,
    rainGaugeVarianceTolerancePct:
      typeof raw.rainGaugeVarianceTolerancePct === "number"
        ? raw.rainGaugeVarianceTolerancePct
        : base.rainGaugeVarianceTolerancePct,
  };
}

/** The PATCH body. The server answers 403 if anyone but the Technical Team
 * sends the offline duration, so it is left out unless asked for. */
export function settingsToApi(
  s: AdminSettings,
  { includeOfflineThreshold }: { includeOfflineThreshold: boolean }
): ApiSettings {
  return {
    stationDayStart: s.stationDayStart,
    ...(includeOfflineThreshold ? { offlineThresholdMinutes: s.offlineThresholdMinutes } : {}),
    basemap: s.mapTheme,
    sensorAgreementToleranceC: s.sensorAgreementToleranceC,
    rainGaugeVarianceTolerancePct: s.rainGaugeVarianceTolerancePct,
  };
}

/** GET /settings — readable by any signed-in user. */
export async function fetchRemoteSettings(base: AdminSettings): Promise<AdminSettings> {
  const raw = await apiFetch<ApiSettings>("/settings");
  return settingsFromApi(raw, base);
}

/** PATCH /settings — Administrator / Technical Team only (403 otherwise).
 * Throws ApiError on failure. */
export async function saveRemoteSettings(
  next: AdminSettings,
  options: { includeOfflineThreshold: boolean }
): Promise<AdminSettings> {
  const raw = await apiFetch<ApiSettings>("/settings", {
    method: "PATCH",
    body: JSON.stringify(settingsToApi(next, options)),
  });
  // Fields the server doesn't store yet fall back to what we just sent. The
  // seconds are derived, so never carry over the old value.
  return settingsFromApi(raw, { ...next, offlineThresholdSeconds: next.offlineThresholdMinutes * 60 });
}

/**
 * localStorage is now only a CACHE of the last-known settings: it gives the
 * first paint something sensible before GET /settings answers, and keeps the
 * app usable if that request fails. The server is the source of truth — it
 * overwrites this on every load. It also carries the two tolerance values
 * until the backend stores them, so they don't reset on reload meanwhile.
 */
export function loadAdminSettings(): AdminSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveAdminSettings(settings: AdminSettings) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage full/blocked — it's only a cache.
  }
}
