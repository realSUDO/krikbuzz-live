"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "@/components/match-centre/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { IconVolume, IconVolumeOff } from "@/components/ui/icons";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import {
  getSoundDiagnostics,
  playSound,
  setSoundVolume,
  SILENT_BY_DESIGN,
  SOUND_CATALOG,
  subscribeSoundDiagnostics,
  subscribeSoundMuted,
  subscribeSoundVolume,
  toggleSoundMuted,
  unlockSound,
  type SoundCategory,
  type SoundDiagnostics,
  type SoundEffect,
} from "@/lib/sound";
import { cn } from "@/lib/utils";

const CATEGORY_META: Array<{
  id: SoundCategory;
  title: string;
  subtitle: string;
  tone: "sky" | "butter" | "mint" | "periwinkle";
}> = [
  {
    id: "match",
    title: "Live Match Events",
    subtitle: "Fresh incoming deliveries only (never initial load or replay bursts).",
    tone: "sky",
  },
  {
    id: "predictions",
    title: "Over Predictions",
    subtitle: "Lock confirmation and positive settlement chimes (misses stay silent).",
    tone: "butter",
  },
  {
    id: "social",
    title: "Chat & Ask AI",
    subtitle: "Lightweight confirmations for user-initiated social and AI moments.",
    tone: "mint",
  },
  {
    id: "ui",
    title: "UI Feedback",
    subtitle: "Minimal chrome feedback for explicit toggles.",
    tone: "periwinkle",
  },
];

const RECOMMENDATION_BADGE: Record<
  "keep" | "subtle" | "optional",
  { label: string; className: string }
> = {
  keep: {
    label: "Keep",
    className: "border-live-border bg-live-soft text-live",
  },
  subtle: {
    label: "Subtle",
    className: "border-boundary-border bg-boundary-soft text-boundary",
  },
  optional: {
    label: "Optional",
    className: "border-six-border bg-six-soft text-six",
  },
};

const INITIAL_DIAGNOSTICS: SoundDiagnostics = {
  supported: true,
  state: "uninitialized",
  muted: false,
  volume: 0.85,
  lastEffect: null,
  lastPlayedAt: null,
  lastSkippedReason: null,
};

