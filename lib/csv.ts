/** 2026-11-04T09:00:00Z -> 2026-11-04T11:00:00+02:00 */
export function toCatIso(time: string | number | Date): string {
  const shifted = new Date(new Date(time).getTime() + 2 * 3_600_000);
  return `${shifted.toISOString().slice(0, 19)}+02:00`;
}

/** Missing values become empty cells; commas, quotes and newlines are escaped. */
export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const downloadText = (filename: string, text: string, type = "text/csv;charset=utf-8") =>
  downloadBlob(filename, new Blob([text], { type }));
