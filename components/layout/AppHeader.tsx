"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LiveClock from "./LiveClock";
import StationDropdown from "./StationDropdown";
import NotificationsPanel from "./NotificationsPanel";
import AccountMenu from "./AccountMenu";
import { HEADER_NAV_ITEMS, isNavActive } from "@/lib/headerNav";
import { ROLE_LABELS } from "@/lib/mockAuth";
import { useAuth } from "@/lib/AuthContext";
import { useNotifications } from "@/lib/NotificationsContext";
import { useStationContext } from "@/lib/StationContext";
import { PAGE_CONTAINER } from "@/lib/layout";

const CONNECTION = {
  open: { label: "LIVE", text: "text-emerald-400", box: "bg-emerald-500/10 border-emerald-500/20", dot: "bg-emerald-400 animate-pulse", title: undefined },
  connecting: { label: "CONNECTING", text: "text-amber-400", box: "bg-amber-500/10 border-amber-500/20", dot: "bg-amber-400", title: undefined },
  closed: {
    label: "DISCONNECTED",
    text: "text-red-400",
    box: "bg-red-500/10 border-red-500/20",
    dot: "bg-red-400",
    title: "Live data connection lost – reconnecting. Values may be out of date.",
  },
};

/** The real WebSocket state. Once a connection has failed it stays
 * DISCONNECTED until one opens, instead of flickering on every retry. */
function ConnectionPill() {
  const { socketState, status } = useStationContext();
  const tried = useRef(false);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    if (socketState === "open") setLost(false);
    else if (socketState === "closed" && tried.current) setLost(true);
    if (socketState !== "closed") tried.current = true;
  }, [socketState]);

  // With no station list there is nothing to connect to.
  const unreachable = status === "error" || status === "offline";
  const shown = socketState === "open" ? "open" : lost || unreachable ? "closed" : "connecting";
  const c = CONNECTION[shown];

  return (
    <span
      role="status"
      title={c.title}
      className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-mono text-[10px] font-medium ${c.box} ${c.text}`}
    >
      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      {c.label}
      {c.title && <span className="sr-only">. {c.title}</span>}
    </span>
  );
}

/** Header and primary nav in one bar. Nav entries come from lib/headerNav.ts. */
export default function AppHeader() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const [showNotifications, setShowNotifications] = useState(false);
  const visibleNavItems = HEADER_NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <header className="sticky top-0 z-50 w-full bg-[#090d16]/95 backdrop-blur-md border-b border-border-line">
      <div className={`${PAGE_CONTAINER} h-20 flex items-center justify-between gap-3`}>
        {/* Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/10 border border-cyan-500/30 flex items-center justify-center text-primary-container shadow-[0_0_15px_rgba(0,229,255,0.15)] shrink-0">
            <span aria-hidden="true" className="material-symbols-outlined text-[22px]">radar</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-sm font-bold tracking-tight text-white uppercase">
              Y-NAXII Meteorological
            </span>
            <ConnectionPill />
          </div>
        </div>

        {/* Center nav tabs */}
        <nav className="hidden lg:flex items-center gap-1 bg-card-bg p-1 rounded-xl border border-border-line shrink-0">
          {visibleNavItems.map((item) => {
            const active = isNavActive(pathname, item.href);
            return (
              <Link
                key={item.dataPath}
                href={item.href}
                data-path={item.dataPath}
                aria-current={active ? "page" : undefined}
                className={`px-2.5 py-1 rounded-lg font-mono text-xs tracking-wide whitespace-nowrap transition-colors ${
                  active
                    ? "bg-cyan-500/15 text-primary-container font-semibold border border-cyan-500/20 shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right utility cluster */}
        <div className="flex items-center gap-2.5 min-w-0">
          <StationDropdown />
          <LiveClock />

          <div className="hidden 2xl:flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/20 text-secondary font-mono text-xs font-semibold">
            <span aria-hidden="true" className="material-symbols-outlined text-[15px]">shield</span>
            <span>{ROLE_LABELS[user.role]}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowNotifications(true)}
            className="relative w-9 h-9 rounded-xl bg-card-bg border border-border-line hover:border-slate-600 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
            aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
            aria-haspopup="dialog"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">notifications</span>
            {unreadCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-rose-500 ring-2 ring-[#090d16] text-white font-mono text-[10px] font-bold flex items-center justify-center"
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          <AccountMenu />
        </div>
      </div>

      {showNotifications && <NotificationsPanel onClose={() => setShowNotifications(false)} />}
    </header>
  );
}
