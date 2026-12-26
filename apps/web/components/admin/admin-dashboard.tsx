"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  APPROX_INR_PER_USD,
  type AdminMatchStatusResponse,
  type PublicUser,
  type SimulationMode,
} from "@krikbuzz/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  controlSimulation,
  fetchAdminStatus,
  fetchCurrentUser,
  loginUser,
  logoutUser,
} from "@/lib/live-match-client";

const AUTH_TOKEN_KEY = "krikbuzz_auth_token";
const DEFAULT_MATCH_ID = "demo";
const INTERVAL_OPTIONS = [500, 1000, 2000, 2500, 3000];

function formatUptime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "—";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function AdminDashboard() {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [status, setStatus] = useState<AdminMatchStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [intervalMs, setIntervalMs] = useState<number>(2500);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  // Track browser connectivity so admin controls pause cleanly offline
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => {
      setIsOffline(navigator.onLine === false);
    };
    sync();
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    return () => {
      window.removeEventListener("offline", sync);
      window.removeEventListener("online", sync);
    };
  }, []);

  // Restore saved session on mount
  useEffect(() => {
    let cancelled = false;
    const saved =
      typeof window !== "undefined"
        ? window.localStorage.getItem(AUTH_TOKEN_KEY)
        : null;

    if (!saved) {
      queueMicrotask(() => {
        if (!cancelled) setCheckingSession(false);
      });
      return () => {
        cancelled = true;
      };
    }

    if (isOffline) {
      queueMicrotask(() => {
        if (!cancelled) setCheckingSession(false);
      });
      return () => {
        cancelled = true;
      };
    }

    void fetchCurrentUser(saved).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setAuthToken(saved);
        setCurrentUser(res.data.user);
      } else if (res.status === 401) {
        window.localStorage.removeItem(AUTH_TOKEN_KEY);
      }
      setCheckingSession(false);
    });

    return () => {
      cancelled = true;
    };
  }, [isOffline]);

  const refreshStatus = useCallback(async (token: string) => {
    const res = await fetchAdminStatus(DEFAULT_MATCH_ID, token);
    if (res.ok) {
      setStatus(res.data);
      setIntervalMs(res.data.simulation.intervalMs);
      setStatusError(null);
    } else {
      setStatusError(res.error);
    }
  }, []);

  // Poll admin telemetry every 3 seconds when signed in as admin and online
  useEffect(() => {
    if (!authToken || currentUser?.role !== "admin" || isOffline) return;
    let cancelled = false;

    const poll = () => {
      void fetchAdminStatus(DEFAULT_MATCH_ID, authToken).then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setStatus(res.data);
          setStatusError(null);
        } else {
          setStatusError(res.error);
        }
      });
    };

    poll();
    const timer = setInterval(poll, 3_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [authToken, currentUser, isOffline]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await loginUser({ email: email.trim(), password });
      if (!res.ok) {
        setLoginError(res.error);
        return;
      }
      window.localStorage.setItem(AUTH_TOKEN_KEY, res.data.token);
      setAuthToken(res.data.token);
      setCurrentUser(res.data.user);
      setPassword("");
      setFeedback(null);
    } finally {
      setLoggingIn(false);
    }
  }

  function handleSignOut() {
    if (authToken) {
      void logoutUser(authToken);
    }
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    setAuthToken(null);
    setCurrentUser(null);
    setStatus(null);
    setStatusError(null);
    setFeedback(null);
  }

  async function runAction(
    action: "start" | "stop" | "set_mode" | "reset",
    mode?: SimulationMode,
    customInterval?: number
  ) {
    if (!authToken) return;
    if (
      action === "reset" &&
      !window.confirm(
        "Reset the demo match to 0/0 (clears deliveries and predictions, preserves AI spend telemetry)?"
      )
    ) {
      return;
    }
    setBusy(true);
    setStatusError(null);
    setFeedback(null);
    try {
      const res = await controlSimulation(DEFAULT_MATCH_ID, authToken, {
        action,
        mode,
        intervalMs: customInterval ?? intervalMs,
      });
      if (!res.ok) {
        setStatusError(res.error);
        return;
      }
      setFeedback(
        action === "start"
          ? "Simulator started."
          : action === "stop"
            ? "Simulator stopped."
            : action === "reset"
              ? "Demo match reset to 0/0. Click Start Simulator to begin a fresh match."
              : `Updated simulation mode to ${mode}.`
      );
      await refreshStatus(authToken);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="rounded-full bg-surface-sunken px-3 py-1.5 text-xs font-bold text-lime transition-colors hover:bg-pastel-sky"
            >
              ← Match Centre
            </Link>
            <div>
              <h1 className="text-sm font-bold text-foreground">
                Krikbuzz Admin Console
              </h1>
            </div>
          </div>

          {currentUser && (
            <div className="flex items-center gap-3">
              <span className="hidden text-xs font-medium text-foreground-muted sm:inline">
                {currentUser.email}{" "}
                <Badge
                  variant={currentUser.role === "admin" ? "live" : "neutral"}
                  className="ml-1 text-[10px] uppercase"
                >
                  {currentUser.role}
                </Badge>
              </span>
              <Button variant="outline" size="sm" onClick={handleSignOut}>
                Sign out
              </Button>
            </div>
          )}
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1200px] space-y-5 px-4 py-6 sm:px-6"
      >
        {isOffline && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-border-strong bg-surface-elevated px-4 py-3 text-xs text-foreground shadow-sm"
          >
            <p className="font-semibold">Offline — admin controls paused</p>
            <p className="mt-0.5 text-foreground-muted">
              Reconnect to view live telemetry or change simulation settings.
            </p>
          </div>
        )}
        {checkingSession ? (
          <Card tone="sky" className="p-6 text-sm text-foreground-muted">
            Checking session…
          </Card>
        ) : !currentUser ? (
          <div className="mx-auto max-w-md pt-6">
            <Card tone="periwinkle">
              <CardHeader>
                <CardTitle>Admin Sign In</CardTitle>
              </CardHeader>
              <form
                onSubmit={(e) => void handleLogin(e)}
                className="space-y-4 px-4 pb-5"
              >
                <div className="space-y-3 rounded-xl bg-surface p-4 shadow-xs">
                  <p className="text-xs text-foreground-muted">
                    Sign in with the seeded administrator account from your root{" "}
                    <code className="font-mono text-foreground">.env</code>{" "}
                    (<code className="font-mono">ADMIN_EMAIL</code> /{" "}
                    <code className="font-mono">ADMIN_PASSWORD</code>).
                  </p>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-email"
                      className="text-xs font-medium text-foreground-muted"
                    >
                      Email
                    </label>
                    <Input
                      id="admin-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@krikbuzz.local"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-password"
                      className="text-xs font-medium text-foreground-muted"
                    >
                      Password
                    </label>
                    <Input
                      id="admin-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter admin password"
                      required
                    />
                  </div>
                </div>

                {loginError && (
                  <p
                    role="alert"
                    className="rounded-xl border border-wicket-border bg-pastel-rose px-3 py-2 text-xs text-wicket"
                  >
                    {loginError}
                  </p>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="w-full"
                  disabled={loggingIn || isOffline}
                >
                  {isOffline
                    ? "Offline — cannot sign in"
                    : loggingIn
                      ? "Signing in…"
                      : "Sign in to Admin Console"}
                </Button>
              </form>
            </Card>
          </div>
        ) : currentUser.role !== "admin" ? (
          <div className="mx-auto max-w-md pt-6">
            <Card tone="rose">
              <CardHeader>
                <CardTitle>Forbidden (403)</CardTitle>
              </CardHeader>
              <div className="space-y-4 px-4 pb-5">
                <p className="rounded-xl bg-surface p-4 text-xs text-foreground-muted shadow-xs">
                  Signed in as <strong className="text-foreground">{currentUser.email}</strong>{" "}
                  with role <code className="font-mono">{currentUser.role}</code>.
                  Simulation controls and telemetry require the{" "}
                  <code className="font-mono font-bold">admin</code> role.
                </p>
                <div className="flex gap-2">
                  <Button variant="primary" onClick={handleSignOut}>
                    Switch account
                  </Button>
                  <Link
                    href="/"
                    className="inline-flex h-10 items-center justify-center rounded-full border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-surface-sunken"
                  >
                    Back to Match
                  </Link>
                </div>
              </div>
            </Card>
          </div>
        ) : (
          <>
            {/* Top summary bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-foreground">
                  Demo Match Operations
                </h2>
                <p className="text-xs text-foreground-muted">
                  Match ID: <code className="font-mono text-foreground">{DEFAULT_MATCH_ID}</code>{" "}
                  · PostgreSQL-leased single simulator · Auto-refreshes every 3s
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => authToken && void refreshStatus(authToken)}
              >
                Refresh now
              </Button>
            </div>

            {statusError && (
              <p
                role="alert"
                className="rounded-xl border border-wicket-border bg-pastel-rose px-4 py-2.5 text-xs text-wicket"
              >
                {statusError}
              </p>
            )}
            {feedback && (
              <p
                role="status"
                className="rounded-xl bg-pastel-mint px-4 py-2.5 text-xs font-medium text-live"
              >
                {feedback}
              </p>
            )}

            {/* Simulation Controls & Metrics */}
            <Card tone="sky">
              <CardHeader>
                <CardTitle>Simulation Lifecycle</CardTitle>
                <Badge
                  variant={status?.simulation.isRunning ? "live" : "neutral"}
                  className="bg-surface text-[11px] uppercase tracking-wider"
                >
                  {status?.simulation.isRunning ? "Running" : "Stopped"}
                </Badge>
              </CardHeader>

              <div className="space-y-4 px-4 pb-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  <div className="rounded-xl bg-surface p-3.5 shadow-xs tabular-nums">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                      Mode
                    </p>
                    <p className="mt-1 font-mono text-lg font-black text-foreground">
                      {status?.simulation.mode ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface p-3.5 shadow-xs tabular-nums">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                      Active Viewers
                    </p>
                    <p className="mt-1 font-mono text-lg font-black text-foreground">
                      {status?.simulation.activeViewers ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface p-3.5 shadow-xs tabular-nums">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                      Current Seq
                    </p>
                    <p className="mt-1 font-mono text-lg font-black text-lime">
                      {status?.simulation.lastSeq ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface p-3.5 shadow-xs tabular-nums">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                      Uptime
                    </p>
                    <p className="mt-1 font-mono text-lg font-black text-foreground">
                      {formatUptime(status?.uptimeSeconds)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface p-3.5 shadow-xs tabular-nums">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                      Cadence
                    </p>
                    <p className="mt-1 font-mono text-lg font-black text-foreground">
                      {status?.simulation.intervalMs ?? intervalMs}ms
                    </p>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-surface p-4 shadow-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      size="lg"
                      disabled={busy || isOffline || Boolean(status?.simulation.isRunning)}
                      onClick={() => void runAction("start")}
                    >
                      Start Simulator
                    </Button>
                    <Button
                      variant="outline"
                      size="lg"
                      disabled={busy || isOffline || !status?.simulation.isRunning}
                      onClick={() => void runAction("stop")}
                    >
                      Stop Simulator
                    </Button>
                    <Button
                      variant="outline"
                      size="lg"
                      disabled={busy || isOffline}
                      onClick={() => void runAction("reset")}
                    >
                      Reset Match
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-foreground-muted">
                      Saved Default Mode:
                    </span>
                    {(["MANUAL", "AUTO", "ALWAYS"] as SimulationMode[]).map(
                      (mode) => (
                        <Button
                          key={mode}
                          size="sm"
                          variant={
                            status?.simulation.mode === mode
                              ? "primary"
                              : "outline"
                          }
                          disabled={busy || isOffline}
                          onClick={() => void runAction("set_mode", mode)}
                        >
                          {mode}
                        </Button>
                      )
                    )}
                  </div>
                </div>

                {/* Interval selector + Lease metadata */}
                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="rounded-xl bg-surface p-4 shadow-xs">
                    <p className="text-xs font-semibold text-foreground-muted">
                      Delivery Interval (demo requires ≤ 3000ms)
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {INTERVAL_OPTIONS.map((ms) => (
                        <button
                          key={ms}
                          type="button"
                          disabled={busy || isOffline}
                          onClick={() => {
                            setIntervalMs(ms);
                            if (status?.simulation.mode) {
                              void runAction(
                                "set_mode",
                                status.simulation.mode,
                                ms
                              );
                            }
                          }}
                          className={`rounded-full px-3 py-1.5 font-mono text-xs font-bold transition-colors ${
                            intervalMs === ms
                              ? "bg-lime text-lime-foreground"
                              : "bg-surface-sunken text-foreground-muted hover:bg-pastel-sky hover:text-foreground"
                          }`}
                        >
                          {ms}ms
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl bg-surface p-4 text-xs shadow-xs">
                    <p className="font-semibold text-foreground-muted">
                      Lease Metadata
                    </p>
                    <dl className="mt-2 space-y-1 font-mono text-[11px] text-foreground">
                      <div className="flex justify-between gap-2">
                        <dt className="text-foreground-subtle">leaseOwner</dt>
                        <dd className="truncate">
                          {status?.simulation.leaseOwner ?? "none"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-foreground-subtle">leaseExpiresAt</dt>
                        <dd className="truncate">
                          {status?.simulation.leaseExpiresAt ?? "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-foreground-subtle">lastViewerAt</dt>
                        <dd className="truncate">
                          {status?.simulation.lastViewerAt ?? "—"}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </div>
            </Card>

            {/* AI Telemetry */}
            <Card tone="periwinkle">
              <CardHeader>
                <CardTitle>AI Usage &amp; Expenditure</CardTitle>
                <Badge variant="live" className="bg-surface text-[10px] uppercase">
                  Live Telemetry
                </Badge>
              </CardHeader>
              <div className="grid grid-cols-2 gap-3 px-4 pb-5 sm:grid-cols-3 lg:grid-cols-7 tabular-nums">
                {[
                  { label: "Queued Jobs", value: status?.ai.queued ?? 0 },
                  { label: "Completed", value: status?.ai.completed ?? 0 },
                  { label: "Failed", value: status?.ai.failed ?? 0 },
                  { label: "Input Tokens", value: status?.ai.inputTokens ?? 0 },
                  {
                    label: "Cached Tokens",
                    value: status?.ai.cachedInputTokens ?? 0,
                  },
                  { label: "Output Tokens", value: status?.ai.outputTokens ?? 0 },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl bg-surface p-3.5 shadow-xs"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                      {item.label}
                    </p>
                    <p className="mt-1 font-mono text-base font-black text-foreground">
                      {item.value}
                    </p>
                  </div>
                ))}
                <div className="rounded-xl bg-surface p-3.5 shadow-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Est. Spend
                  </p>
                  <p className="mt-1 font-mono text-base font-black text-foreground">
                    ₹{((status?.ai.estimatedCostUsd ?? 0) * APPROX_INR_PER_USD).toFixed(4)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-foreground-subtle">
                    ${(status?.ai.estimatedCostUsd ?? 0).toFixed(4)}
                  </p>
                </div>
              </div>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
