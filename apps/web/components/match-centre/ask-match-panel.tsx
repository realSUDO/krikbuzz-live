"use client";

import { useState } from "react";
import type { PublicUser } from "@krikbuzz/shared";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  IconSend,
  IconShieldAlert,
  IconSparkles,
  IconWifiOff,
} from "@/components/ui/icons";
import {
  ListSkeleton,
  SectionEmpty,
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
  askCatalog,
  lastSeq,
  currentUser,
  onRequestSignIn,
  connectionState,
  matchId,
  isApiLive = false,
  authToken = null,
  viewState = "ready",
  onRetry,
  embedded = false,
}: {
  quickPrompts: string[];
  askCatalog: Record<string, Omit<MockAskItem, "id">>;
  lastSeq: number;
  currentUser: PublicUser | null;
  onRequestSignIn: () => void;
  connectionState: ConnectionState;
  matchId?: string;
  isApiLive?: boolean;
  authToken?: string | null;
  viewState?: ViewState;
  onRetry?: () => void;
  embedded?: boolean;
}) {
  const [question, setQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [askError, setAskError] = useState<{
    question: string;
    message: string;
  } | null>(null);
  const [history, setHistory] = useState<MockAskItem[]>(
    isApiLive
      ? []
      : [
          {
            id: "ask-seed",
            ...askCatalog["who is the top scorer?"],
          },
        ]
  );

  const visibleHistory = isApiLive
    ? history.filter((item) => item.id !== "ask-seed")
    : history;
  const isOffline = connectionState === "offline";

  async function submitQuestion(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed || isOffline || !currentUser || isLoading) return;

    setAskError(null);
    setIsLoading(true);
    setQuestion("");

    if (isApiLive) {
      if (!matchId || !authToken) {
        setAskError({
          question: trimmed,
          message: "Please sign in to ask questions about the live match.",
        });
        setIsLoading(false);
        return;
      }

      const result = await requestLiveAnswer(matchId, authToken, trimmed);

      if (!result.ok) {
        setAskError({
          question: trimmed,
          message: result.message,
        });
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
      setHistory((prev) => [item, ...prev].slice(0, 6));
      setIsLoading(false);
      return;
    }

    window.setTimeout(() => {
      const key = trimmed.toLowerCase();
      const matched = askCatalog[key];

      const item: MockAskItem = matched
        ? { id: `ask-${Date.now()}`, ...matched, groundedSeq: lastSeq }
        : {
            id: `ask-${Date.now()}`,
            question: trimmed,
            answer:
              "I do not have enough grounded match data to answer that reliably. Try asking about current score, run rate, top scorer, or target equation.",
            groundedSeq: lastSeq,
            refused: true,
            factsUsed: ["policy:strict_grounding_refusal"],
            latencyMs: 240,
          };

      setHistory((prev) => [item, ...prev].slice(0, 4));
      setIsLoading(false);
    }, 450);
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  const innerBody = (
    <div className={cn("flex flex-col gap-3", embedded ? "p-3" : "px-4 pb-4")}>
      {viewState === "loading" && (
        <div className="rounded-xl bg-surface p-3 shadow-xs">
          <ListSkeleton rows={3} />
        </div>
      )}
      {viewState === "error" && (
        <SectionError
          title="Ask the Match unavailable"
          description="AI Q&A runs independently from live score delivery and can be retried without losing balls."
          onRetry={onRetry}
        />
      )}
      {viewState === "empty" && (
        <SectionEmpty
          title="No questions asked yet"
          description="Ask about scores, batters, bowlers, or chase equations using bounded match facts."
        />
      )}

      {viewState === "ready" && (
        <>
          {/* White quick-prompt pills */}
          <div className="flex flex-wrap gap-1.5">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isOffline || !currentUser || isLoading}
                onClick={() => void submitQuestion(prompt)}
                className={cn(
                  "rounded-full bg-surface px-3 py-1.5 text-left text-[11px] font-semibold text-foreground-muted shadow-xs transition-colors",
                  "hover:bg-pastel-sky hover:text-lime disabled:cursor-not-allowed disabled:opacity-45"
                )}
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Grounded Q&A Cards */}
          <div
            aria-live="polite"
            className={cn(
              "kb-scroll space-y-2.5 overflow-y-auto",
              embedded ? "max-h-[290px]" : "max-h-[380px]"
            )}
          >
            {isLoading && (
              <div className="rounded-xl bg-surface px-3.5 py-3 text-xs font-medium text-lime shadow-xs">
                Checking bounded match facts through seq #{lastSeq}…
              </div>
            )}

            {askError && (
              <div
                role="alert"
                className="rounded-xl border border-wicket-border bg-pastel-rose px-3.5 py-3 text-xs text-wicket shadow-xs"
              >
                <p className="font-semibold">{askError.message}</p>
                <button
                  type="button"
                  disabled={isLoading || isOffline}
                  onClick={() => void submitQuestion(askError.question)}
                  className="mt-2 rounded-full bg-surface px-3 py-1 text-[11px] font-bold text-foreground shadow-xs transition-colors hover:bg-surface-sunken disabled:opacity-50"
                >
                  Retry question
                </button>
              </div>
            )}

            {!isLoading && visibleHistory.length === 0 && !askError && (
              <div className="rounded-xl bg-surface/80 px-3.5 py-3 text-xs text-foreground-muted shadow-xs">
                Ask about current score, run rate, top batters, bowlers, or chase equations. Answers are grounded strictly in live match facts.
              </div>
            )}

            {visibleHistory.map((item) => (
              <article
                key={item.id}
                className={cn(
                  "rounded-xl p-3.5 text-xs shadow-xs",
                  item.refused
                    ? "border border-six-border bg-pastel-butter"
                    : "bg-surface"
                )}
              >
                <p className="font-bold text-foreground">{item.question}</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/90">
                  {item.answer}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-full bg-surface-sunken px-3 py-1 text-[10px] font-mono tabular-nums">
                  {item.refused ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-stale">
                      <IconShieldAlert size={11} />
                      Refused · Out of scope
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-lime">
                      <IconSparkles size={11} />
                      Grounded at seq #{item.groundedSeq}
                    </span>
                  )}
                  <span className="text-foreground-subtle">{item.latencyMs}ms</span>
                </div>
              </article>
            ))}
          </div>

          {/* White pill composer */}
          {isOffline ? (
            <div className="flex items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-xs font-medium text-foreground-muted shadow-xs">
              <IconWifiOff size={14} className="shrink-0 text-offline" />
              <span>Ask the Match is paused while offline.</span>
            </div>
          ) : !currentUser ? (
            <div className="flex items-center justify-between gap-3 rounded-full bg-surface py-1.5 pl-4 pr-1.5 shadow-xs">
              <p className="truncate text-xs font-medium text-foreground-muted">
                Sign in to ask match questions
              </p>
              <Button variant="primary" size="sm" onClick={onRequestSignIn}>
                Sign in
              </Button>
            </div>
          ) : (
            <form onSubmit={handleFormSubmit} className="space-y-1.5">
              <div className="flex items-center gap-2 rounded-full bg-surface p-1.5 pl-3 shadow-xs">
                <Input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask about batters, bowlers, run rate…"
                  aria-label="Ask a question about the match"
                  disabled={isLoading}
                  className="h-9 border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-0"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  disabled={isLoading || !question.trim()}
                  aria-label="Submit question"
                >
                  <IconSend size={14} />
                </Button>
              </div>
              <p className="px-2 text-[10px] font-medium text-foreground-muted">
                Strictly bounded stats · Refuses speculation
              </p>
            </form>
          )}
        </>
      )}
    </div>
  );

  if (embedded) return innerBody;

  return (
    <Card tone="periwinkle">
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-boundary shadow-xs">
            <IconSparkles size={14} />
          </span>
          <CardTitle>Ask the Match</CardTitle>
        </div>
        <span className="rounded-full bg-surface px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-boundary shadow-xs">
          Grounded AI
        </span>
      </CardHeader>
      {innerBody}
    </Card>
  );
}
