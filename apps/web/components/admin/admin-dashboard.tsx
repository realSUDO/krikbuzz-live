"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  APPROX_INR_PER_USD,
  AUTO_IDLE_STOP_OPTIONS_MS,
  type AdminMatchStatusResponse,
  type MatchDetailResponse,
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
  fetchMatchDetail,
  loginUser,
  logoutUser,
} from "@/lib/live-match-client";

const AUTH_TOKEN_KEY = "krikbuzz_auth_token";
const DEFAULT_MATCH_ID = "demo";
const INTERVAL_OPTIONS = [500, 1000, 2000, 2500, 2999, 3000];

const IDLE_TIMEOUT_LABELS: Record<number, string> = {
  60_000: "1 min",
  300_000: "5 min",
  600_000: "10 min",
  1_200_000: "20 min",
};

const MODE_DESCRIPTIONS: Record<SimulationMode, string> = {
  MANUAL: "Runs only when you click Start. Never auto-starts or auto-resets.",
  AUTO: "Starts when a non-admin fan connects; pauses after the idle timeout below.",
  ALWAYS: "Runs continuously 24/7 regardless of viewers (auto-resets 60s after match end).",
};

function formatUptime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "—";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatIdleLabel(ms: number | undefined): string {
  if (!ms) return "20 min";
  return IDLE_TIMEOUT_LABELS[ms] ?? `${Math.round(ms / 60_000)} min`;
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function matchStatusBadgeVariant(
  status: MatchDetailResponse["match"]["status"] | undefined
): "live" | "reconnecting" | "neutral" {
  if (status === "live") return "live";
  if (status === "innings_break") return "reconnecting";
  return "neutral";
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
  const [matchDetail, setMatchDetail] = useState<MatchDetailResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [intervalMs, setIntervalMs] = useState<number>(2999);
  const [autoIdleStopMs, setAutoIdleStopMs] = useState<number>(1_200_000);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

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

  useEffect(() => {
    let cancelled = false;
    const saved =
      typeof window !== "undefined"
        ? window.localStorage.getItem(AUTH_TOKEN_KEY)
        : null;

    if (!saved || isOffline) {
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
    const [adminRes, detailRes] = await Promise.all([
      fetchAdminStatus(DEFAULT_MATCH_ID, token),
      fetchMatchDetail(DEFAULT_MATCH_ID).catch(() => null),
    ]);
    if (adminRes.ok) {
      setStatus(adminRes.data);
      setIntervalMs(adminRes.data.simulation.intervalMs);
      if (adminRes.data.simulation.autoIdleStopMs) {
        setAutoIdleStopMs(adminRes.data.simulation.autoIdleStopMs);
      }
      setStatusError(null);
    } else {
      setStatusError(adminRes.error);
    }
    if (detailRes) {
      setMatchDetail(detailRes);
    }
  }, []);

  useEffect(() => {
    if (!authToken || currentUser?.role !== "admin" || isOffline) return;
    let cancelled = false;

    const poll = () => {
      void Promise.all([
        fetchAdminStatus(DEFAULT_MATCH_ID, authToken),
        fetchMatchDetail(DEFAULT_MATCH_ID).catch(() => null),
      ]).then(([adminRes, detailRes]) => {
        if (cancelled) return;
        if (adminRes.ok) {
          setStatus(adminRes.data);
          setIntervalMs(adminRes.data.simulation.intervalMs);
          if (adminRes.data.simulation.autoIdleStopMs) {
            setAutoIdleStopMs(adminRes.data.simulation.autoIdleStopMs);
          }
          setStatusError(null);
        } else {
          setStatusError(adminRes.error);
        }
        if (detailRes) {
          setMatchDetail(detailRes);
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
    setMatchDetail(null);
    setStatusError(null);
    setFeedback(null);
  }

  async function runAction(
    action: "start" | "stop" | "set_mode" | "reset",
    options?: {
      mode?: SimulationMode;
      intervalMs?: number;
      autoIdleStopMs?: number;
      message?: string;
    }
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
        mode: options?.mode,
        intervalMs: options?.intervalMs ?? intervalMs,
        autoIdleStopMs: options?.autoIdleStopMs,
      });
      if (!res.ok) {
        setStatusError(res.error);
        return;
      }
      setFeedback(
        options?.message ??
          (action === "start"
            ? "Simulator started."
            : action === "stop"
              ? "Simulator stopped."
              : action === "reset"
                ? "Demo match reset to 0/0. Click Start Simulator to begin a fresh match."
                : `Saved default mode updated to ${options?.mode}.`)
      );
      await refreshStatus(authToken);
    } finally {
      setBusy(false);
    }
  }

  const inputTokens = status?.ai.inputTokens ?? 0;
  const cachedTokens = status?.ai.cachedInputTokens ?? 0;
  const outputTokens = status?.ai.outputTokens ?? 0;
  const totalTokens = inputTokens + outputTokens;
  const cacheHitPct =
    inputTokens > 0 ? Math.round((cachedTokens / inputTokens) * 100) : 0;
  const spendUsd = status?.ai.estimatedCostUsd ?? 0;
  const spendInr = spendUsd * APPROX_INR_PER_USD;
  const activeMode = status?.simulation.mode ?? "AUTO";
  const currentScore = matchDetail?.match.score;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-full bg-surface-sunken px-3 py-1.5 text-xs font-bold text-lime transition-colors hover:bg-pastel-sky"
            >
              ← Match Centre
            </Link>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-foreground">Admin Console</h1>
              {currentUser?.role === "admin" && (
                <Badge
                  variant={status?.simulation.isRunning ? "live" : "neutral"}
                  className="text-[10px] uppercase tracking-wider"
                >
                  {status?.simulation.isRunning ? "Running" : "Stopped"}
                </Badge>
              )}
            </div>
          </div>

          {currentUser && (
            <div className="flex items-center gap-2.5">
              <span className="hidden items-center gap-1.5 text-xs font-medium text-foreground-muted sm:inline-flex">
                <span>{currentUser.email}</span>
                <Badge
                  variant={currentUser.role === "admin" ? "live" : "neutral"}
                  className="text-[10px] uppercase"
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
        className="mx-auto w-full max-w-[1160px] space-y-5 px-4 py-6 sm:px-6"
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
                    Sign in with your administrator account (
                    <code className="font-mono text-foreground">ADMIN_EMAIL</code> /{" "}
                    <code className="font-mono text-foreground">ADMIN_PASSWORD</code>).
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
                      placeholder="admin@yourdomain.com"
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
                  Simulation controls require the{" "}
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
            {/* Header & Match Status Summary */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-foreground">
                  Demo Match Operations
                </h2>
                <p className="mt-0.5 text-xs text-foreground-muted">
                  Match <code className="font-mono font-semibold text-foreground">{DEFAULT_MATCH_ID}</code>{" "}
                  · PostgreSQL lease · Auto-refreshes every 3s ·{" "}
                  <span className="font-medium text-lime">
                    Admin sessions excluded from viewer count
                  </span>
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || isOffline}
                onClick={() => authToken && void refreshStatus(authToken)}
              >
                Refresh now
              </Button>
            </div>

            {statusError && (
              <p
                role="alert"
                className="rounded-xl border border-wicket-border bg-pastel-rose px-4 py-2.5 text-xs font-medium text-wicket"
              >
                {statusError}
              </p>
            )}
            {feedback && (
              <p
                role="status"
                className="rounded-xl border border-live-border bg-pastel-mint px-4 py-2.5 text-xs font-medium text-live"
              >
                {feedback}
              </p>
            )}

            {/* Live Match Snapshot Strip */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-5 py-4 shadow-xs">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-foreground">
                    {matchDetail?.match.title ?? "IND vs AUS — Live T20"}
                  </p>
                  <Badge
                    variant={matchStatusBadgeVariant(matchDetail?.match.status)}
                    className="text-[10px] uppercase tracking-wider"
                  >
                    {matchDetail?.match.status?.replace("_", " ") ?? "loading"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-foreground-muted">
                  {matchDetail?.match.resultSummary
                    ? matchDetail.match.resultSummary
                    : matchDetail?.match.currentInnings === 2 &&
                        matchDetail.match.target
                      ? `Innings 2 · Target ${matchDetail.match.target}`
                      : `Innings ${matchDetail?.match.currentInnings ?? 1} · ${matchDetail?.match.format ?? "T20"}`}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="font-mono text-2xl font-black tracking-tight text-foreground">
                  {currentScore
                    ? `${currentScore.runs}/${currentScore.wickets}`
                    : "0/0"}
                </p>
                <p className="font-mono text-[11px] font-medium text-foreground-subtle">
                  {currentScore
                    ? `${currentScore.overs} ov · CRR ${currentScore.runRate.toFixed(2)}`
                    : "0.0 ov"}
                </p>
              </div>
            </div>

            {/* Key Simulation KPIs */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 tabular-nums">
              {[
                {
                  label: "Saved Mode",
                  value: activeMode,
                  sub: status?.simulation.isRunning ? "Loop active" : "Loop paused",
                  accent: false,
                },
                {
                  label: "Fan Viewers",
                  value: String(status?.simulation.activeViewers ?? 0),
                  sub: "Admin excluded",
                  accent: false,
                },
                {
                  label: "Current Seq",
                  value: String(status?.simulation.lastSeq ?? 0),
                  sub: `${status?.simulation.intervalMs ?? intervalMs}ms cadence`,
                  accent: true,
                },
                {
                  label: "Uptime",
                  value: formatUptime(status?.uptimeSeconds),
                  sub: status?.simulation.isRunning ? "Current run" : "Idle",
                  accent: false,
                },
                {
                  label: "Idle Hold",
                  value: formatIdleLabel(status?.simulation.autoIdleStopMs ?? autoIdleStopMs),
                  sub: "AUTO stop timer",
                  accent: false,
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-2xl border border-border bg-surface p-4 shadow-xs"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    {kpi.label}
                  </p>
                  <p
                    className={`mt-1.5 font-mono text-xl font-black ${
                      kpi.accent ? "text-lime" : "text-foreground"
                    }`}
                  >
                    {kpi.value}
                  </p>
                  <p className="mt-0.5 text-[11px] text-foreground-subtle">
                    {kpi.sub}
                  </p>
                </div>
              ))}
            </div>

            {/* Controls Row: Lifecycle & Mode + Timing & Idle Timeout */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card tone="sky">
                <CardHeader>
                  <CardTitle>Simulation Controls</CardTitle>
                  <Badge
                    variant={status?.simulation.isRunning ? "live" : "neutral"}
                    className="bg-surface text-[10px] uppercase tracking-wider"
                  >
                    {status?.simulation.isRunning ? "Running" : "Stopped"}
                  </Badge>
                </CardHeader>

                <div className="space-y-4 px-4 pb-5">
                  <div className="flex flex-wrap gap-2 rounded-xl bg-surface p-3.5 shadow-xs">
                    <Button
                      variant="primary"
                      size="md"
                      disabled={busy || isOffline || Boolean(status?.simulation.isRunning)}
                      onClick={() => void runAction("start")}
                    >
                      Start
                    </Button>
                    <Button
                      variant="outline"
                      size="md"
                      disabled={busy || isOffline || !status?.simulation.isRunning}
                      onClick={() => void runAction("stop")}
                    >
                      Stop
                    </Button>
                    <Button
                      variant="outline"
                      size="md"
                      className="ml-auto border-wicket-border text-wicket hover:bg-pastel-rose"
                      disabled={busy || isOffline}
                      onClick={() => void runAction("reset")}
                    >
                      Reset Match
                    </Button>
                  </div>

                  <div className="rounded-xl bg-surface p-4 shadow-xs">
                    <p className="text-xs font-semibold text-foreground">
                      Saved Default Mode
                    </p>
                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      {(["MANUAL", "AUTO", "ALWAYS"] as SimulationMode[]).map(
                        (mode) => (
                          <Button
                            key={mode}
                            size="sm"
                            variant={activeMode === mode ? "primary" : "outline"}
                            disabled={busy || isOffline}
                            onClick={() => void runAction("set_mode", { mode })}
                          >
                            {mode}
                          </Button>
                        )
                      )}
                    </div>
                    <p className="mt-2.5 text-[11px] leading-relaxed text-foreground-muted">
                      {MODE_DESCRIPTIONS[activeMode]}
                    </p>
                  </div>
                </div>
              </Card>

              <Card tone="mint">
                <CardHeader>
                  <CardTitle>Timing &amp; Idle Timeout</CardTitle>
                  <Badge variant="neutral" className="bg-surface text-[10px]">
                    Persisted in DB
                  </Badge>
                </CardHeader>

                <div className="space-y-4 px-4 pb-5">
                  <div className="rounded-xl bg-surface p-4 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="idle-hold-select"
                        className="text-xs font-semibold text-foreground"
                      >
                        AUTO Idle Hold Timeout
                      </label>
                      <span className="font-mono text-[11px] font-semibold text-live">
                        {formatIdleLabel(autoIdleStopMs)}
                      </span>
                    </div>
                    <select
                      id="idle-hold-select"
                      value={autoIdleStopMs}
                      disabled={busy || isOffline}
                      onChange={(e) => {
                        const nextMs = Number(e.target.value);
                        setAutoIdleStopMs(nextMs);
                        void runAction("set_mode", {
                          mode: activeMode,
                          autoIdleStopMs: nextMs,
                          message: `Updated AUTO idle hold timeout to ${formatIdleLabel(nextMs)}.`,
                        });
                      }}
                      className="mt-2 h-10 w-full rounded-xl border border-border-strong bg-surface-sunken px-3 text-sm font-medium text-foreground outline-none transition-colors focus:border-lime disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {AUTO_IDLE_STOP_OPTIONS_MS.map((ms) => (
                        <option key={ms} value={ms}>
                          {IDLE_TIMEOUT_LABELS[ms]}
                        </option>
                      ))}
                    </select>
                    <p className="mt-2 text-[11px] leading-relaxed text-foreground-muted">
                      In <strong>AUTO</strong> mode, stops the simulator after no
                      non-admin fans are connected for this duration.
                    </p>
                  </div>

                  <div className="rounded-xl bg-surface p-4 shadow-xs">
                    <p className="text-xs font-semibold text-foreground">
                      Delivery Interval{" "}
                      <span className="font-normal text-foreground-subtle">
                        (demo requires ≤ 3000ms)
                      </span>
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {INTERVAL_OPTIONS.map((ms) => (
                        <button
                          key={ms}
                          type="button"
                          disabled={busy || isOffline}
                          onClick={() => {
                            setIntervalMs(ms);
                            void runAction("set_mode", {
                              mode: activeMode,
                              intervalMs: ms,
                              message: `Updated delivery interval to ${ms}ms.`,
                            });
                          }}
                          className={`rounded-full px-3.5 py-1.5 font-mono text-xs font-bold transition-colors disabled:opacity-50 ${
                            intervalMs === ms
                              ? "bg-lime text-lime-foreground shadow-xs"
                              : "bg-surface-sunken text-foreground-muted hover:bg-pastel-sky hover:text-foreground"
                          }`}
                        >
                          {ms}ms
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </Card>
            </div>

            {/* AI Usage & Expenditure */}
            <Card tone="periwinkle">
              <CardHeader>
                <CardTitle>AI Usage &amp; Expenditure</CardTitle>
                <Badge variant="live" className="bg-surface text-[10px] uppercase">
                  Live Telemetry
                </Badge>
              </CardHeader>
              <div className="grid grid-cols-2 gap-3 px-4 pb-5 sm:grid-cols-4 tabular-nums">
                <div className="rounded-xl bg-surface p-4 shadow-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Est. Spend
                  </p>
                  <p className="mt-1 font-mono text-xl font-black text-foreground">
                    ₹{spendInr.toFixed(4)}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-foreground-subtle">
                    ${spendUsd.toFixed(4)} USD
                  </p>
                </div>
                <div className="rounded-xl bg-surface p-4 shadow-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Completed Jobs
                  </p>
                  <p className="mt-1 font-mono text-xl font-black text-live">
                    {status?.ai.completed ?? 0}
                  </p>
                  <p className="mt-0.5 text-[11px] text-foreground-subtle">
                    {status?.ai.queued ?? 0} queued
                  </p>
                </div>
                <div className="rounded-xl bg-surface p-4 shadow-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Failed Jobs
                  </p>
                  <p
                    className={`mt-1 font-mono text-xl font-black ${
                      (status?.ai.failed ?? 0) > 0 ? "text-wicket" : "text-foreground"
                    }`}
                  >
                    {status?.ai.failed ?? 0}
                  </p>
                  <p className="mt-0.5 text-[11px] text-foreground-subtle">
                    Bounded retries
                  </p>
                </div>
                <div className="rounded-xl bg-surface p-4 shadow-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Cache Hit Rate
                  </p>
                  <p className="mt-1 font-mono text-xl font-black text-lime">
                    {cacheHitPct}%
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-foreground-subtle">
                    {cachedTokens.toLocaleString()} cached
                  </p>
                </div>
                <div className="rounded-xl bg-surface p-3.5 shadow-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Input Tokens
                  </p>
                  <p className="mt-1 font-mono text-base font-black text-foreground">
                    {inputTokens.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl bg-surface p-3.5 shadow-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Cached Tokens
                  </p>
                  <p className="mt-1 font-mono text-base font-black text-foreground">
                    {cachedTokens.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl bg-surface p-3.5 shadow-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Output Tokens
                  </p>
                  <p className="mt-1 font-mono text-base font-black text-foreground">
                    {outputTokens.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl bg-surface p-3.5 shadow-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Total Tokens
                  </p>
                  <p className="mt-1 font-mono text-base font-black text-foreground">
                    {totalTokens.toLocaleString()}
                  </p>
                </div>
              </div>
            </Card>

            {/* Compact Lease Diagnostics */}
            <div className="rounded-2xl border border-border bg-surface px-5 py-3.5 text-xs shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <span className="font-semibold text-foreground-muted">
                  PostgreSQL Lease
                </span>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 font-mono text-[11px] tabular-nums">
                  <span>
                    <span className="text-foreground-subtle">owner: </span>
                    <span className="text-foreground">
                      {status?.simulation.leaseOwner ?? "none"}
                    </span>
                  </span>
                  <span>
                    <span className="text-foreground-subtle">expires: </span>
                    <span className="text-foreground">
                      {formatTimestamp(status?.simulation.leaseExpiresAt)}
                    </span>
                  </span>
                  <span>
                    <span className="text-foreground-subtle">lastFanViewer: </span>
                    <span className="text-foreground">
                      {formatTimestamp(status?.simulation.lastViewerAt)}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
