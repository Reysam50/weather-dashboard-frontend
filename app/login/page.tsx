"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { tryMockLogin } from "@/lib/mockSession";
import { NETWORK_ERROR_MESSAGE, safeNextPath } from "@/lib/authHelpers";
import ForgotPasswordModal from "@/components/auth/ForgotPasswordModal";
import PasswordField from "@/components/auth/PasswordField";
import WeatherStationIllustration from "@/components/auth/WeatherStationIllustration";

const INPUT_CLASS =
  "w-full bg-[#080c14] border border-border-line rounded-lg px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 disabled:opacity-60";

const LABEL_CLASS = "text-xs font-mono font-semibold text-slate-300 flex items-center gap-1.5 mb-1.5";

function signInErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return NETWORK_ERROR_MESSAGE;
  if (err.status === 401) return "Incorrect email or password.";
  if (err.status === 429) return "Too many sign-in attempts. Wait a minute and try again.";
  if (err.status >= 500) return "The server had a problem. Please try again in a moment.";
  return "Sign-in failed. Please try again.";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);

  // Read from window.location (not useSearchParams) so no Suspense boundary is needed.
  useEffect(() => {
    setSessionExpired(new URLSearchParams(window.location.search).get("reason") === "expired");
    router.prefetch("/dashboard");
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSessionExpired(false);
    setIsSubmitting(true);
    const destination = safeNextPath(new URLSearchParams(window.location.search).get("next"));

    try {
      await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, remember: rememberMe }),
      });
    } catch (err) {
      // A 401 or 429 is a real answer from the backend, so the dev mock is never
      // tried for those. tryMockLogin always returns null in production.
      const answered = err instanceof ApiError && (err.status === 401 || err.status === 429);
      if (answered || !tryMockLogin(email, password)) {
        setError(signInErrorMessage(err));
        setIsSubmitting(false);
        return;
      }
    }
    // isSubmitting stays true until the next page takes over.
    router.push(destination);
  }

  return (
    <div className="min-h-screen flex flex-col px-4 py-6 gap-4">
      {/* Header bar */}
      <div className="max-w-6xl w-full mx-auto flex items-center gap-3 bg-card-bg border border-border-line rounded-2xl px-5 py-4">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/10 border border-cyan-500/30 flex items-center justify-center text-primary-container flex-shrink-0">
          <span className="material-symbols-outlined text-[24px]">radar</span>
        </div>
        <div>
          <span className="block text-sm font-bold tracking-tight text-white uppercase">
            Y-NAXII Meteorological Intelligence
          </span>
          <span className="text-[11px] font-mono text-on-surface-variant">
            Automatic Weather Station (AWS) Telemetry Network
          </span>
        </div>
      </div>

      {/* Main grid */}
      <div className="max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 flex-1">
        {/* Left column: decoration only, hidden on small screens */}
        <div className="hidden lg:flex flex-col gap-4">
          <div className="bg-card-bg rounded-xl border border-border-line p-4 overflow-hidden">
            <WeatherStationIllustration />
            <span className="font-mono text-[10px] text-on-surface-variant block text-center mt-2">
              Observation Site
            </span>
          </div>
        </div>

        {/* Right column: sign-in card */}
        <div className="bg-card-bg rounded-2xl border border-border-line p-6 flex flex-col gap-5">
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">Sign in</h1>
            <p className="text-sm text-on-surface-variant mt-1">
              Use your email address and password to open the weather dashboard.
            </p>
          </div>

          {sessionExpired && (
            <div role="status" className="p-3 rounded-xl bg-card-bg-subtle border border-border-line text-secondary text-sm">
              Your session expired. Please sign in again.
            </div>
          )}

          <div aria-live="assertive">
            {error && (
              <div role="alert" className="p-3 rounded-xl bg-error/10 border border-error/25 text-error text-sm">
                {error}
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} aria-busy={isSubmitting} className="flex flex-col gap-4">
            <fieldset disabled={isSubmitting} className="contents">
              <div>
                <label htmlFor="login-email" className={LABEL_CLASS}>
                  <span className="material-symbols-outlined text-[15px] text-primary-container" aria-hidden="true">mail</span>
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                  autoComplete="username"
                  placeholder="name@example.com"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="login-password" className={LABEL_CLASS}>
                  <span className="material-symbols-outlined text-[15px] text-primary-container" aria-hidden="true">lock</span>
                  Password
                </label>
                <PasswordField
                  id="login-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2">
                <label className="flex items-center gap-2 cursor-pointer" title="Keeps you signed in for longer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  <span className="text-xs text-on-surface-variant">Keep me signed in on this device</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotPassword(true)}
                  className="text-xs font-mono text-primary-container hover:text-primary underline underline-offset-2"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-primary-container hover:bg-primary text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSubmitting && (
                  <span className="w-4 h-4 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" aria-hidden="true" />
                )}
                {isSubmitting ? "Signing in…" : "Sign in"}
              </button>
            </fieldset>
          </form>
        </div>
      </div>

      <div className="max-w-6xl w-full mx-auto bg-[#080c14] border border-border-line rounded-xl px-5 py-3">
        <p className="text-[11px] font-mono text-on-surface-variant leading-relaxed">
          For authorised users only. If you need an account or can&apos;t sign in, contact your
          administrator.
        </p>
      </div>

      {showForgotPassword && <ForgotPasswordModal onClose={() => setShowForgotPassword(false)} />}
    </div>
  );
}
