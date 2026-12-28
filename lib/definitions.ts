/** Thresholds and bins shared by badges, legends and chart shading. */
export interface Band {
  label: string;
  /** Upper limit of the band; Infinity for the last one. */
  max: number;
  color: string;
}

export const TEMP_BANDS: Band[] = [
  { label: "Cold", max: 15, color: "#60a5fa" },
  { label: "Mild", max: 25, color: "#34d399" },
  { label: "Warm", max: 32, color: "#fbbf24" },
  { label: "Hot", max: Infinity, color: "#fb7185" },
];
export const HUMIDITY_BANDS: Band[] = [
  { label: "Dry", max: 30, color: "#fbbf24" },
  { label: "Comfortable", max: 60, color: "#34d399" },
  { label: "Humid", max: 80, color: "#22d3ee" },
  { label: "Saturated", max: Infinity, color: "#3b82f6" },
];
/** Sea-level pressure only, never station pressure. */
export const SEA_LEVEL_BANDS: Band[] = [
  { label: "Low", max: 1008, color: "#22d3ee" },
  { label: "Normal", max: 1018, color: "#34d399" },
  { label: "High", max: Infinity, color: "#fbbf24" },
];
/** Lower edge (km/h) of each wind rose speed bin: 1–5, 6–11, ... 39+. */
export const WIND_BIN_STARTS = [1, 6, 12, 20, 29, 39];
export const COMPASS_16 = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");

/** A value on a limit belongs to the lower band (25 -> Mild), except below the first limit. */
export function bandFor(bands: Band[], value: number): Band {
  return bands.find((b, i) => (i === 0 ? value < b.max : value <= b.max)) ?? bands[bands.length - 1];
}

/** Compare screen: series colours (in the order selected) and finding thresholds. */
export const COMPARE_COLORS = ["#22d3ee", "#fbbf24", "#a78bfa", "#34d399"];
export const COMPARE_LIMITS = {
  tempC: 0.5,
  elevationM: 100,
  lapsePerKm: 6.5,
  seaPressureHpa: 2,
  rainWetMm: 1,
  rainDryMm: 0.2,
  humidityPts: 15,
  windKmh: 10,
};
