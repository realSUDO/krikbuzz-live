"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatMessage, PublicUser } from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconSend, IconWifiOff } from "@/components/ui/icons";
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

export type ChatMatchOption = {
  id: string;
  label: string;
};

export function FanChat({
  messages,
  onSendMessage,
  currentUser,
  onRequestSignIn,
  connectionState,
  isApiLive = false,
  viewState = "ready",
  onRetry,
  embedded = false,
  externalError = null,
  matchLabel,
  liveMatches = [],
  activeMatchId,
  onSelectMatch,
}: {
  messages: ChatMessage[];
  onSendMessage: (text: string) => void | boolean | Promise<void | boolean>;
  currentUser: PublicUser | null;
  onRequestSignIn: () => void;
  connectionState: ConnectionState;
  isApiLive?: boolean;
  viewState?: ViewState;
  onRetry?: () => void;
  embedded?: boolean;
  externalError?: string | null;
  matchLabel?: string;
  liveMatches?: ChatMatchOption[];
  activeMatchId?: string;
  onSelectMatch?: (matchId: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "moderation" | "rate_limit" | "validation";
    message: string;
  } | null>(null);
  const sentTimestampsRef = useRef<number[]>([]);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const isOffline = connectionState === "offline";
  const showMatchPicker = liveMatches.length > 1 && Boolean(onSelectMatch);

  // Auto-scroll to latest message (YouTube Live / Kick stream feel)
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, activeMatchId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSending) return;
    setFeedback(null);

    const text = draft.trim();
    if (!text) return;
    if (text.length > MAX_LENGTH) {
      setFeedback({
        kind: "validation",
        message: `Max ${MAX_LENGTH} characters.`,
      });
      return;
    }

    if (!isApiLive) {
      const now = Date.now();
      sentTimestampsRef.current = sentTimestampsRef.current.filter(
        (ts) => now - ts < RATE_LIMIT_WINDOW_MS
      );
      if (sentTimestampsRef.current.length >= RATE_LIMIT_MAX) {
        setFeedback({
          kind: "rate_limit",
          message: "Slow down. Max 5 messages per 10 seconds.",
        });
        return;
      }

      const lower = text.toLowerCase();
      if (FLAGGED_TERMS.some((term) => lower.includes(term))) {
        setFeedback({
          kind: "moderation",
          message: "Message blocked by moderation.",
        });
        return;
      }

      sentTimestampsRef.current.push(now);
      await onSendMessage(text);
      setDraft("");
      return;
    }

    setIsSending(true);
    try {
      const result = await onSendMessage(text);
      if (result !== false) {
        setDraft("");
      }
    } finally {
      setIsSending(false);
    }
  }

  const headerStrip = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-foreground/[0.08] px-3.5 py-2">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="h-3.5 w-1 rounded-full bg-live" />
        <h2 className="text-base font-semibold leading-snug tracking-[-0.015em] text-foreground">
          Live Chat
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
          aria-label="Select live match chat"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {liveMatches.map((m) => {
            const active = m.id === activeMatchId;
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

  const errorText = feedback?.message ?? externalError;

  const innerBody = (
    <div className="flex flex-col">
      {/* Show compact match picker even when embedded (only when >1 live match) */}
      {embedded && showMatchPicker && headerStrip}

      {viewState === "loading" && (
        <div className="p-3.5">
          <ListSkeleton rows={4} />
        </div>
      )}
      {viewState === "error" && (
        <div className="p-3.5">
          <SectionError title="Chat unavailable" onRetry={onRetry} />
        </div>
      )}
      {(viewState === "empty" ||
        (viewState === "ready" && messages.length === 0)) && (
        <div className="p-4">
          <SectionEmpty
            title="Quiet in here"
            description="Say hello to get the stream going."
            className="border-0 bg-transparent py-8"
          />
        </div>
      )}

      {/* Tight, borderless YouTube Live / Kick-style message flow */}
      {viewState === "ready" && messages.length > 0 && (
        <div
          role="log"
          aria-label="Fan chat messages"
          aria-live="polite"
          className={cn(
            "kb-scroll space-y-1.5 overflow-y-auto px-3.5 py-2.5",
            embedded ? "h-[300px]" : "h-[380px]"
          )}
        >
          {messages.map((msg) => {
            const isSelf = currentUser?.id === msg.userId;
            return (
              <div
                key={msg.id}
                className="group flex items-start gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-foreground/[0.04]"
              >
                <Avatar
                  name={msg.displayName}
                  highlight={isSelf}
                  className="mt-0.5 h-5 w-5 shrink-0 text-[8px]"
                />
                <p className="min-w-0 flex-1 break-words text-[13px] leading-snug text-foreground">
                  <span
                    className={cn(
                      "mr-1.5 font-semibold",
                      isSelf ? "text-lime" : "text-foreground-muted"
                    )}
                  >
                    {msg.displayName}
                  </span>
                  <span>{msg.text}</span>
                </p>
                <span className="mt-0.5 shrink-0 font-mono text-[11px] text-foreground-subtle opacity-0 transition-opacity group-hover:opacity-100 tabular-nums">
                  {formatClockTime(msg.createdAt)}
                </span>
              </div>
            );
          })}
          <div ref={scrollEndRef} />
        </div>
      )}

      {/* Inline error toast only when triggered */}
      {viewState === "ready" && errorText && (
        <p
          role="alert"
          className="mx-3.5 mb-2 rounded-lg bg-wicket-soft px-3 py-1.5 text-[11px] font-medium text-wicket"
        >
          {errorText}
        </p>
      )}

      {/* Sleek bottom composer bar */}
      {viewState === "ready" && (
        <div className="border-t border-hairline p-2.5">
          {isOffline ? (
            <div className="flex items-center justify-center gap-1.5 py-1 text-xs text-foreground-muted">
              <IconWifiOff size={13} className="shrink-0 text-offline" />
              <span>Chat paused offline</span>
            </div>
          ) : !currentUser ? (
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-xs text-foreground-muted">
                Sign in to chat
              </span>
              <Button variant="primary" size="sm" onClick={onRequestSignIn}>
                Sign in
              </Button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)}>
              <div className="flex items-center gap-1.5 rounded-full border border-foreground/[0.12] bg-foreground/[0.04] pl-3.5 pr-1 py-1 focus-within:border-lime">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder="Chat…"
                  maxLength={MAX_LENGTH}
                  aria-label="Fan chat message"
                  disabled={isSending}
                  className="h-8 min-w-0 flex-1 bg-transparent text-[13px] text-foreground placeholder:text-foreground-subtle outline-none disabled:opacity-50"
                />
                {draft.length > 200 && (
                  <span className="shrink-0 font-mono text-[10px] text-foreground-subtle tabular-nums">
                    {draft.length}/{MAX_LENGTH}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={isSending || !draft.trim()}
                  aria-label="Send message"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lime text-lime-foreground transition-opacity hover:bg-lime-hover disabled:opacity-35"
                >
                  <IconSend size={13} />
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );

  if (embedded) return innerBody;

  return (
    <Card tone="mint" className="overflow-hidden">
      {headerStrip}
      {innerBody}
    </Card>
  );
}
