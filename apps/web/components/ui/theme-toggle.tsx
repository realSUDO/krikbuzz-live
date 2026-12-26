"use client";

import { useEffect, useState } from "react";
import { IconMonitor, IconMoon, IconSun } from "@/components/ui/icons";

export type ThemePreference = "system" | "light" | "dark";

const THEME_STORAGE_KEY = "krikbuzz_theme";
const ORDER: ThemePreference[] = ["system", "light", "dark"];

function applyThemePreference(pref: ThemePreference) {
  if (typeof window === "undefined") return;
  const resolved =
    pref === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : pref;
  document.documentElement.dataset.theme = resolved;
}

export function ThemeToggle() {
  const [pref, setPref] = useState<ThemePreference>("system");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (saved === "light" || saved === "dark" || saved === "system") {
          setPref(saved);
          applyThemePreference(saved);
        } else {
          applyThemePreference("system");
        }
      } catch {
        applyThemePreference("system");
      }
      setMounted(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!mounted || pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyThemePreference("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mounted, pref]);

  function handleCycle() {
    const next = ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length] ?? "system";
    setPref(next);
    applyThemePreference(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors (private browsing, etc.)
    }
  }

  const label =
    pref === "light"
      ? "Theme: Light (switch to Dark)"
      : pref === "dark"
        ? "Theme: Dark (switch to System)"
        : "Theme: System (switch to Light)";

  return (
    <button
      type="button"
      onClick={handleCycle}
      aria-label={label}
      title={
        pref === "light"
          ? "Light theme"
          : pref === "dark"
            ? "Dark theme"
            : "System theme"
      }
      className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-foreground-muted transition-colors hover:border-border-strong hover:bg-surface-elevated hover:text-foreground"
    >
      {!mounted || pref === "system" ? (
        <IconMonitor size={14} />
      ) : pref === "light" ? (
        <IconSun size={14} />
      ) : (
        <IconMoon size={14} />
      )}
    </button>
  );
}
