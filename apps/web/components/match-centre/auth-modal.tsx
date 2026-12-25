"use client";

import { useEffect, useState } from "react";
import type { PublicUser } from "@krikbuzz/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IconX } from "@/components/ui/icons";
import { loginUser, signupUser } from "@/lib/live-match-client";

export function AuthModal({
  open,
  onClose,
  demoUser,
  isApiLive = false,
  onSignIn,
}: {
  open: boolean;
  onClose: () => void;
  demoUser: PublicUser;
  isApiLive?: boolean;
  onSignIn: (user: PublicUser, token?: string) => void;
}) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState(demoUser.name);
  const [email, setEmail] = useState(demoUser.email);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isApiLive) {
      onSignIn({
        id: demoUser.id,
        name: name.trim() || demoUser.name,
        email: email.trim() || demoUser.email,
        role: "fan",
      });
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      const result =
        mode === "signup"
          ? await signupUser({
              name: name.trim(),
              email: email.trim(),
              password,
            })
          : await loginUser({ email: email.trim(), password });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      onSignIn(result.data.user, result.data.token);
      setPassword("");
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="auth-modal-title"
              className="text-base font-semibold text-foreground"
            >
              {mode === "signup" ? "Create Krikbuzz Account" : "Sign in to Krikbuzz Live"}
            </h2>
            <p className="mt-1 text-xs text-foreground-muted">
              {isApiLive
                ? "Unlocks predictions, moderated fan chat, and admin controls."
                : "Offline mock sign-in — backend API not reachable."}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="h-8 w-8"
          >
            <IconX size={16} />
          </Button>
        </div>

        {isApiLive && (
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-surface-sunken p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                mode === "login"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-foreground-muted hover:text-foreground"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                mode === "signup"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-foreground-muted hover:text-foreground"
              }`}
            >
              Sign up
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          {(mode === "signup" || !isApiLive) && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-name"
                className="text-xs font-medium text-foreground-muted"
              >
                Display Name
              </label>
              <Input
                id="auth-name"
                autoFocus={mode === "signup" || !isApiLive}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mohan"
                required
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="auth-email"
              className="text-xs font-medium text-foreground-muted"
            >
              Email
            </label>
            <Input
              id="auth-email"
              type="email"
              autoFocus={isApiLive && mode === "login"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mohan@example.com"
              required
            />
          </div>

          {isApiLive && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="text-xs font-medium text-foreground-muted"
              >
                Password
              </label>
              <Input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                minLength={6}
                required
              />
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-wicket-border bg-pastel-rose px-3 py-2 text-xs text-wicket"
            >
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pt-2">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="flex-1"
              disabled={submitting}
            >
              {submitting
                ? "Please wait…"
                : !isApiLive
                  ? "Continue as Fan"
                  : mode === "signup"
                    ? "Create account"
                    : "Sign in"}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
