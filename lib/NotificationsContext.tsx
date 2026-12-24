"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import {
  detectStatusChanges,
  loadNotifications,
  MAX_NOTIFICATIONS,
  saveNotifications,
  type AppNotification,
  type NotificationSeverity,
} from "./notifications";
import { useStationContext } from "./StationContext";
import type { StationState } from "./stationStatus";

/** After the live connection opens, wait for the station list to catch up
 * before comparing states. */
const SETTLE_MS = 10_000;

interface NotificationsContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  deleteNotification: (id: string) => void;
  clearAll: () => void;
  addNotification: (severity: NotificationSeverity, title: string, message: string, stationId?: string) => void;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { stations, socketState } = useStationContext();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [settled, setSettled] = useState(false);
  const seen = useRef(new Map<string, StationState>());

  // Load first. Saving starts only once loadedFor is set, so the first
  // render's empty list can't overwrite what was saved.
  useEffect(() => {
    const saved = loadNotifications(user.id);
    setNotifications((current) => {
      const ids = new Set(current.map((n) => n.id));
      return [...current, ...saved.filter((n) => !ids.has(n.id))].slice(0, MAX_NOTIFICATIONS);
    });
    setLoadedFor(user.id);
  }, [user.id]);

  useEffect(() => {
    if (loadedFor === user.id) saveNotifications(user.id, notifications);
  }, [notifications, loadedFor, user.id]);

  const addNotification = useCallback(
    (severity: NotificationSeverity, title: string, message: string, stationId?: string) => {
      const item: AppNotification = {
        // Not crypto.randomUUID(): it is missing on plain http (LAN) pages.
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        severity,
        title,
        message,
        stationId,
        timestamp: new Date().toISOString(),
        read: false,
      };
      setNotifications((prev) => [item, ...prev].slice(0, MAX_NOTIFICATIONS));
    },
    []
  );

  // While this browser has no live connection, silence says nothing about the
  // station, so no alerts are raised from it.
  useEffect(() => {
    if (socketState !== "open") {
      setSettled(false);
      return;
    }
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [socketState]);

  useEffect(() => {
    if (!settled || socketState !== "open") return;
    for (const e of detectStatusChanges(seen.current, stations)) {
      addNotification(e.severity, e.title, e.message, e.stationId);
    }
  }, [stations, settled, socketState, addNotification]);

  const markAsRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);
  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);
  const deleteNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);
  const clearAll = useCallback(() => setNotifications([]), []);

  const value = useMemo(
    () => ({
      notifications,
      unreadCount: notifications.filter((n) => !n.read).length,
      markAsRead,
      markAllAsRead,
      deleteNotification,
      clearAll,
      addNotification,
    }),
    [notifications, markAsRead, markAllAsRead, deleteNotification, clearAll, addNotification]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within a NotificationsProvider");
  }
  return ctx;
}
