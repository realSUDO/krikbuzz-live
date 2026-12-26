"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicUser } from "@krikbuzz/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  IconSend,
  IconShieldAlert,
  IconSparkles,
  IconWifiOff,
} from "@/components/ui/icons";
import type { ChatMatchOption } from "@/components/match-centre/fan-chat";
import {
  ListSkeleton,
  SectionError,
} from "@/components/match-centre/state-views";
import { askMatch } from "@/lib/live-match-client";
import type {
  ConnectionState,
  MockAskItem,
  ViewState,
} from "@/components/match-centre/types";
import { cn } from "@/lib/utils";

async function requestLiveAnswer(
  matchId: string,
  authToken: string,
  question: string
): Promise<
  | {
      ok: true;
      id: string;
      answer: string;
      refused: boolean;
      groundedSeq?: number;
      factsUsed: string[];
      latencyMs: number;
    }
  | { ok: false; message: string }
> {
  const startedAt = performance.now();
  const res = await askMatch(matchId, authToken, question);
  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

  if (!res.ok) {
    return { ok: false, message: res.error };
  }

  return {
    ok: true,
    id: `ask-${Date.now()}`,
    answer: res.data.answer,
    refused: Boolean(res.data.refused),
    groundedSeq: res.data.groundedSeq,
    factsUsed: res.data.factsUsed ?? [],
    latencyMs,
  };
}

