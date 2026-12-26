"use client";

import { useEffect, useState } from "react";
import { IconMoon, IconSun } from "@/components/ui/icons";

export type ResolvedTheme = "light" | "dark";

const THEME_STORAGE_KEY = "krikbuzz_theme";

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyTheme(theme: ResolvedTheme, animate = false) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { ready?: Promise<void>; finished?: Promise<void> };
  };

  if (animate && !reducedMotion && typeof doc.startViewTransition === "function") {
    const t = doc.startViewTransition(() => {
      root.dataset.theme = theme;
    });
    t.ready?.catch(() => {});
    t.finished?.catch(() => {});
    return;
  }

  root.dataset.theme = theme;
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<ResolvedTheme>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      let resolved: ResolvedTheme = getSystemTheme();
      try {
        const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (saved === "light" || saved === "dark") {
          resolved = saved;
        }
      } catch {
        // Ignore storage errors (private browsing, etc.)
      }
      setTheme(resolved);
      applyTheme(resolved, false);
      setMounted(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Follow OS changes only when the user hasn't picked an explicit theme yet
  useEffect(() => {
    if (!mounted) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      try {
        const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (saved === "light" || saved === "dark") return;
      } catch {
        // Ignore storage errors
      }
      const next = mq.matches ? "dark" : "light";
      setTheme(next);
      applyTheme(next, true);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mounted]);

  function handleToggle() {
    // Always flip the currently displayed theme cleanly on every single click
    const current: ResolvedTheme =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const next: ResolvedTheme = current === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next, true);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors (private browsing, etc.)
    }
  }

  const label =
    theme === "dark" ? "Switch to light theme" : "Switch to dark theme";

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-foreground-muted transition-colors hover:border-border-strong hover:bg-surface-elevated hover:text-foreground"
    >
      {!mounted ? (
        <IconMoon size={14} className="opacity-60" />
      ) : theme === "dark" ? (
        <IconSun size={14} />
      ) : (
        <IconMoon size={14} />
      )}
    </button>
  );
}
