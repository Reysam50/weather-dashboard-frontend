"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNotifications } from "@/lib/NotificationsContext";
import { SEVERITY_STYLES } from "@/lib/notifications";
import { formatTimeAgo } from "@/lib/formatTimeAgo";
import { useNow } from "@/lib/useNow";

/**
 * Slide-in panel, portaled into document.body so the sticky header's stacking
 * context can't trap it. Only mounted after a click, so it never renders on
 * the server.
 */
export default function NotificationsPanel({ onClose }: { onClose: () => void }) {
  const { notifications, markAsRead, markAllAsRead, deleteNotification, clearAll } = useNotifications();
  const [entered, setEntered] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useNow(30_000); // re-renders so the relative times stay current

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => {
      cancelAnimationFrame(frame);
      opener?.focus();
    };
  }, []);

  function handleClose() {
    setEntered(false);
    setTimeout(onClose, 200);
  }

  /** Esc closes; Tab stays inside the dialog (aria-modal). */
  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      handleClose();
      return;
    }
    if (e.key !== "Tab" || !dialogRef.current) return;
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>("button"));
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialogRef.current)) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first?.focus();
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[1100]" onKeyDown={handleKeyDown}>
      <div
        aria-hidden="true"
        onClick={handleClose}
        className={`absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-200 ${
          entered ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-title"
        tabIndex={-1}
        className={`absolute right-0 top-0 h-full w-full max-w-sm bg-card-bg border-l border-border-line shadow-2xl flex flex-col outline-none transition-transform duration-200 ease-out ${
          entered ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="p-5 border-b border-border-line flex items-center justify-between">
          <h2 id="notifications-title" className="text-base font-bold text-white flex items-center gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-primary-container text-[20px]">
              notifications
            </span>
            Notifications
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="text-on-surface-variant hover:text-white transition-colors"
            aria-label="Close notifications"
          >
            <span aria-hidden="true" className="material-symbols-outlined">close</span>
          </button>
        </div>

        {notifications.length > 0 && (
          <div className="px-5 py-2.5 border-b border-border-line flex justify-between">
            <button type="button" onClick={clearAll} className="text-xs font-mono text-on-surface-variant hover:text-error">
              Clear all
            </button>
            <button type="button" onClick={markAllAsRead} className="text-xs font-mono text-primary-container hover:text-primary">
              Mark all as read
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {notifications.length === 0 ? (
            <p className="p-8 text-center text-on-surface-variant text-sm">
              No notifications yet. You&apos;ll see a message here when a station goes offline or comes back online.
            </p>
          ) : (
            <ul className="divide-y divide-border-line">
              {notifications.map((n) => {
                const style = SEVERITY_STYLES[n.severity];
                return (
                  <li
                    key={n.id}
                    className={`flex gap-3 p-4 transition-colors hover:bg-card-bg-subtle ${
                      n.read ? "opacity-60 hover:opacity-100" : "bg-card-bg-subtle/40"
                    }`}
                  >
                    <button type="button" onClick={() => markAsRead(n.id)} className="flex-1 min-w-0 flex gap-3 text-left">
                      <span aria-hidden="true" className={`material-symbols-outlined text-[20px] mt-0.5 ${style.color}`}>
                        {style.icon}
                      </span>
                      <span className="flex-1 min-w-0 block">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white">{n.title}</span>
                          {!n.read && (
                            <span role="img" aria-label="Unread" className="w-2 h-2 rounded-full bg-primary-container shrink-0" />
                          )}
                        </span>
                        <span className="block text-xs text-on-surface-variant mt-0.5">{n.message}</span>
                        <span className="block text-[10px] font-mono text-on-surface-variant/70 mt-1">
                          {formatTimeAgo(n.timestamp)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteNotification(n.id)}
                      className="self-start text-on-surface-variant hover:text-error transition-colors shrink-0"
                      aria-label="Delete notification"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px]">delete</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
