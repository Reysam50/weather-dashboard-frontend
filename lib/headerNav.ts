import type { Role } from "./mockAuth";

/**
 * The one list of top-level destinations, used by the header tabs, the mobile
 * bottom nav and the route gate in app/(protected)/layout.tsx.
 */
export interface HeaderNavItem {
  href: string;
  label: string;
  /** Material Symbols icon name. */
  icon: string;
  dataPath: string;
  roles: Role[];
}

const EVERYONE: Role[] = ["station_operator", "administrator", "technical_team"];
const STAFF: Role[] = ["administrator", "technical_team"];

export const HEADER_NAV_ITEMS: HeaderNavItem[] = [
  { href: "/dashboard", label: "Live", icon: "sensors", dataPath: "live-dashboard", roles: EVERYONE },
  { href: "/compare", label: "Compare", icon: "compare_arrows", dataPath: "multi-station-comparison", roles: STAFF },
  { href: "/reports", label: "Reports", icon: "description", dataPath: "reports-export", roles: EVERYONE },
  { href: "/stations", label: "Map", icon: "map", dataPath: "station-management-map", roles: STAFF },
  { href: "/admin", label: "Admin", icon: "admin_panel_settings", dataPath: "admin-access-control", roles: STAFF },
];

/** True on the destination itself and on anything below it.
 *    ("/admin", "/admin") -> true    ("/admin/users", "/admin") -> true
 *    ("/administrator", "/admin") -> false */
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Paths that aren't in the list are open to every signed-in user.
 *    ("station_operator", "/compare") -> false
 *    ("station_operator", "/reports") -> true
 *    ("administrator", "/stations/1") -> true */
export function roleCanOpen(role: Role, pathname: string): boolean {
  const item = HEADER_NAV_ITEMS.find((i) => isNavActive(pathname, i.href));
  return !item || item.roles.includes(role);
}
