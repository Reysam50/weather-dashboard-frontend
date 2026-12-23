"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  fetchRemoteSettings,
  loadAdminSettings,
  saveAdminSettings,
  saveRemoteSettings,
  type AdminSettings,
} from "./adminSettings";
import { useAuth } from "./AuthContext";

/** How often open tabs pick up settings changed by someone else. */
const REFRESH_MS = 60_000;

/**
 * One shared, live copy of the system settings so every consumer (Station
 * Map theme, dashboard tolerance panels) re-renders the instant something
 * changes.
 *
 * Source of truth is now the backend (GET/PATCH /settings): on mount we show
 * the cached copy straight away (avoids an SSR/localStorage hydration
 * mismatch and a blank flash), then overlay whatever the server returns.
 * If that GET fails we just keep the cached/default values — a settings
 * hiccup shouldn't break the dashboard. The GET repeats every minute and when
 * the tab becomes visible, because the offline duration and station day start
 * have to match what the server is using.
 *
 * updateSettings() only commits locally AFTER the server accepts the
 * change, and throws if it doesn't, so the Admin screen can show the error
 * and keep the draft instead of pretending it was published.
 */
interface AdminSettingsContextValue {
  settings: AdminSettings;
  updateSettings: (next: AdminSettings) => Promise<void>;
}

const AdminSettingsContext = createContext<AdminSettingsContextValue | null>(null);

export function AdminSettingsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<AdminSettings>(DEFAULT_SETTINGS);
  const latest = useRef<AdminSettings>(DEFAULT_SETTINGS);
  // Bumped by every save, so an older GET still in flight can't undo it.
  const saveCount = useRef(0);

  /** Only updates state when something really changed, so a refresh never
   * resets a half-edited Admin form. */
  function apply(next: AdminSettings) {
    const keys = Object.keys(next) as (keyof AdminSettings)[];
    if (keys.every((key) => latest.current[key] === next[key])) return;
    latest.current = next;
    setSettings(next);
    saveAdminSettings(next);
  }

  useEffect(() => {
    apply(loadAdminSettings());
    let cancelled = false;
    function refresh() {
      const savesBefore = saveCount.current;
      fetchRemoteSettings(latest.current)
        .then((remote) => {
          if (!cancelled && savesBefore === saveCount.current) apply(remote);
        })
        .catch(() => {
          // Keep the current values — see above.
        });
    }
    function onVisible() {
      if (document.visibilityState === "visible") refresh();
    }
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function updateSettings(next: AdminSettings) {
    const saved = await saveRemoteSettings(next, {
      includeOfflineThreshold: user.role === "technical_team",
    }); // throws on failure
    saveCount.current += 1;
    apply(saved);
  }

  const value = useMemo(() => ({ settings, updateSettings }), [settings]);

  return <AdminSettingsContext.Provider value={value}>{children}</AdminSettingsContext.Provider>;
}

export function useAdminSettings() {
  const ctx = useContext(AdminSettingsContext);
  if (!ctx) {
    throw new Error("useAdminSettings must be used within an AdminSettingsProvider");
  }
  return ctx;
}