export function SoundAudition() {
  const [diag, setDiag] = useState<SoundDiagnostics>(INITIAL_DIAGNOSTICS);
  const [ignoreMute, setIgnoreMute] = useState(false);
  const [activeEffect, setActiveEffect] = useState<SoundEffect | null>(null);
  const [sequenceRunning, setSequenceRunning] = useState(false);

  const pulseTimerRef = useRef<number | null>(null);
  const sequenceTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const sync = () => setDiag(getSoundDiagnostics());
    queueMicrotask(sync);

    const unsubDiag = subscribeSoundDiagnostics(sync);
    const unsubMute = subscribeSoundMuted(sync);
    const unsubVol = subscribeSoundVolume(sync);

    return () => {
      unsubDiag();
      unsubMute();
      unsubVol();
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
      for (const id of sequenceTimersRef.current) {
        window.clearTimeout(id);
      }
    };
  }, []);

  function triggerEffect(effect: SoundEffect, durationMs = 450) {
    playSound(effect, { ignoreMuteCheck: ignoreMute, bypassCooldown: true });
    setActiveEffect(effect);
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setActiveEffect((curr) => (curr === effect ? null : curr));
    }, Math.max(360, durationMs));
  }

  function stopSequence() {
    for (const id of sequenceTimersRef.current) {
      window.clearTimeout(id);
    }
    sequenceTimersRef.current = [];
    setSequenceRunning(false);
  }

  function playAllSequence() {
    if (sequenceRunning) {
      stopSequence();
      return;
    }
    stopSequence();
    setSequenceRunning(true);

    let elapsed = 0;
    SOUND_CATALOG.forEach((item, idx) => {
      const id = window.setTimeout(() => {
        triggerEffect(item.id, item.durationMs);
        if (idx === SOUND_CATALOG.length - 1) {
          const endId = window.setTimeout(() => {
            setSequenceRunning(false);
          }, Math.max(500, item.durationMs + 150));
          sequenceTimersRef.current.push(endId);
        }
      }, elapsed);
      sequenceTimersRef.current.push(id);
      elapsed += Math.max(850, item.durationMs + 500);
    });
  }

  async function handleUnlockTest() {
    await unlockSound();
    triggerEffect("toggle_on", 300);
  }

  const stateVariant =
    diag.state === "running"
      ? "live"
      : diag.state === "suspended" || diag.state === "interrupted"
        ? "six"
        : diag.state === "unsupported"
          ? "wicket"
          : "neutral";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1040px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label="Back to Krikbuzz Live">
              <BrandLogo />
            </Link>
            <span className="text-foreground-subtle">/</span>
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-foreground-muted">
              Sound Lab
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground-muted transition-colors hover:border-border-strong hover:text-foreground"
            >
              ← Match Centre
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1040px] space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl font-bold tracking-tight text-foreground">
            Sound Design &amp; Audition Lab
          </h1>
          <p className="text-sm text-foreground-muted">
            Zero-dependency Web Audio API engine. Click any card below to hear it
            isolated, check browser unlock state, and dial master volume by ear.
          </p>
        </div>

        {/* Live Engine Controls & Diagnostics */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={stateVariant} className="font-mono text-[11px] uppercase">
                AudioContext: {diag.state}
              </Badge>
              <Badge
                variant={diag.muted ? "wicket" : "live"}
                className="font-mono text-[11px] uppercase"
              >
                {diag.muted ? "App Muted" : "App Unmuted"}
              </Badge>
              {diag.lastEffect && (
                <span className="font-mono text-[11px] text-foreground-muted">
                  Last: <strong className="text-foreground">{diag.lastEffect}</strong>
                </span>
              )}
              {diag.lastSkippedReason && (
                <span className="rounded-full border border-six-border bg-six-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-six">
                  Skipped: {diag.lastSkippedReason}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleUnlockTest()}
              >
                Unlock &amp; Test
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => toggleSoundMuted()}
              >
                {diag.muted ? <IconVolumeOff size={14} /> : <IconVolume size={14} />}
                <span>{diag.muted ? "Unmute App" : "Mute App"}</span>
              </Button>
              <Button
                type="button"
                variant={sequenceRunning ? "destructive" : "primary"}
                size="sm"
                onClick={playAllSequence}
              >
                {sequenceRunning ? "Stop Sequence" : "Play All (12)"}
              </Button>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-4 border-t border-hairline px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex flex-1 items-center gap-3">
              <label
                htmlFor="sound-master-volume"
                className="shrink-0 text-xs font-semibold text-foreground-muted"
              >
                Master Volume
              </label>
              <input
                id="sound-master-volume"
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(diag.volume * 100)}
                onChange={(e) => setSoundVolume(Number(e.target.value) / 100)}
                className="h-2 w-full max-w-[260px] cursor-pointer accent-lime"
              />
              <span className="w-10 shrink-0 font-mono text-xs font-semibold text-foreground tabular-nums">
                {Math.round(diag.volume * 100)}%
              </span>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground-muted select-none">
              <input
                type="checkbox"
                checked={ignoreMute}
                onChange={(e) => setIgnoreMute(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-lime"
              />
              Play previews even while app is muted
            </label>
          </CardContent>
        </Card>

        {/* Grouped Sound Effect Cards */}
        <div className="space-y-4">
          {CATEGORY_META.map((cat) => {
            const items = SOUND_CATALOG.filter((s) => s.category === cat.id);
            return (
              <Card key={cat.id} tone={cat.tone} className="overflow-hidden">
                <CardHeader className="px-4 py-3 sm:px-5">
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
                    <h2 className="text-[15px] font-bold text-foreground">
                      {cat.title}
                    </h2>
                    <p className="text-xs text-foreground-muted">{cat.subtitle}</p>
                  </div>
                </CardHeader>

                <CardContent className="grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-2 sm:p-4">
                  {items.map((sound) => {
                    const isPlaying = activeEffect === sound.id;
                    const rec = RECOMMENDATION_BADGE[sound.recommendation];
                    return (
                      <button
                        key={sound.id}
                        type="button"
                        onClick={() => triggerEffect(sound.id, sound.durationMs)}
                        className={cn(
                          "group flex flex-col gap-2 rounded-xl border bg-surface/90 p-3.5 text-left transition-all",
                          isPlaying
                            ? "border-lime bg-lime-soft/70 ring-1 ring-lime-border scale-[0.995]"
                            : "border-border hover:border-border-strong hover:bg-surface"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[13.5px] font-bold text-foreground">
                                {sound.label}
                              </span>
                              <span
                                className={cn(
                                  "rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider",
                                  rec.className
                                )}
                              >
                                {rec.label}
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[10.5px] text-foreground-subtle">
                              {sound.id} · ~{sound.durationMs}ms
                            </p>
                          </div>

                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors",
                              isPlaying
                                ? "border-lime bg-lime text-lime-foreground"
                                : "border-border bg-surface-elevated text-foreground-muted group-hover:border-lime-border group-hover:text-lime"
                            )}
                          >
                            <IconVolume size={14} />
                          </span>
                        </div>

                        <p className="text-xs leading-relaxed text-foreground-muted">
                          {sound.description}
                        </p>
                        <p className="text-[11px] text-foreground-subtle">
                          <strong className="font-semibold text-foreground-muted">
                            Trigger:
                          </strong>{" "}
                          {sound.trigger}
                        </p>
                      </button>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Intentionally Silent Events */}
        <Card className="overflow-hidden">
          <CardHeader className="px-4 py-3 sm:px-5">
            <h2 className="text-[15px] font-bold text-foreground">
              Silent by Design
            </h2>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2 px-4 py-3.5 sm:grid-cols-2 sm:px-5">
            {SILENT_BY_DESIGN.map((item) => (
              <div
                key={item.event}
                className="rounded-xl border border-hairline bg-surface-sunken px-3 py-2.5"
              >
                <p className="text-xs font-semibold text-foreground">
                  {item.event}
                </p>
                <p className="mt-0.5 text-[11px] text-foreground-muted">
                  {item.reason}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
