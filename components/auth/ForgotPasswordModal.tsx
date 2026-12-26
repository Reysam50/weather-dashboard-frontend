"use client";

import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { NETWORK_ERROR_MESSAGE } from "@/lib/authHelpers";

const RESEND_SECONDS = 60;

function sendErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return NETWORK_ERROR_MESSAGE;
  if (err.status === 429) return "Too many requests. Wait a minute and try again.";
  if (err.status >= 500) {
    return "The server couldn't send the email right now. Please try again later or contact your administrator.";
  }
  return "The request couldn't be sent. Please try again later or contact your administrator.";
}

/**
 * Logged-out password recovery: POST /auth/forgot-password. A successful
 * request always shows the same wording, so it never reveals whether an email
 * is registered. Failed requests show the real error.
 */
export default function ForgotPasswordModal({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function send(address: string) {
    setError(null);
    setIsSubmitting(true);
    try {
      await apiFetch("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: address }),
      });
      setSentTo(address);
      setCooldown(RESEND_SECONDS);
    } catch (err) {
      setError(sendErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError("Enter a valid email address.");
      return;
    }
    void send(address);
  }

  const errorBox = error && (
    <div role="alert" className="p-3 rounded-xl bg-error/10 border border-error/25 text-error text-sm">
      {error}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-sm bg-card-bg border border-border-hover rounded-2xl shadow-2xl">
        <div className="p-5 border-b border-border-line flex items-start justify-between">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary text-[20px]">key_off</span>
              Forgot Password
            </h2>
          </div>
          <button type="button" onClick={onClose} className="text-on-surface-variant hover:text-white transition-colors" aria-label="Close">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {sentTo ? (
          <div className="p-5 space-y-4">
            <div role="status" className="p-3 rounded-xl bg-primary-container/10 border border-primary-container/25 text-primary-container text-sm flex items-start gap-2">
              <span className="material-symbols-outlined text-[18px] mt-0.5">mail</span>
              <span>
                If an account exists for {sentTo}, you&apos;ll receive an email with instructions to reset
                your password shortly.
              </span>
            </div>
            <p className="text-[11px] font-mono text-on-surface-variant">
              Didn&apos;t get anything after a few minutes? Check your spam folder, or contact your
              administrator.
            </p>
            {errorBox}
            <button
              type="button"
              onClick={() => void send(sentTo)}
              disabled={isSubmitting || cooldown > 0}
              className="w-full py-2.5 rounded-lg border border-border-line text-sm text-white hover:border-cyan-400 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? "Sending…" : cooldown > 0 ? `Send again in ${cooldown} s` : "Send again"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-lg bg-primary-container text-slate-950 font-bold text-sm hover:bg-primary transition-colors"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4">
            <p className="text-xs text-on-surface-variant">
              Enter your email address. If it matches an account, we&apos;ll send password reset
              instructions there.
            </p>
            {errorBox}
            <label className="block">
              <span className="text-xs font-mono font-semibold text-slate-300 block mb-1.5">
                Email Address
              </span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="username"
                autoFocus
                required
                className="w-full bg-[#080c14] border border-border-line rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 rounded-lg bg-primary-container text-slate-950 font-bold text-sm hover:bg-primary transition-colors disabled:opacity-60"
            >
              {isSubmitting ? "Sending…" : "Send Reset Instructions"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}