export function AskMatchPanel({
  quickPrompts,
  lastSeq,
  currentUser,
  onRequestSignIn,
  connectionState,
  matchId,
  matchLabel,
  liveMatches = [],
  onSelectMatch,
  isApiLive = false,
  authToken = null,
  viewState = "ready",
  onRetry,
  embedded = false,
}: {
  quickPrompts: string[];
  lastSeq: number;
  currentUser: PublicUser | null;
  onRequestSignIn: () => void;
  connectionState: ConnectionState;
  matchId?: string;
  matchLabel?: string;
  liveMatches?: ChatMatchOption[];
  onSelectMatch?: (matchId: string) => void;
  isApiLive?: boolean;
  authToken?: string | null;
  viewState?: ViewState;
  onRetry?: () => void;
  embedded?: boolean;
}) {
  const [question, setQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorByMatch, setErrorByMatch] = useState<
    Record<string, { question: string; message: string } | null>
  >({});
  // Keyed per matchId so switching live matches never shows answers from another match
  const [historyByMatch, setHistoryByMatch] = useState<
    Record<string, MockAskItem[]>
  >({});
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const threadKey = matchId ?? "default";
  const history = historyByMatch[threadKey] ?? [];
  const askError = errorByMatch[threadKey] ?? null;
  const isOffline = connectionState === "offline";
  const showMatchPicker = liveMatches.length > 1 && Boolean(onSelectMatch);

  // Chronological order (oldest -> newest) like modern AI / livestream chats
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [history.length, isLoading, threadKey]);

  async function submitQuestion(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed || isOffline || !currentUser || isLoading) return;

    setErrorByMatch((prev) => ({ ...prev, [threadKey]: null }));
    setIsLoading(true);
    setQuestion("");

    if (!isApiLive || !matchId || !authToken) {
      setErrorByMatch((prev) => ({
        ...prev,
        [threadKey]: {
          question: trimmed,
          message: !isApiLive
            ? "Live server unreachable."
            : "Sign in to ask questions.",
        },
      }));
      setIsLoading(false);
      return;
    }

    const result = await requestLiveAnswer(matchId, authToken, trimmed);

    if (!result.ok) {
      setErrorByMatch((prev) => ({
        ...prev,
        [threadKey]: { question: trimmed, message: result.message },
      }));
      setIsLoading(false);
      return;
    }

    const item: MockAskItem = {
      id: result.id,
      question: trimmed,
      answer: result.answer,
      groundedSeq: result.groundedSeq ?? lastSeq,
      refused: result.refused,
      factsUsed: result.factsUsed,
      latencyMs: result.latencyMs,
    };
    setHistoryByMatch((prev) => ({
      ...prev,
      [threadKey]: [...(prev[threadKey] ?? []), item].slice(-10),
    }));
    setIsLoading(false);
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  const headerStrip = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-foreground/[0.08] px-3.5 py-2">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="h-3.5 w-1 rounded-full bg-boundary" />
        <h2 className="inline-flex items-center gap-1.5 text-base font-semibold leading-snug tracking-[-0.015em] text-foreground">
          <IconSparkles size={14} className="text-boundary" />
          Ask AI
        </h2>
        {!showMatchPicker && matchLabel && (
          <span className="text-xs font-medium text-foreground-subtle">
            {matchLabel}
          </span>
        )}
      </div>

      {showMatchPicker && (
        <div
          role="group"
          aria-label="Select live match for Ask AI"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {liveMatches.map((m) => {
            const active = m.id === matchId;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectMatch?.(m.id)}
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold transition-colors",
                  active
                    ? "bg-lime text-lime-foreground"
                    : "bg-foreground/[0.06] text-foreground-muted hover:text-foreground"
                )}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const innerBody = (
    <div className="flex flex-col">
      {embedded && showMatchPicker && headerStrip}

      {viewState === "loading" && (
        <div className="p-3.5">
          <ListSkeleton rows={3} />
        </div>
      )}
      {viewState === "error" && (
        <div className="p-3.5">
          <SectionError title="Ask AI unavailable" onRetry={onRetry} />
        </div>
      )}

      {viewState === "ready" && (
        <>
          <div
            aria-live="polite"
            className={cn(
              "kb-scroll flex flex-col gap-3 overflow-y-auto px-3.5 py-3",
              embedded ? "h-[300px]" : "h-[380px]"
            )}
          >
            {/* Empty state — compact quick-prompt chips only when thread is empty */}
            {!isLoading && history.length === 0 && !askError && (
              <div className="mt-auto space-y-2.5 py-2">
                <p className="text-xs text-foreground-muted">
                  Ask anything about {matchLabel ?? "this match"}:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={isOffline || isLoading}
                      onClick={() => {
                        if (!currentUser) {
                          onRequestSignIn();
                          return;
                        }
                        void submitQuestion(prompt);
                      }}
                      className="rounded-full border border-foreground/[0.12] bg-foreground/[0.04] px-3 py-1.5 text-left text-[11px] font-medium text-foreground transition-colors hover:border-lime-border hover:bg-lime-soft/50 disabled:opacity-45"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Chat bubbles — user right, AI left */}
            {history.map((item) => (
              <div key={item.id} className="space-y-2">
                <div className="flex justify-end">
                  <p className="max-w-[82%] rounded-2xl rounded-br-sm bg-lime px-3 py-2 text-[13px] leading-snug text-lime-foreground">
                    {item.question}
                  </p>
                </div>

                <div className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                      item.refused
                        ? "bg-six-soft text-stale"
                        : "bg-boundary-soft text-boundary"
                    )}
                  >
                    {item.refused ? (
                      <IconShieldAlert size={11} />
                    ) : (
                      <IconSparkles size={11} />
                    )}
                  </span>
                  <p
                    className={cn(
                      "max-w-[88%] text-[13px] leading-relaxed",
                      item.refused
                        ? "rounded-xl bg-six-soft px-3 py-2 text-foreground"
                        : "text-foreground"
                    )}
                  >
                    {item.answer}
                  </p>
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex items-center gap-2 text-xs text-foreground-muted">
                <IconSparkles size={13} className="animate-pulse text-boundary" />
                <span>Checking live stats…</span>
              </div>
            )}

            {askError && (
              <div
                role="alert"
                className="rounded-xl bg-wicket-soft px-3 py-2 text-xs text-wicket"
              >
                <p>{askError.message}</p>
                <button
                  type="button"
                  disabled={isLoading || isOffline}
                  onClick={() => void submitQuestion(askError.question)}
                  className="mt-1.5 font-semibold text-foreground underline disabled:opacity-50"
                >
                  Retry
                </button>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Sleek bottom composer bar */}
          <div className="border-t border-hairline p-2.5">
            {isOffline ? (
              <div className="flex items-center justify-center gap-1.5 py-1 text-xs text-foreground-muted">
                <IconWifiOff size={13} className="shrink-0 text-offline" />
                <span>Ask AI paused offline</span>
              </div>
            ) : !currentUser ? (
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-xs text-foreground-muted">
                  Sign in to ask AI
                </span>
                <Button variant="primary" size="sm" onClick={onRequestSignIn}>
                  Sign in
                </Button>
              </div>
            ) : (
              <form onSubmit={handleFormSubmit}>
                <div className="flex items-center gap-1.5 rounded-full border border-foreground/[0.12] bg-foreground/[0.04] pl-3.5 pr-1 py-1 focus-within:border-lime">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask about the match…"
                    aria-label="Ask a question about the match"
                    disabled={isLoading}
                    className="h-8 min-w-0 flex-1 bg-transparent text-[13px] text-foreground placeholder:text-foreground-subtle outline-none disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={isLoading || !question.trim()}
                    aria-label="Submit question"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lime text-lime-foreground transition-opacity hover:bg-lime-hover disabled:opacity-35"
                  >
                    <IconSend size={13} />
                  </button>
                </div>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  );

  if (embedded) return innerBody;

  return (
    <Card tone="periwinkle" className="overflow-hidden">
      {headerStrip}
      {innerBody}
    </Card>
  );
}
