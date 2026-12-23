"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { FetchStatus, Station } from "./types";
import { apiFetch, ApiError } from "./api";
import { mapStation } from "./apiMappers";
import { useAdminSettings } from "./AdminSettingsContext";
import { useAuth } from "./AuthContext";
import { markSilentStations, mergeStations } from "./stationStatus";
import { dashboardSocket, type SocketConnectionState, type SocketMessage } from "./websocket";

const WATCHDOG_MS = 5_000;
const RECONCILE_MS = 30_000;
/** Background timers are throttled, so wait after a tab comes back before
 * judging anyone offline: queued messages and the reconcile arrive first. */
const RESUME_GRACE_MS = 10_000;

/**
 * The redesign puts the station picker in the header (AppHeader.tsx) instead
 * of on the dashboard page itself, so which station is "selected" now has to
 * be state shared across the whole protected shell — every page under
 * app/(protected) needs to read (and some, like Admin, may eventually write)
 * the same value the header dropdown shows.
 *
 * Station Operators don't get a picker at all (per stakeholder-analysis.md's
 * permission table, they only ever see their own assigned station) — this
 * provider bakes that in by ignoring setSelectedStationId when the role
 * doesn't allow picking, same restriction the old dashboard-local state used
 * to enforce.
 *
 * `stations` is fetched from GET /stations (api-specification.md §4) here,
 * for the whole app — every screen that needs the station list reads
 * it from this context rather than fetching its own copy. An Operator's
 * request is scoped server-side to their assigned station(s) automatically,
 * so no client-side filtering happens on top of that.
 *
 * Status stays current three ways:
 *   1. live push  - a WebSocket subscription per station;
 *   2. watchdog   - every 5 s, silent stations are marked offline;
 *   3. reconcile  - GET /stations every 30 s, on tab focus and after a
 *                   socket reconnect.
 */
interface StationContextValue {
  stations: Station[];
  setStations: React.Dispatch<React.SetStateAction<Station[]>>;
  status: FetchStatus;
  error: string | null;
  /** Quiet: no loader, and the current list stays if the request fails. */
  refetch: () => void;
  selectedStationId: string;
  setSelectedStationId: (id: string) => void;
  selectedStation: Station | undefined;
  canSelectStation: boolean;
  socketState: SocketConnectionState;
}

const StationContext = createContext<StationContextValue | null>(null);

export function StationProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { settings } = useAdminSettings();
  const canSelectStation = user.role !== "station_operator";
  const assignedStationId = user.stations !== "all" && user.stations.length > 0 ? user.stations[0] : "";

  const [stations, setStationList] = useState<Station[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [selectedStationId, setSelectedStationIdState] = useState<string>(assignedStationId);
  const [socketState, setSocketState] = useState<SocketConnectionState>("closed");

  const thresholdMs = useRef(settings.offlineThresholdSeconds * 1000);
  thresholdMs.current = settings.offlineThresholdSeconds * 1000;
  /** When THIS browser last got a live message from each station. */
  const heardAt = useRef(new Map<string, number>());
  const latestRequest = useRef(0);
  const hasLoaded = useRef(false);

  const reconcile = useCallback(async () => {
    const request = ++latestRequest.current;
    try {
      const raw = await apiFetch<Parameters<typeof mapStation>[0][]>("/stations");
      if (request !== latestRequest.current) return;
      const server = raw.map(mapStation);
      hasLoaded.current = true;
      setStationList((current) => mergeStations(current, server, Date.now(), thresholdMs.current));
      setError(null);
      setLoadState("loaded");
    } catch (err) {
      // After the first successful load, keep what we have.
      if (request !== latestRequest.current || hasLoaded.current) return;
      setError(err instanceof ApiError ? err.message : "Could not reach the station API.");
      setLoadState("error");
    }
  }, []);

  const setStations = useCallback<React.Dispatch<React.SetStateAction<Station[]>>>((action) => {
    latestRequest.current += 1; // a response already in flight is now out of date
    setStationList(action);
  }, []);

  // First load, 30 s reconcile, watchdog and tab focus.
  useEffect(() => {
    let resumeAt = 0;
    reconcile();
    const poll = setInterval(reconcile, RECONCILE_MS);
    const watchdog = setInterval(() => {
      const now = Date.now();
      if (document.visibilityState === "visible" && now < resumeAt) return;
      setStationList((current) => markSilentStations(current, now, thresholdMs.current));
    }, WATCHDOG_MS);
    function onVisible() {
      if (document.visibilityState !== "visible") return;
      resumeAt = Date.now() + RESUME_GRACE_MS;
      reconcile();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      latestRequest.current += 1;
      clearInterval(poll);
      clearInterval(watchdog);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reconcile]);

  // Socket lifetime: this provider closes it when the signed-in shell goes away.
  useEffect(() => {
    let opened = false;
    const offState = dashboardSocket.onConnectionStateChange(setSocketState);
    const offResync = dashboardSocket.onResync(() => {
      if (opened) reconcile(); // reconnects only; the first load is above
      opened = true;
    });
    return () => {
      offState();
      offResync();
      dashboardSocket.disconnect();
    };
  }, [reconcile]);

  // One subscription per station, redone only when the set of stations changes.
  const stationIds = stations.map((s) => s.id).sort().join(",");
  useEffect(() => {
    if (!stationIds) return;

    function onMessage(id: string, msg: SocketMessage) {
      if (msg.station_id !== id) return;
      const now = Date.now();
      if ("reading" in msg || msg.status === "online") {
        heardAt.current.set(id, now);
        const lastSeenAt = new Date(now).toISOString();
        setStationList((current) =>
          current.map((s): Station => (s.id === id ? { ...s, status: "online", lastSeenAt } : s))
        );
        return;
      }
      // "offline" is judged by the server's clock; our own evidence wins.
      const heard = heardAt.current.get(id);
      if (heard !== undefined && now - heard <= thresholdMs.current) return;
      setStationList((current) =>
        current.map((s): Station => (s.id === id ? { ...s, status: "offline" } : s))
      );
    }

    const unsubscribes = stationIds
      .split(",")
      .map((id) => dashboardSocket.subscribe(id, (msg) => onMessage(id, msg)));
    dashboardSocket.connect();
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [stationIds]);

  // Keep the selection pointing at a station that exists.
  useEffect(() => {
    if (stations.length === 0) return;
    setSelectedStationIdState((current) => {
      if (stations.some((s) => s.id === current)) return current;
      const assigned = stations.find((s) => s.id === assignedStationId);
      return assigned?.id ?? stations[0].id;
    });
  }, [stations, assignedStationId]);

  const setSelectedStationId = useCallback(
    (id: string) => {
      if (canSelectStation) setSelectedStationIdState(id);
    },
    [canSelectStation]
  );

  const status: FetchStatus = loadState === "loaded" ? (stations.length === 0 ? "offline" : "ready") : loadState;
  const selectedStation = stations.find((s) => s.id === selectedStationId);

  const value = useMemo(
    () => ({
      stations,
      setStations,
      status,
      error,
      refetch: () => void reconcile(),
      selectedStationId,
      setSelectedStationId,
      selectedStation,
      canSelectStation,
      socketState,
    }),
    [stations, setStations, status, error, reconcile, selectedStationId, setSelectedStationId, selectedStation, canSelectStation, socketState]
  );

  return <StationContext.Provider value={value}>{children}</StationContext.Provider>;
}

export function useStationContext() {
  const ctx = useContext(StationContext);
  if (!ctx) {
    throw new Error("useStationContext must be used within a StationProvider");
  }
  return ctx;
}
