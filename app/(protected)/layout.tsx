"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import AppHeader from "@/components/layout/AppHeader";
import MobileNav from "@/components/layout/MobileNav";
import { apiFetch, ApiError } from "@/lib/api";
import { StationProvider } from "@/lib/StationContext";
import { AdminSettingsProvider } from "@/lib/AdminSettingsContext";
import NavigationProgress from "@/components/layout/NavigationProgress";
import { AuthProvider, type AuthUser } from "@/lib/AuthContext";
import { NotificationsProvider } from "@/lib/NotificationsContext";
import { getMockSession } from "@/lib/mockSession";
import ChangePasswordModal from "@/components/auth/ChangePasswordModal";
import PageLoader from "@/components/layout/PageLoader";
import { PAGE_CONTAINER } from "@/lib/layout";
import { roleCanOpen } from "@/lib/headerNav";

/**
 * Shared shell for every logged-in screen.
 *
 * Auth guard: calls GET /auth/me on mount, per system-architecture.md §5
 * and api-specification.md §2. Distinguishes two different failure cases,
 * since there's no backend yet:
 * - A real 401 ("you are not logged in") → redirect to /login.
 * - A network error (no backend reachable yet) → check for a dev-mode
 *   mock session instead (lib/mockSession.ts, set by actually logging in
 *   on /login with the NEXT_PUBLIC_DEV_LOGIN_* account) — if one exists,
 *   use it; if not, this is genuinely "not logged in," so redirect to
 *   /login same as a real 401. Previously this branch granted access
 *   unconditionally via a hardcoded fallback user regardless of whether
 *   you'd ever logged in at all — fixed, since "am I logged in?" needs a
 *   real answer even before a backend exists.
 *
 * The successful response is now kept (not just used for the redirect
 * check) and provided via AuthContext, so every screen reads the real
 * role/station-scope from lib/AuthContext.tsx's useAuth() instead of the
 * old hardcoded CURRENT_ROLE constant.
 *
 * First-login forced password change (11-screen-sync/login.md §3): GET
 * /auth/me now also returns `must_change_password`. While it's true (an
 * admin just created this account with a temp password), the app shell —
 * header, nav, and every context provider that would fire API calls — is
 * NOT rendered at all. Only the non-dismissable ChangePasswordModal is,
 * until the change succeeds and the flag is dropped locally. This is UX
 * enforcement only; the backend still accepts requests with the temp
 * password (it doesn't block other endpoints), which is an accepted
 * limitation for this phase.
 *
 * Route gating: which role may open which screen comes from lib/headerNav.ts
 * (roleCanOpen). A blocked screen is never rendered: PageLoader shows until
 * the redirect to /dashboard happens. This is a client-side convenience; the
 * backend is the security boundary.
 */
type AuthState = "checking" | "ready";

/** Shape of GET /auth/me. `must_change_password` is snake_case on the wire
 * (Django); it's mapped to AuthUser.mustChangePassword below. Optional so
 * the app still works against a backend that hasn't shipped the field yet
 * (treated as false). */
interface MeResponse {
  id: string;
  email: string;
  name?: string;
  role: AuthUser["role"];
  stations: string[] | "all";
  must_change_password?: boolean;
}

export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [authState, setAuthState] = useState<AuthState>("checking");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isRealSession, setIsRealSession] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const toLogin = () => router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);

    apiFetch<MeResponse>("/auth/me")
      .then((me) => {
        if (cancelled) return;
        setUser({
          id: me.id,
          email: me.email,
          name: me.name,
          role: me.role,
          stations: me.stations,
          mustChangePassword: me.must_change_password === true,
        });
        setIsRealSession(true);
        setAuthState("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          toLogin();
          return;
        }
        // No backend reachable — check for a dev-mode mock session
        // (only exists if you actually logged in on /login) before
        // deciding whether that counts as "logged in."
        const mockSession = getMockSession();
        if (!mockSession) {
          toLogin();
          return;
        }
        setUser({ ...mockSession, mustChangePassword: false });
        setIsRealSession(false);
        setAuthState("ready");
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  const blocked = user !== null && !roleCanOpen(user.role, pathname);

  useEffect(() => {
    if (authState === "ready" && blocked) router.replace("/dashboard");
  }, [authState, blocked, router]);

  if (authState === "checking" || !user) {
    return <PageLoader fullScreen />;
  }

  if (user.mustChangePassword) {
    return (
      <ChangePasswordModal
        forced
        onClose={() => setUser((u) => (u ? { ...u, mustChangePassword: false } : u))}
      />
    );
  }

  return (
    <AuthProvider user={user} isRealSession={isRealSession}>
      {/* Settings sit above the station store, which reads the offline duration. */}
      <AdminSettingsProvider>
        <StationProvider>
          <NotificationsProvider>
            {/* Top progress bar the moment any link is clicked, until the new
                screen renders — see NavigationProgress.tsx. */}
            <NavigationProgress />
            {/* AppHeader now carries the primary nav tabs itself (the redesign
                merges what used to be AppHeader + AppNav into one bar) — see
                AppHeader.tsx's comment. AppNav.tsx is gone; MobileNav still
                covers small screens on its own, from lib/navigation.ts. */}
            <AppHeader />
            {/* pb-24 leaves room for the fixed mobile bottom nav so it never
                covers the last bit of content on small screens; lg:pb-6 removes
                that extra space once MobileNav is hidden. PAGE_CONTAINER is the
                exact same max-width + padding AppHeader uses, so the header and
                this content area always line up — see lib/layout.ts. */}
            <main className={`${PAGE_CONTAINER} py-8 pb-24 lg:pb-8`}>
              {blocked ? <PageLoader /> : children}
            </main>
            <MobileNav />
          </NotificationsProvider>
        </StationProvider>
      </AdminSettingsProvider>
    </AuthProvider>
  );
}