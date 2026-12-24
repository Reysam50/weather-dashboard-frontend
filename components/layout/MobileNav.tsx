"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HEADER_NAV_ITEMS, isNavActive } from "@/lib/headerNav";
import { useAuth } from "@/lib/AuthContext";

/** Fixed bottom nav for small screens: the same destinations as the header. */
export default function MobileNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const visibleItems = HEADER_NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <nav className="glass border-t border-white/10 fixed bottom-0 left-0 right-0 lg:hidden z-50">
      <div className="flex justify-around py-2">
        {visibleItems.map((item) => {
          const active = isNavActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center p-2 ${active ? "text-blue-400" : "text-gray-400"}`}
            >
              <span aria-hidden="true" className="material-symbols-outlined">{item.icon}</span>
              <span className="text-xs mt-1">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
