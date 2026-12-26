"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  normalizeAvatarCode,
  PROFILE_AVATARS,
  type AvatarCode,
  type PublicUser,
} from "@krikbuzz/shared";
import { EASE_OUT_EXPO, SPRING_DRAWER } from "@/lib/motion";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  IconMoon,
  IconSun,
  IconUser,
  IconVolume,
  IconVolumeOff,
  IconX,
} from "@/components/ui/icons";
import { updateProfileApi } from "@/lib/live-match-client";
import {
  isSoundMuted,
  playSound,
  subscribeSoundMuted,
  toggleSoundMuted,
} from "@/lib/sound";
import { cn } from "@/lib/utils";

function getCurrentResolvedTheme(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function toggleThemeWithTransition(): "light" | "dark" {
  const current = getCurrentResolvedTheme();
  const next: "light" | "dark" = current === "dark" ? "light" : "dark";
  const root = document.documentElement;
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => unknown;
  };

  if (!reducedMotion && typeof doc.startViewTransition === "function") {
    const t = doc.startViewTransition(() => {
      root.dataset.theme = next;
    }) as { ready?: Promise<void>; finished?: Promise<void> };
    t.ready?.catch(() => {});
    t.finished?.catch(() => {});
  } else {
    root.dataset.theme = next;
  }

  try {
    window.localStorage.setItem("krikbuzz_theme", next);
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function ProfileMenu({
  user,
  authToken,
  open,
  onClose,
  onUserUpdated,
  onOpenAuth,
  onSignOut,
}: {
  user: PublicUser | null;
  authToken: string | null;
  open: boolean;
  onClose: () => void;
  onUserUpdated: (updated: PublicUser) => void;
  onOpenAuth?: () => void;
  onSignOut: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(user?.name ?? "");
  const [draftImage, setDraftImage] = useState<AvatarCode | null>(
    () => normalizeAvatarCode(user?.image ?? null) ?? null
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [muted, setMuted] = useState<boolean>(false);
  const [isDesktop, setIsDesktop] = useState<boolean>(false);
  const mobilePanelRef = useRef<HTMLDivElement | null>(null);
  const desktopPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setTheme(getCurrentResolvedTheme());
      setMuted(isSoundMuted());
    });
    return subscribeSoundMuted(setMuted);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!open || isDesktop) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, isDesktop]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (mobilePanelRef.current?.contains(target)) return;
      if (desktopPanelRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest("[data-profile-trigger]")) {
        return;
      }
      onClose();
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const trimmed = draftName.trim();
    if (!trimmed) {
      setSaveError("Display name cannot be empty.");
      return;
    }
    if (!authToken) {
      setSaveError("Sign in again to update your profile.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const res = await updateProfileApi(authToken, {
        name: trimmed,
        image: draftImage,
      });
      if (!res.ok) {
        setSaveError(res.error);
        return;
      }
      onUserUpdated(res.data.user);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  function handleThemeSwitch() {
    setTheme(toggleThemeWithTransition());
    playSound("theme_switch");
  }

  function handleSoundSwitch() {
    setMuted(toggleSoundMuted());
  }

  const isDark = theme === "dark";
  const isEditing = Boolean(user) && editing;

  const menuBody = (
    <div className="flex h-full flex-col bg-surface">
      {/* Pastel Hero Header */}
      <div className="relative border-b border-pastel-sky-border bg-pastel-sky px-5 pt-5 pb-5">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className="absolute top-3.5 right-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-surface/75 text-foreground-muted transition-colors hover:bg-surface hover:text-foreground"
        >
          <IconX size={16} />
        </button>

        {!user ? (
          <div className="flex items-center gap-3.5 pr-8">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface text-lime ring-2 ring-surface shadow-sm"
            >
              <IconUser size={22} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold leading-tight text-foreground">
                Guest Fan
              </p>
              <p className="mt-0.5 text-[12px] text-foreground-muted">
                Sign in to predict, chat &amp; ask AI
              </p>
            </div>
          </div>
        ) : isEditing ? (
          <div className="flex flex-col items-center gap-2 pt-1 text-center">
            <Avatar
              name={draftName || user.name}
              src={draftImage}
              className="h-16 w-16 text-lg ring-2 ring-surface shadow-sm"
            />
            <p className="text-[13.5px] font-bold text-foreground">
              Edit Profile
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-3.5 pr-8">
            <Avatar
              name={user.name}
              src={user.image}
              className="h-14 w-14 text-base ring-2 ring-surface shadow-sm"
            />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold leading-tight text-foreground">
                {user.name}
              </p>
              <p className="mt-0.5 truncate text-[12px] text-foreground-muted">
                {user.email}
              </p>
              <span className="mt-1.5 inline-flex rounded-full bg-surface/85 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-lime">
                {user.role}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="kb-scroll flex-1 overflow-y-auto px-4 py-4">
        {user && isEditing ? (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-display-name"
                className="text-xs font-semibold text-foreground-muted"
              >
                Display Name
              </label>
              <Input
                id="profile-display-name"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={80}
                placeholder="Your name"
                required
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground-muted">
                Choose Avatar
              </p>

              <div className="grid grid-cols-3 gap-2.5">
                {PROFILE_AVATARS.map((av) => {
                  const selected = draftImage === av.code;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setDraftImage(av.code)}
                      aria-pressed={selected}
                      aria-label={`Choose ${av.label} avatar`}
                      className={cn(
                        "flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 transition-all",
                        selected
                          ? "border-lime bg-lime-soft shadow-xs ring-1 ring-lime-border"
                          : "border-border bg-surface-sunken hover:border-border-strong hover:bg-surface-elevated"
                      )}
                    >
                      <Avatar
                        name={av.label}
                        src={av.code}
                        className="h-12 w-12"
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
                  onClick={() => setDraftImage(null)}
                  aria-pressed={draftImage === null}
                  aria-label="Use initials avatar"
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 transition-all",
                    draftImage === null
                      ? "border-lime bg-lime-soft shadow-xs ring-1 ring-lime-border"
                      : "border-border bg-surface-sunken hover:border-border-strong hover:bg-surface-elevated"
                  )}
                >
                  <Avatar
                    name={draftName || user.name}
                    className="h-12 w-12 text-sm"
                  />
                  <span
                    className={cn(
                      "text-[10.5px] font-semibold",
                      draftImage === null ? "text-lime" : "text-foreground-muted"
                    )}
                  >
                    Initials
                  </span>
                </button>
              </div>
            </div>

            {saveError && (
              <p
                role="alert"
                className="rounded-xl border border-wicket-border bg-wicket-soft px-3 py-2 text-xs text-wicket"
              >
                {saveError}
              </p>
            )}

            <div className="flex items-center gap-2 pt-2">
              <Button
                type="submit"
                variant="primary"
                size="md"
                className="flex-1 rounded-xl font-semibold"
                disabled={saving}
              >
                {saving ? "Saving…" : "Save changes"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="md"
                className="rounded-xl"
                onClick={() => {
                  setDraftName(user.name);
                  setDraftImage(normalizeAvatarCode(user.image ?? null) ?? null);
                  setSaveError(null);
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-2.5">
            {/* Edit Profile Card (signed-in only) */}
            {user && (
              <button
                type="button"
                onClick={() => {
                  setDraftName(user.name);
                  setDraftImage(normalizeAvatarCode(user.image ?? null) ?? null);
                  setSaveError(null);
                  setTheme(getCurrentResolvedTheme());
                  setEditing(true);
                }}
                className="group flex w-full items-center gap-3 rounded-2xl border border-pastel-periwinkle-border bg-pastel-periwinkle p-3.5 text-left transition-colors hover:border-border-strong"
              >
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-boundary shadow-xs"
                >
                  <IconUser size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-foreground">
                    Edit Profile
                  </p>
                  <p className="text-[11.5px] text-foreground-muted">
                    Change name &amp; avatar
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className="text-sm text-foreground-subtle transition-transform group-hover:translate-x-0.5"
                >
                  →
                </span>
              </button>
            )}

            {/* Theme Switch Card */}
            <button
              type="button"
              role="switch"
              aria-checked={isDark}
              onClick={handleThemeSwitch}
              className="flex w-full items-center gap-3 rounded-2xl border border-pastel-butter-border bg-pastel-butter p-3.5 text-left transition-colors hover:border-border-strong"
            >
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-six shadow-xs"
              >
                {isDark ? <IconMoon size={16} /> : <IconSun size={16} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-foreground">
                  Dark Mode
                </p>
                <p className="text-[11.5px] text-foreground-muted">
                  {isDark ? "Blue-slate dark" : "Soft pastel light"}
                </p>
              </div>
              {/* Crisp iOS-style toggle switch */}
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors",
                  isDark ? "bg-lime justify-end" : "bg-border-strong justify-start"
                )}
              >
                <span className="h-5 w-5 rounded-full bg-surface shadow-xs" />
              </span>
            </button>

            {/* Sound Effects Switch Card */}
            <button
              type="button"
              role="switch"
              aria-checked={!muted}
              onClick={handleSoundSwitch}
              className="flex w-full items-center gap-3 rounded-2xl border border-pastel-mint-border bg-pastel-mint p-3.5 text-left transition-colors hover:border-border-strong"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface shadow-xs",
                  muted ? "text-foreground-subtle" : "text-live"
                )}
              >
                {muted ? <IconVolumeOff size={16} /> : <IconVolume size={16} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-foreground">
                  Sound Effects
                </p>
                <p className="text-[11.5px] text-foreground-muted">
                  {muted ? "Muted" : "Boundaries, wickets & UI cues"}
                </p>
              </div>
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors",
                  !muted ? "bg-live justify-end" : "bg-border-strong justify-start"
                )}
              >
                <span className="h-5 w-5 rounded-full bg-surface shadow-xs" />
              </span>
            </button>

            {/* Sign In Card (signed-out only) */}
            {!user && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth?.();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-lime px-4 py-3 text-[13.5px] font-bold text-lime-foreground shadow-xs transition-colors hover:bg-lime-hover"
              >
                <IconUser size={15} />
                <span>Sign in</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Footer Sign Out (signed-in only) */}
      {user && !isEditing && (
        <div className="mt-auto border-t border-hairline px-4 py-3.5 safe-pb">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="flex w-full items-center justify-center rounded-xl border border-wicket-border bg-wicket-soft/70 px-4 py-2.5 text-[13px] font-semibold text-wicket transition-colors hover:bg-wicket-soft"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );

  return createPortal(
    <AnimatePresence>
      {open && !isDesktop && (
        <div
          key="profile-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Profile menu"
          className="fixed inset-0 z-[100] flex justify-end"
        >
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/45"
          />
          <motion.div
            ref={mobilePanelRef}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={SPRING_DRAWER}
            style={{ willChange: "transform" }}
            className="relative z-10 h-[100dvh] w-[min(86vw,320px)] overflow-hidden border-l border-border bg-surface shadow-2xl"
          >
            {menuBody}
          </motion.div>
        </div>
      )}

      {open && isDesktop && (
        <motion.div
          key="profile-desktop-popover"
          role="dialog"
          aria-label="Profile menu"
          initial={{ opacity: 0, scale: 0.95, y: -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -4 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          style={{ transformOrigin: "top right", willChange: "transform, opacity" }}
          className="fixed top-[62px] right-6 z-[100] w-[332px] overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
        >
          <div ref={desktopPanelRef}>{menuBody}</div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
