"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import StationInspectPod from "@/components/map/StationInspectPod";
import FleetInventoryTable from "@/components/map/FleetInventoryTable";
import ProvisionStationModal from "@/components/map/ProvisionStationModal";
import EditStationModal from "@/components/map/EditStationModal";
import MapSearchBox from "@/components/map/MapSearchBox";
import type { Place } from "@/lib/photon";
import CalibrationDrawer from "@/components/map/CalibrationDrawer";
import { useStationContext } from "@/lib/StationContext";
import { mapStation } from "@/lib/apiMappers";
import { ROLE_LABELS } from "@/lib/mockAuth";
import { useAuth } from "@/lib/AuthContext";
import { useAdminSettings } from "@/lib/AdminSettingsContext";
import { downloadText, toCsv } from "@/lib/csv";
import { stationStatusText } from "@/lib/stationStatus";
import { apiFetch, ApiError } from "@/lib/api";
import type { Station } from "@/lib/types";

type MapLayer = "dark" | "light" | "terrain";

const LAYERS: { key: MapLayer; label: string; icon: string }[] = [
  { key: "dark", label: "Dark", icon: "dark_mode" },
  { key: "light", label: "Light", icon: "light_mode" },
  { key: "terrain", label: "Terrain", icon: "terrain" },
];

/** This user's own choice; null until they make one. Not cleared at logout. */
function readLayer(key: string): MapLayer | null {
  try {
    const stored = window.localStorage.getItem(key);
    return LAYERS.find((l) => l.key === stored)?.key ?? null;
  } catch {
    return null;
  }
}

const StationMap = dynamic(() => import("@/components/map/StationMap"), {
  ssr: false,
  loading: () => (
    <div className="h-full flex items-center justify-center text-slate-500 text-sm bg-card-bg rounded-2xl border border-border-line">
      Loading map…
    </div>
  ),
});

/**
 * Station Management Map — FR-12, rebuilt to match the
 * station_management_map_hardware_provisioning_redesigned Stitch screen.
 *
 * Visibility/permissions (CONFIRMED, stakeholder-analysis.md):
 * - Technical Team: full access — provision/calibrate stations.
 * - Administrator: read-only — select, search, view fleet analytics.
 * - Station Operator: no access to this page (enforced at the header nav
 *   level in lib/headerNav.ts; the backend is the real security boundary).
 *
 * The redesign swaps the real Leaflet/OSM map for a decorative illustrated
 * "tactical map" — per your call, this keeps the real Leaflet map instead
 * and restyles it to match (see StationMap.tsx's mapTheme/terrainMode).
 * The old sidebar station list + inline add-station form are gone, replaced
 * by the search bar, the map's own markers + inspect pod, and the Fleet
 * Inventory table below — matching the redesign's layout, which drops the
 * sidebar entirely.
 *
 * Stations come from StationContext (GET /stations); Provision/Edit call
 * POST /stations and PATCH /stations/{id} and only update the map once the
 * server confirms — a failed save shows an error and changes nothing.
 * Calibration is saved per station on the backend (CalibrationDrawer.tsx).
 */
