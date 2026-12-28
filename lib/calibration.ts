import { apiFetch } from "./api";

export const TEMP_LIMIT_C = 10;
export const PRESSURE_LIMIT_HPA = 50;

export interface CalibrationChange {
  at: string | null;
  by: string | null;
  tempOffsetC: number | null;
  pressureOffsetHpa: number | null;
  note: string;
}

interface ApiChange {
  changed_at?: string; created_at?: string; updated_at?: string;
  changed_by?: string; updated_by?: string;
  temp_offset_c?: number; pressure_offset_hpa?: number;
  note?: string; reason?: string;
}

/** ASSUMED response shape: a `history` array (or a bare array). Confirm against the backend. */
export async function fetchCalibration(stationId: string): Promise<CalibrationChange[]> {
  const res = await apiFetch<ApiChange[] | { history?: ApiChange[] }>(`/stations/${stationId}/calibration`);
  const rows = Array.isArray(res) ? res : res.history;
  if (!rows) throw new Error("Unexpected calibration response");
  return rows.map((r) => ({
    at: r.changed_at ?? r.created_at ?? r.updated_at ?? null,
    by: r.changed_by ?? r.updated_by ?? null,
    tempOffsetC: r.temp_offset_c ?? null,
    pressureOffsetHpa: r.pressure_offset_hpa ?? null,
    note: r.note ?? r.reason ?? "",
  }));
}

export async function saveCalibration(stationId: string, tempOffsetC: number, pressureOffsetHpa: number, note: string): Promise<void> {
  await apiFetch(`/stations/${stationId}/calibration`, {
    method: "PUT",
    body: JSON.stringify({ temp_offset_c: tempOffsetC, pressure_offset_hpa: pressureOffsetHpa, note }),
  });
}

/** Shown values already include the saved offset. 27.0 shown, saved 0.5, typed -0.5 -> 26.0 */
export const previewValue = (shown: number, saved: number, typed: number) => shown - saved + typed;
