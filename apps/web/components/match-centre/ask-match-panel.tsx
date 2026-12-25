"use client";

import { useState } from "react";
import type { PublicUser } from "@krikbuzz/shared";
import { Badge } from "@/components/ui/badge";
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

  const content = (
    <div className="flex flex-col">
      {viewState === "loading" && (
        <div className="p-4">
          <ListSkeleton rows={3} />
        </div>
      )}
      {viewState === "error" && (
        <div className="p-4">
          <SectionError
            title="Ask the Match unavailable"
            description="AI Q&A runs independently from live score delivery and can be retried without losing balls."
            onRetry={onRetry}
          />
        </div>
      )}
      {viewState === "empty" && (
        <div className="p-4">
          <SectionEmpty
            title="No questions asked yet"
            description="Ask about scores, batters, bowlers, or chase equations using bounded match facts."
          />
        </div>
      )}

      {viewState === "ready" && (
        <>
          {/* Suggested Quick Prompts */}
          <div className="border-b border-border px-4 py-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-foreground-subtle">
              Quick Prompts
            </p>
            <div className="flex flex-wrap gap-1.5">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isOffline || !currentUser || isLoading}
                  onClick={() => submitQuestion(prompt)}
                  className={cn(
                    "rounded-sm border border-border-strong bg-surface-sunken px-2.5 py-1.5 text-left text-[11px] text-foreground-muted transition-colors",
                    "hover:border-lime-border hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45"
                  )}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          {/* Grounded Q&A Feed */}
          <div
            aria-live="polite"
            className={cn(
              "kb-scroll space-y-3 overflow-y-auto px-4 py-3",
              embedded ? "max-h-[300px]" : "max-h-[380px]"
            )}
          >
            {isLoading && (
              <div className="rounded-md border border-lime-border/60 bg-lime-soft/30 px-3 py-2.5 text-xs text-lime">
                Querying bounded match facts through seq #{lastSeq}…
              </div>
            )}

            {history.map((item) => (
              <article
                key={item.id}
                className={cn(
                  "rounded-md border p-3 text-xs",
                  item.refused
                    ? "border-[rgba(249,115,22,0.35)] bg-stale-soft/50"
                    : "border-border bg-surface-sunken"
                )}
              >
                <p className="font-semibold text-foreground">{item.question}</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/90">
                  {item.answer}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-[10px] font-mono text-foreground-subtle tabular-nums">
                  {item.refused ? (
                    <span className="inline-flex items-center gap-1 text-stale">
                      <IconShieldAlert size={11} />
                      Refused · Out of scope
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-lime">
                      <IconSparkles size={11} />
                      Grounded at seq #{item.groundedSeq}
                    </span>
                  )}
                  <span>{item.latencyMs}ms</span>
                </div>
              </article>
            ))}
          </div>

          {/* Input */}
          <div className="border-t border-border bg-surface-sunken p-3">
            {isOffline ? (
              <div className="flex items-center gap-2 rounded-md border border-[rgba(148,163,155,0.3)] bg-offline-soft px-3 py-2 text-xs text-foreground-muted">
                <IconWifiOff size={14} className="shrink-0 text-offline" />
                <span>Ask the Match is disabled while offline.</span>
              </div>
            ) : !currentUser ? (
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-foreground-muted">
                  Sign in to ask grounded match questions.
                </p>
                <Button variant="secondary" size="sm" onClick={onRequestSignIn}>
                  Sign in
                </Button>
              </div>
            ) : (
              <form onSubmit={handleFormSubmit} className="space-y-2">
                <div className="flex items-center gap-2">
                  <Input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask about batters, bowlers, run rate…"
                    aria-label="Ask a question about the match"
                    disabled={isLoading}
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="h-10 shrink-0 px-3"
                    disabled={isLoading || !question.trim()}
                    aria-label="Submit question"
                  >
                    <IconSend size={14} />
                  </Button>
                </div>
                <p className="text-[10px] text-foreground-subtle">
                  Answers strictly from bounded PostgreSQL stats · Refuses speculation
                </p>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <IconSparkles size={14} className="text-lime" />
          <CardTitle>Ask the Match</CardTitle>
        </div>
        <Badge variant="outline" className="text-[10px] uppercase tracking-wider">
          Grounded AI
        </Badge>
      </CardHeader>
      {content}
    </Card>
  );
}
