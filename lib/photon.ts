export interface Place {
  lat: number;
  lng: number;
  label: string;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; city?: string; county?: string; state?: string; district?: string };
}

const cache = new Map<string, Place[]>();

// Photon's public server is fair-use. For heavy use, self-host it or proxy it through the backend.
export async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const key = query.toLowerCase();
  const hit = cache.get(key);
  if (hit) return hit;
  const params = new URLSearchParams({ q: query, limit: "6", lang: "en", bbox: "32.6,-17.2,36.0,-9.3", lat: "-15.4", lon: "35.0" });
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal });
  if (!res.ok) throw new Error(`Place search failed: ${res.status}`);
  const data = (await res.json()) as { features: PhotonFeature[] };
  const places = data.features.map(({ geometry: { coordinates }, properties: p }) => ({
    lat: coordinates[1],
    lng: coordinates[0],
    label: Array.from(new Set([p.name, p.district, p.city, p.county, p.state].filter(Boolean))).join(", "),
  }));
  cache.set(key, places);
  return places;
}
