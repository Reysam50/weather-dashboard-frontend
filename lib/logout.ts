import { apiFetch } from "./api";
import { clearMockSession } from "./mockSession";

/** Cache written by lib/adminSettings.ts. */
const ADMIN_SETTINGS_KEY = "admin-settings";

/**
 * Single place that signs the user out (POST /auth/logout), shared by the
 * account menu and the forced password-change screen.
 *
 * The backend call is best-effort: a failure must never leave the user stuck
 * "logged in", so the local session data is cleared in `finally`. Per-user
 * preferences (notifications:v1:*, map-layer:v1:*) are deliberately kept.
 *
 * Callers are responsible for navigating to /login afterwards.
 */
export async function signOut(): Promise<void> {
  try {
    await apiFetch("/auth/logout", { method: "POST" });
  } catch {
    // Ignore — see above.
  } finally {
    clearMockSession();
    try {
      window.localStorage.removeItem(ADMIN_SETTINGS_KEY);
    } catch {
      // Storage blocked — nothing was cached.
    }
  }
}