export default function StationsPage() {
  const { user } = useAuth();
  const { stations, setStations, refetch: refetchStations, selectedStationId, setSelectedStationId } = useStationContext();

  const canManage = user.role === "technical_team";

  const [searchQuery, setSearchQuery] = useState("");
  const { settings } = useAdminSettings();
  const layerKey = `map-layer:v1:${user.id}`;
  // Read synchronously on first render so there is no dark flash.
  const [chosenLayer, setChosenLayer] = useState(() => readLayer(layerKey));
  // Until the person chooses, follow the Admin default.
  const layer: MapLayer = chosenLayer ?? settings.mapTheme;

  function chooseLayer(next: MapLayer) {
    setChosenLayer(next);
    try {
      window.localStorage.setItem(layerKey, next);
    } catch {
      // Storage blocked: the choice still applies until the page is closed.
    }
  }
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [isPlacingStation, setIsPlacingStation] = useState(false);
  // Which flow a map click/re-pick currently belongs to — Provision (new
  // station) or Edit (moving an existing one's pin).
  const [placementTarget, setPlacementTarget] = useState<"create" | "edit">("create");
  const [pendingCoords, setPendingCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [editingStation, setEditingStation] = useState<Station | null>(null);
  const [editPendingCoords, setEditPendingCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [saveEditError, setSaveEditError] = useState<string | null>(null);
  const [calibratingStation, setCalibratingStation] = useState<Station | null>(null);
  const [recenterSignal, setRecenterSignal] = useState(0);

  const selectedStation = stations.find((s) => s.id === selectedStationId) ?? null;

  const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number; nonce: number } | null>(null);
  const [place, setPlace] = useState<Place | null>(null);

  const matches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stations.filter((s) => s.name.toLowerCase().includes(q) || s.particleDeviceId.toLowerCase().includes(q));
  }, [stations, searchQuery]);
  // The map must never go blank: with no match, every station stays visible.
  const filteredStations = matches.length > 0 ? matches : stations;

  const onlineCount = stations.filter((s) => s.status === "online").length;

  function handleMapClickForPlacement(lat: number, lng: number) {
    setIsPlacingStation(false);
    if (placementTarget === "edit") {
      setEditPendingCoords({ lat, lng });
    } else {
      setPendingCoords({ lat, lng });
      setIsProvisioning(true);
    }
  }

  function handleRepickLocation() {
    setPlacementTarget("create");
    setIsPlacingStation(true);
  }

  function handleRepickLocationForEdit() {
    // editingStation stays set — it's what makes EditStationModal's JSX
    // condition true — we just hide the modal itself while isPlacingStation
    // is true, matching how Provision does it above.
    setPlacementTarget("edit");
    setIsPlacingStation(true);
  }

  const [isSavingStation, setIsSavingStation] = useState(false);
  const [saveStationError, setSaveStationError] = useState<string | null>(null);

  async function handleSaveStation(newStation: {
    name: string;
    particleDeviceId: string;
    latitude: number;
    longitude: number;
    elevationM: number | null;
  }) {
    setIsSavingStation(true);
    setSaveStationError(null);
    try {
      // POST /stations (Technical Team only, api-specification.md §4).
      // Request/response use snake_case; Station uses camelCase — mapStation
      // does the conversion on the way back.
      const created = await apiFetch<Parameters<typeof mapStation>[0]>("/stations", {
        method: "POST",
        body: JSON.stringify({
          name: newStation.name,
          latitude: newStation.latitude,
          longitude: newStation.longitude,
          particle_device_id: newStation.particleDeviceId,
          elevation_m: newStation.elevationM,
        }),
      });
      const station = mapStation(created);
      setStations((prev) => [...prev, station]);
      setSelectedStationId(station.id);
      setIsProvisioning(false);
      setPendingCoords(null);
    } catch (err) {
      // Nothing is added locally on failure — the map only ever shows
      // stations the server actually has.
      setSaveStationError(
        err instanceof ApiError && err.status === 409
          ? "That Particle device ID is already paired to another station."
          : err instanceof ApiError
          ? err.message
          : "Couldn't reach the server to save this station. Please try again."
      );
    } finally {
      setIsSavingStation(false);
    }
  }

  async function handleSaveEditedStation(
    id: string,
    updates: { name: string; particleDeviceId: string; latitude: number; longitude: number; elevationM: number | null }
  ) {
    setIsSavingEdit(true);
    setSaveEditError(null);
    try {
      // PATCH /stations/{id} (Technical Team only, api-specification.md §4)
      // — accepts any subset of these fields; we always send all of them
      // since the form always has current values for each.
      const updated = await apiFetch<Parameters<typeof mapStation>[0]>(`/stations/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: updates.name,
          latitude: updates.latitude,
          longitude: updates.longitude,
          particle_device_id: updates.particleDeviceId,
          elevation_m: updates.elevationM,
        }),
      });
      const station = mapStation(updated);
      setStations((prev) => prev.map((s) => (s.id === id ? station : s)));
      setEditingStation(null);
      setEditPendingCoords(null);
    } catch (err) {
      setSaveEditError(
        err instanceof ApiError && err.status === 409
          ? "That Particle device ID is already paired to another station."
          : err instanceof ApiError
          ? err.message
          : "Couldn't reach the server to save these changes. Please try again."
      );
    } finally {
      setIsSavingEdit(false);
    }
  }

  function handleExportCsv() {
    const header = [
      "Station", "Latitude", "Longitude", "Device ID", "Elevation (m)", "Status",
      "Last Data (UTC)", "Temperature Offset (C)", "Pressure Offset (hPa)",
    ];
    const rows = filteredStations.map((s) => [
      s.name, s.latitude, s.longitude, s.particleDeviceId, s.elevationM,
      stationStatusText(s, Date.now()), s.lastSeenAt,
      s.calibration.tempOffsetC, s.calibration.pressureOffsetHpa,
    ]);
    downloadText("weather-stations.csv", toCsv(header, rows));
  }

  return (
    <div className="space-y-6">
      {/* HUD strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 rounded-2xl bg-card-bg border border-border-line font-mono text-xs">
        <span className="text-slate-300">
          {stations.length} station{stations.length === 1 ? "" : "s"} · {onlineCount} online · {stations.length - onlineCount} offline or no data
        </span>
        <span className="px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/20 text-secondary font-semibold">
          ROLE: {ROLE_LABELS[user.role]}
        </span>
      </div>

      {/* Search + layer switcher + provision */}
      <div className="flex flex-wrap items-center gap-2.5">
        <MapSearchBox
          value={searchQuery}
          onChange={setSearchQuery}
          matches={matches}
          onSelectStation={(s) => {
            setSearchQuery("");
            setSelectedStationId(s.id);
            setFlyTarget({ lat: s.latitude, lng: s.longitude, nonce: Date.now() });
          }}
          onSelectPlace={(p) => {
            setSearchQuery("");
            setPlace(p);
            setFlyTarget({ lat: p.lat, lng: p.lng, nonce: Date.now() });
          }}
        />

        <div className="flex items-center bg-card-bg border border-border-line rounded-xl p-1 font-mono text-xs">
          {LAYERS.map(({ key, label, icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={layer === key}
              onClick={() => chooseLayer(key)}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors ${
                layer === key ? "bg-cyan-500/20 text-primary-container font-semibold" : "text-slate-400 hover:text-white"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">{icon}</span>
              {label}
            </button>
          ))}
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setPendingCoords(null);
              setPlacementTarget("create");
              setIsProvisioning(true);
            }}
            disabled={isPlacingStation}
            className="px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-slate-950 font-bold text-sm flex items-center gap-1.5 transition-colors shadow-md disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[18px]">add_circle</span>
            {isPlacingStation && placementTarget === "create" ? "Click the map to place it…" : "Add Station"}
          </button>
        )}
      </div>

      {/* Map */}
      {/* `isolate` is the fix for the map covering the header: Leaflet's
          own CSS gives its internal panes/controls z-index up to 1000,
          and without a stacking context of its own here, those z-indices
          compared directly against the header's z-50 and won. `isolate`
          contains all of Leaflet's internal stacking inside this div, so
          nothing it does can escape above page chrome outside this box. */}
      <div className="relative isolate h-[560px] rounded-2xl overflow-hidden border border-border-line bg-card-bg">
        {isPlacingStation && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-3 bg-card-bg/95 backdrop-blur-md border border-cyan-500/40 rounded-xl px-4 py-2.5 shadow-2xl">
            <span className="material-symbols-outlined text-[18px] text-primary-container animate-pulse">
              pin_drop
            </span>
            <span className="text-sm text-white font-medium">
              {placementTarget === "edit" && editingStation
                ? `Click the map to move ${editingStation.name}`
                : "Click the map to place the new station"}
            </span>
            <button
              type="button"
              onClick={() => setIsPlacingStation(false)}
              className="ml-2 px-2.5 py-1 rounded-lg bg-card-bg-subtle hover:bg-slate-700 text-slate-300 text-xs font-mono transition-colors"
            >
              Cancel
            </button>
          </div>
        )}
        {place && (
          <button type="button" onClick={() => setPlace(null)}
            className="absolute top-3 left-3 z-[1000] max-w-[80%] truncate rounded-full bg-card-bg border border-border-line px-3 py-1.5 text-xs text-white">
            Showing {place.label} ✕
          </button>
        )}
        <StationMap
          searchMarker={place}
          flyToPlace={flyTarget}
          stations={filteredStations}
          selectedStationId={selectedStationId}
          onSelectStation={setSelectedStationId}
          onMapClick={isPlacingStation ? handleMapClickForPlacement : undefined}
          pendingMarker={placementTarget === "edit" ? editPendingCoords : pendingCoords}
          mapTheme={layer === "dark" ? "dark" : "light"}
          terrainMode={layer === "terrain"}
          showControls
          showPopups={false}
          recenterSignal={recenterSignal}
          onRecenterClick={() => setRecenterSignal((n) => n + 1)}
        />
        {selectedStation && !isPlacingStation && (
          <StationInspectPod
            station={selectedStation}
            onCalibrate={canManage ? setCalibratingStation : undefined}
            onEdit={
              canManage
                ? (station) => {
                    setEditPendingCoords(null);
                    setEditingStation(station);
                  }
                : undefined
            }
          />
        )}
      </div>

      {/* Fleet inventory */}
      <FleetInventoryTable
        stations={filteredStations}
        total={stations.length}
        canManage={canManage}
        onCalibrate={setCalibratingStation}
        onEdit={(station) => {
          setEditPendingCoords(null);
          setEditingStation(station);
        }}
        onExportCsv={handleExportCsv}
      />

      {isProvisioning && (
        <ProvisionStationModal
          hidden={isPlacingStation}
          initialLatitude={pendingCoords?.lat}
          initialLongitude={pendingCoords?.lng}
          onRepickLocation={handleRepickLocation}
          onSave={handleSaveStation}
          isSaving={isSavingStation}
          error={saveStationError}
          onClose={() => {
            setIsProvisioning(false);
            setPendingCoords(null);
            setSaveStationError(null);
          }}
        />
      )}

      {editingStation && (
        <EditStationModal
          hidden={isPlacingStation}
          station={editingStation}
          pendingCoords={editPendingCoords}
          onRepickLocation={handleRepickLocationForEdit}
          onSave={handleSaveEditedStation}
          isSaving={isSavingEdit}
          error={saveEditError}
          onClose={() => {
            setEditingStation(null);
            setEditPendingCoords(null);
            setSaveEditError(null);
          }}
        />
      )}

      {calibratingStation && (
        <CalibrationDrawer
          key={calibratingStation.id}
          station={stations.find((x) => x.id === calibratingStation.id) ?? calibratingStation}
          canEdit={canManage}
          onSaved={refetchStations}
          onClose={() => setCalibratingStation(null)}
        />
      )}
    </div>
  );
}