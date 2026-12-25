"use client";

import { useRef, useState } from "react";
import type { ChatMessage, PublicUser } from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  IconMessage,
  IconSend,
  IconShieldAlert,
  IconWifiOff,
} from "@/components/ui/icons";
import {
  ListSkeleton,
  SectionEmpty,
  SectionError,
} from "@/components/match-centre/state-views";
import type { ConnectionState, ViewState } from "@/components/match-centre/types";
import { cn, formatClockTime } from "@/lib/utils";

const MAX_LENGTH = 240;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10_000;
const FLAGGED_TERMS = ["abuse", "idiot", "hate", "spam"];

export function FanChat({
  messages,
  onSendMessage,
  currentUser,
  onRequestSignIn,
  connectionState,
  viewState = "ready",
  onRetry,
  embedded = false,
}: {
  messages: ChatMessage[];
  onSendMessage: (text: string) => void;
  currentUser: PublicUser | null;
  onRequestSignIn: () => void;
  connectionState: ConnectionState;
  viewState?: ViewState;
  onRetry?: () => void;
  embedded?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState<{
    kind: "moderation" | "rate_limit" | "validation";
    message: string;
  } | null>(null);
  const sentTimestampsRef = useRef<number[]>([]);
  const isOffline = connectionState === "offline";

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const text = draft.trim();
    if (!text) {
      setFeedback({
        kind: "validation",
        message: "Write a message before sending.",
      });
      return;
    }
    if (text.length > MAX_LENGTH) {
      setFeedback({
        kind: "validation",
        message: `Messages must be ${MAX_LENGTH} characters or fewer.`,
      });
      return;
    }

    const now = Date.now();
    sentTimestampsRef.current = sentTimestampsRef.current.filter(
      (ts) => now - ts < RATE_LIMIT_WINDOW_MS
    );

    if (sentTimestampsRef.current.length >= RATE_LIMIT_MAX) {
      setFeedback({
        kind: "rate_limit",
        message:
          "Rate limit preview (HTTP 429): max 5 messages per 10 seconds.",
      });
      return;
    }

    const lower = text.toLowerCase();
    if (FLAGGED_TERMS.some((term) => lower.includes(term))) {
      setFeedback({
        kind: "moderation",
        message:
          "Blocked by AI moderation preview (HTTP 422). Message was not saved or broadcast.",
      });
      return;
    }

    sentTimestampsRef.current.push(now);
    onSendMessage(text);
    setDraft("");
  }

  const content = (
    <div className="flex flex-col">
      {viewState === "loading" && (
        <div className="p-4">
          <ListSkeleton rows={4} />
        </div>
      )}
      {viewState === "error" && (
        <div className="p-4">
          <SectionError title="Fan chat unavailable" onRetry={onRetry} />
        </div>
      )}
      {viewState === "empty" && (
        <div className="p-4">
          <SectionEmpty
            title="No messages yet"
            description="Start the conversation for India vs Australia. All messages pass AI moderation before broadcast."
          />
        </div>
      )}

      {viewState === "ready" && (
        <>
          <div
            role="log"
            aria-label="Fan chat messages"
            aria-live="polite"
            className={cn(
              "kb-scroll space-y-3 overflow-y-auto px-4 py-3",
              embedded ? "max-h-[340px]" : "max-h-[420px]"
            )}
          >
            {messages.map((msg) => {
              const isSelf = currentUser?.id === msg.userId;
              return (
                <div
                  key={msg.id}
                  className={cn(
                    "flex items-start gap-2.5",
                    isSelf && "rounded-md bg-lime-soft/20 p-2 -mx-2"
                  )}
                >
                  <Avatar
                    name={msg.displayName}
                    highlight={isSelf}
                    className="mt-0.5 h-6 w-6 text-[9px]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          "truncate text-xs font-semibold",
                          isSelf ? "text-lime" : "text-foreground"
                        )}
                      >
                        {msg.displayName}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-foreground-subtle tabular-nums">
                        {formatClockTime(msg.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-[13px] leading-snug text-foreground/90">
                      {msg.text}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Feedback Banners (422 Moderation / 429 Rate Limit / Validation) */}
          {feedback && (
            <div
              role="alert"
              className={cn(
                "mx-4 mb-2 flex items-start gap-2 rounded-md border px-3 py-2 text-xs",
                feedback.kind === "moderation"
                  ? "border-wicket-border bg-wicket-soft text-foreground"
                  : "border-[rgba(234,179,8,0.35)] bg-reconnecting-soft text-foreground"
              )}
            >
              <IconShieldAlert
                size={14}
                className={cn(
                  "mt-0.5 shrink-0",
                  feedback.kind === "moderation"
                    ? "text-wicket"
                    : "text-reconnecting"
                )}
              />
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Composer */}
          <div className="border-t border-border bg-surface-sunken p-3">
            {isOffline ? (
              <div className="flex items-center gap-2 rounded-md border border-[rgba(148,163,155,0.3)] bg-offline-soft px-3 py-2 text-xs text-foreground-muted">
                <IconWifiOff size={14} className="shrink-0 text-offline" />
                <span>Chat composer is disabled while offline.</span>
              </div>
            ) : !currentUser ? (
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-foreground-muted">
                  Read-only as guest. Sign in to join fan chat.
                </p>
                <Button variant="secondary" size="sm" onClick={onRequestSignIn}>
                  Sign in
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-2">
                <div className="flex items-center gap-2">
                  <Input
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      if (feedback) setFeedback(null);
                    }}
                    placeholder="Say something about the chase…"
                    maxLength={MAX_LENGTH}
                    aria-label="Fan chat message"
                    className="h-10 text-sm"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="h-10 shrink-0 px-3"
                    aria-label="Send message"
                  >
                    <IconSend size={14} />
                  </Button>
                </div>

                <div className="flex items-center justify-between text-[10px] text-foreground-subtle tabular-nums">
                  <span>Moderated · 5 msgs / 10s limit</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFeedback({
                          kind: "moderation",
                          message:
                            "Blocked by AI moderation preview (HTTP 422). Message was not saved or broadcast.",
                        })
                      }
                      className="underline decoration-border-strong underline-offset-2 hover:text-foreground-muted"
                    >
                      Preview 422
                    </button>
                    <span>
                      {draft.length}/{MAX_LENGTH}
                    </span>
                  </div>
                </div>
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
          <IconMessage size={14} className="text-lime" />
          <CardTitle>Fan Chat</CardTitle>
        </div>
        <Badge variant="outline" className="text-[10px] uppercase tracking-wider">
          Moderated
        </Badge>
      </CardHeader>
      {content}
    </Card>
  );
}
