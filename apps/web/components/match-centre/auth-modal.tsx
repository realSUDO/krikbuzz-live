"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  PROFILE_AVATARS,
  type AvatarCode,
  type PublicUser,
} from "@krikbuzz/shared";
import { EASE_OUT_EXPO } from "@/lib/motion";
import { StretchPill } from "@/components/ui/stretch-pill";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IconX } from "@/components/ui/icons";
import { loginUser, signupUser } from "@/lib/live-match-client";
import { cn } from "@/lib/utils";

const SLIDE_VARIANTS = {
  enter: (direction: number) => ({
    x: direction > 0 ? 32 : -32,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -32 : 32,
    opacity: 0,
  }),
};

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
  const [signupStep, setSignupStep] = useState<1 | 2>(1);
  const [slideDir, setSlideDir] = useState(1);
  const [name, setName] = useState("");
  const [selectedAvatar, setSelectedAvatar] = useState<AvatarCode | null>(1);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const modeTabsRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onCloseRef.current();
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
  }, [open]);

  function handleClose() {
    setError(null);
    setSignupStep(1);
    setSlideDir(1);
    onClose();
  }

  function handleModeChange(next: "login" | "signup") {
    if (next === mode) return;
    setMode(next);
    setSignupStep(1);
    setSlideDir(1);
    setError(null);
  }

  function handleNextStep() {
    setError(null);
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setError("Please enter your display name.");
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setSlideDir(1);
    setSignupStep(2);
  }

  function handlePrevStep() {
    setError(null);
    setSlideDir(-1);
    setSignupStep(1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isApiLive) {
      setError("Live API is unreachable right now. Reconnect to sign in.");
      return;
    }

    // In signup flow, Enter on Slide 1 advances to Slide 2 (Avatar picker)
    if (mode === "signup" && signupStep === 1) {
      handleNextStep();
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
      setSignupStep(1);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  const isSignupAvatarStep = mode === "signup" && signupStep === 2;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="auth-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose();
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="kb-scroll max-h-[88dvh] w-full max-w-[360px] overflow-x-hidden overflow-y-auto rounded-2xl border border-border bg-surface shadow-2xl"
          >
            {/* Pastel Hero Header */}
            <div className="relative border-b border-pastel-sky-border bg-pastel-sky px-5 pt-5 pb-4">
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close sign in dialog"
                className="absolute top-3.5 right-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-surface/75 text-foreground-muted transition-colors hover:bg-surface hover:text-foreground"
              >
                <IconX size={16} />
              </button>

              <div className="pr-8">
                <h2
                  id="auth-modal-title"
                  className="text-[16px] font-bold leading-tight text-foreground"
                >
                  {mode === "signup"
                    ? isSignupAvatarStep
                      ? "Pick your avatar"
                      : "Create your account"
                    : "Welcome back"}
                </h2>
                <p className="mt-0.5 text-[12px] text-foreground-muted">
                  {isApiLive
                    ? mode === "signup"
                      ? isSignupAvatarStep
                        ? "How fans will see you in chat & rankings."
                        : "Enter your name, email & password to start."
                      : "Sign in for predictions, chat, and Ask AI."
                    : "Reconnect to the live server to sign in."}
                </p>
              </div>

              {isApiLive && (
                <div
                  ref={modeTabsRef}
                  className="relative mt-4 grid grid-cols-2 gap-1 rounded-xl bg-surface/70 p-1"
                >
                  <StretchPill
                    containerRef={modeTabsRef}
                    activeSelector='[aria-pressed="true"]'
                    activeKey={mode}
                    className="rounded-lg bg-surface shadow-xs"
                  />
                  {(["login", "signup"] as const).map((tab) => {
                    const active = mode === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleModeChange(tab)}
                        className={cn(
                          "relative z-10 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                          active
                            ? "text-foreground"
                            : "text-foreground-muted hover:text-foreground"
                        )}
                      >
                        {tab === "login" ? "Sign in" : "Sign up"}
                      </button>
                    );
                  })}
                </div>
              )}

              {isApiLive && mode === "signup" && (
                <div
                  aria-label={`Signup step ${signupStep} of 2`}
                  className="mt-3.5 flex items-center justify-center gap-2"
                >
                  {([1, 2] as const).map((step) => {
                    const active = signupStep === step;
                    return (
                      <motion.button
                        key={step}
                        type="button"
                        onClick={() => {
                          if (step === 1 && signupStep === 2) handlePrevStep();
                        }}
                        disabled={step === 2 || signupStep === 1}
                        aria-label={`Step ${step} of 2`}
                        aria-current={active ? "step" : undefined}
                        initial={false}
                        animate={{
                          width: active ? 28 : 16,
                          opacity: active ? 1 : 0.45,
                        }}
                        transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                        className={cn(
                          "h-[3.5px] rounded-full transition-colors",
                          active ? "bg-lime" : "bg-foreground/45",
                          step === 1 && signupStep === 2 && "cursor-pointer hover:opacity-75"
                        )}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              noValidate={mode === "signup" && signupStep === 1}
              className="overflow-x-hidden p-5"
            >
              <AnimatePresence mode="wait" custom={slideDir} initial={false}>
                {mode === "login" || !isApiLive ? (
                  <motion.div
                    key="auth-login-slide"
                    custom={slideDir}
                    variants={SLIDE_VARIANTS}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="space-y-3.5"
                  >
                    {!isApiLive && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-name"
                          className="text-xs font-semibold text-foreground-muted"
                        >
                          Display Name
                        </label>
                        <Input
                          id="auth-name"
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
                        autoFocus={isApiLive}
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
                            : "Sign in"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="rounded-xl"
                        onClick={handleClose}
                      >
                        Cancel
                      </Button>
                    </div>
                  </motion.div>
                ) : signupStep === 1 ? (
                  <motion.div
                    key="auth-signup-step-1"
                    custom={slideDir}
                    variants={SLIDE_VARIANTS}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="space-y-3.5"
                  >
                    <div className="space-y-1.5">
                      <label
                        htmlFor="auth-name"
                        className="text-xs font-semibold text-foreground-muted"
                      >
                        Display Name
                      </label>
                      <Input
                        id="auth-name"
                        autoFocus
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={80}
                        placeholder="Your display name"
                        required
                      />
                    </div>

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
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        required
                      />
                    </div>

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
                      >
                        Continue →
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="rounded-xl"
                        onClick={handleClose}
                      >
                        Cancel
                      </Button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="auth-signup-step-2"
                    custom={slideDir}
                    variants={SLIDE_VARIANTS}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="space-y-4"
                  >
                    <div className="flex flex-col items-center gap-1.5 text-center">
                      <Avatar
                        name={name.trim() || "Fan"}
                        src={selectedAvatar}
                        highlight
                        className="h-16 w-16 text-lg shadow-sm"
                      />
                      <p className="max-w-full truncate text-sm font-bold text-foreground">
                        {name.trim() || "Fan"}
                      </p>
                    </div>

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
                              "flex flex-col items-center gap-1.5 rounded-xl border p-2.5 transition-all",
                              selected
                                ? "border-lime bg-lime-soft shadow-xs ring-1 ring-lime-border"
                                : "border-border bg-surface-sunken hover:border-border-strong"
                            )}
                          >
                            <Avatar
                              name={av.label}
                              src={av.code}
                              className="h-11 w-11"
                            />
                            <span
                              className={cn(
                                "text-[10.5px] font-semibold",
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
                          "flex flex-col items-center gap-1.5 rounded-xl border p-2.5 transition-all",
                          selectedAvatar === null
                            ? "border-lime bg-lime-soft shadow-xs ring-1 ring-lime-border"
                            : "border-border bg-surface-sunken hover:border-border-strong"
                        )}
                      >
                        <Avatar
                          name={name.trim() || "Fan"}
                          className="h-11 w-11 text-xs"
                        />
                        <span
                          className={cn(
                            "text-[10.5px] font-semibold",
                            selectedAvatar === null
                              ? "text-lime"
                              : "text-foreground-muted"
                          )}
                        >
                          Initials
                        </span>
                      </button>
                    </div>

                    {error && (
                      <p
                        role="alert"
                        className="rounded-xl border border-wicket-border bg-wicket-soft px-3 py-2 text-xs text-wicket"
                      >
                        {error}
                      </p>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="rounded-xl px-4"
                        onClick={handlePrevStep}
                        disabled={submitting}
                      >
                        ← Back
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        className="flex-1 rounded-xl font-semibold"
                        disabled={submitting}
                      >
                        {submitting ? "Creating…" : "Create account"}
                      </Button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
