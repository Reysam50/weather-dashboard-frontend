/** Shown whenever the server gave no response at all. */
export const NETWORK_ERROR_MESSAGE = "Check your network and try again.";

export const PASSWORD_HINT =
  "Use at least 8 characters. Avoid common passwords, all-number passwords and your email.";

/**
 * Where to go after signing in. Only same-site paths are accepted.
 *   "/reports?station=2"  -> "/reports?station=2"
 *   null, "reports"       -> "/dashboard"
 *   "//evil.com"          -> "/dashboard"
 *   "/\\evil.com"         -> "/dashboard"  (browsers read \ as /)
 *   "https://evil.com"    -> "/dashboard"
 *   "/login?next=/admin"  -> "/dashboard"
 */
export function safeNextPath(next: string | null): string {
  const fallback = "/dashboard";
  if (!next || !next.startsWith("/")) return fallback;
  const base = "http://same-site.invalid";
  try {
    const url = new URL(next, base);
    if (url.origin !== base || url.pathname.startsWith("//")) return fallback;
    if (url.pathname === "/login" || url.pathname.startsWith("/login/")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
