"use client";

import { useEffect, useRef, useState } from "react";
import {
  PROFILE_AVATARS,
  type AvatarCode,
  type PublicUser,
} from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IconX } from "@/components/ui/icons";
import { loginUser, signupUser } from "@/lib/live-match-client";
import { cn } from "@/lib/utils";

export function AuthModal({
  open,
  onClose,
  isApiLive = false,
  onSignIn,
}: {
  open: boolean;
  onClose: () => void;
  isApiLive?: boolean;
  onSignIn: (user: PublicUser, token?: string) => void;
}) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [selectedAvatar, setSelectedAvatar] = useState<AvatarCode | null>(1);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isApiLive) {
      setError("Live API is unreachable right now. Reconnect to sign in.");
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
              image: selectedAvatar,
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
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/45 p-3 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        ref={dialogRef}
        className="kb-scroll max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-border bg-surface shadow-2xl"
      >
        {/* Pastel Hero Header */}
        <div className="relative border-b border-pastel-sky-border bg-pastel-sky px-5 pt-5 pb-4">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="absolute top-3.5 right-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-surface/75 text-foreground-muted transition-colors hover:bg-surface hover:text-foreground"
          >
            <IconX size={16} />
          </button>

          <div className="flex items-center gap-3 pr-8">
            {mode === "signup" && (
              <Avatar
                name={name.trim() || "Fan"}
                src={selectedAvatar}
                className="h-12 w-12 text-sm ring-2 ring-surface shadow-sm"
              />
            )}
            <div className="min-w-0">
              <h2
                id="auth-modal-title"
                className="text-[16px] font-bold leading-tight text-foreground"
              >
                {mode === "signup" ? "Join Krikbuzz Live" : "Welcome back"}
              </h2>
              <p className="mt-0.5 text-[12px] text-foreground-muted">
                {isApiLive
                  ? mode === "signup"
                    ? "Pick your name & avatar to play and chat."
                    : "Sign in for predictions, chat, and Ask AI."
                  : "Reconnect to the live server to sign in."}
              </p>
            </div>
          </div>

          {isApiLive && (
            <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-surface/70 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                  mode === "login"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-foreground-muted hover:text-foreground"
                )}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                }}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                  mode === "signup"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-foreground-muted hover:text-foreground"
                )}
              >
                Sign up
              </button>
            </div>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-5">
          {mode === "signup" && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground-muted">
                Choose Avatar
              </p>
              <div className="grid grid-cols-3 gap-2">
                {PROFILE_AVATARS.map((av) => {
                  const selected = selectedAvatar === av.code;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setSelectedAvatar(av.code)}
                      aria-pressed={selected}
                      aria-label={`Choose ${av.label} avatar`}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-xl border p-2 transition-all",
                        selected
                          ? "border-lime bg-lime-soft shadow-xs ring-1 ring-lime-border"
                          : "border-border bg-surface-sunken hover:border-border-strong"
                      )}
                    >
                      <Avatar
                        name={av.label}
                        src={av.code}
                        className="h-10 w-10"
                      />
                      <span
                        className={cn(
                          "text-[10px] font-semibold",
                          selected ? "text-lime" : "text-foreground-muted"
                        )}
                      >
                        {av.label}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setSelectedAvatar(null)}
                  aria-pressed={selectedAvatar === null}
                  aria-label="Use initials avatar"
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl border p-2 transition-all",
                    selectedAvatar === null
                      ? "border-lime bg-lime-soft shadow-xs ring-1 ring-lime-border"
                      : "border-border bg-surface-sunken hover:border-border-strong"
                  )}
                >
                  <Avatar
                    name={name.trim() || "Fan"}
                    className="h-10 w-10 text-xs"
                  />
                  <span
                    className={cn(
                      "text-[10px] font-semibold",
                      selectedAvatar === null ? "text-lime" : "text-foreground-muted"
                    )}
                  >
                    Initials
                  </span>
                </button>
              </div>
            </div>
          )}

          {(mode === "signup" || !isApiLive) && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-name"
                className="text-xs font-semibold text-foreground-muted"
              >
                Display Name
              </label>
              <Input
                id="auth-name"
                autoFocus={mode === "signup"}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                placeholder="Your display name"
                required
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="auth-email"
              className="text-xs font-semibold text-foreground-muted"
            >
              Email
            </label>
            <Input
              id="auth-email"
              type="email"
              autoFocus={isApiLive && mode === "login"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>

          {isApiLive && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="text-xs font-semibold text-foreground-muted"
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
              className="rounded-xl border border-wicket-border bg-wicket-soft px-3 py-2 text-xs text-wicket"
            >
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1.5">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="flex-1 rounded-xl font-semibold"
              disabled={submitting || !isApiLive}
            >
              {submitting
                ? "Please wait…"
                : !isApiLive
                  ? "Unavailable offline"
                  : mode === "signup"
                    ? "Create account"
                    : "Sign in"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="rounded-xl"
              onClick={onClose}
            >
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
