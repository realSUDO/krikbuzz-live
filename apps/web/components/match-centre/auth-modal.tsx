"use client";

import { useEffect, useState } from "react";
import type { PublicUser } from "@krikbuzz/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IconX } from "@/components/ui/icons";

export function AuthModal({
  open,
  onClose,
  demoUser,
  onSignIn,
}: {
  open: boolean;
  onClose: () => void;
  demoUser: PublicUser;
  onSignIn: (user: PublicUser) => void;
}) {
  const [name, setName] = useState(demoUser.name);
  const [email, setEmail] = useState(demoUser.email);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSignIn({
      id: demoUser.id,
      name: name.trim() || demoUser.name,
      email: email.trim() || demoUser.email,
      role: "fan",
    });
    onClose();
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
              Sign in to Krikbuzz Live
            </h2>
            <p className="mt-1 text-xs text-foreground-muted">
              Stage 2 mock sign-in — unlocks predictions, chat, and Ask the Match.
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="mock-name"
              className="text-xs font-medium text-foreground-muted"
            >
              Display Name
            </label>
            <Input
              id="mock-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mohan"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mock-email"
              className="text-xs font-medium text-foreground-muted"
            >
              Email
            </label>
            <Input
              id="mock-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mohan@example.com"
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <Button type="submit" variant="primary" size="lg" className="flex-1">
              Continue as Fan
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
