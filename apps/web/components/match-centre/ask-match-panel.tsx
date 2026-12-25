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
import type {
  ConnectionState,
  MockAskItem,
  ViewState,
} from "@/components/match-centre/types";
import { cn } from "@/lib/utils";

export function AskMatchPanel({
  quickPrompts,
  askCatalog,
  lastSeq,
  currentUser,
  onRequestSignIn,
  connectionState,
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
  viewState?: ViewState;
  onRetry?: () => void;
  embedded?: boolean;
}) {
  const [question, setQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [history, setHistory] = useState<MockAskItem[]>([
    {
      id: "ask-seed",
      ...askCatalog["who is the top scorer?"],
    },
  ]);

  const isOffline = connectionState === "offline";

  function submitQuestion(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed || isOffline || !currentUser || isLoading) return;

    setIsLoading(true);
    setQuestion("");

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
    submitQuestion(question);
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
                onClick={() => submitQuestion(prompt)}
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

            {history.map((item) => (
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
