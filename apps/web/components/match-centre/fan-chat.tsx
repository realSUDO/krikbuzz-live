"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ChatMessage, PublicUser } from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconSend, IconWifiOff, IconX } from "@/components/ui/icons";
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
const GROUP_WINDOW_MS = 2 * 60 * 1000;

export type ChatMatchOption = {
  id: string;
  label: string;
};

export type SendChatResult =
  | void
  | boolean
  | { ok: true; message?: ChatMessage }
  | { ok: false; error: string };

type PendingChatMessage = {
  tempId: string;
  matchId: string;
  userId: string;
  displayName: string;
  image?: ChatMessage["image"];
  text: string;
  createdAt: string;
  status: "sending" | "failed";
  error?: string;
};

type DisplayMessage = ChatMessage & {
  pendingStatus?: "sending" | "failed";
  pendingError?: string;
  tempId?: string;
};

function isSameAuthorGroup(prev: DisplayMessage | undefined, curr: DisplayMessage): boolean {
  if (!prev) return false;
  if (prev.userId !== curr.userId) return false;
  if (prev.pendingStatus === "failed" || curr.pendingStatus === "failed") return false;
  const prevTs = Date.parse(prev.createdAt);
  const currTs = Date.parse(curr.createdAt);
  if (Number.isNaN(prevTs) || Number.isNaN(currTs)) return true;
  return currTs - prevTs <= GROUP_WINDOW_MS;
}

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
  onSendMessage: (text: string) => SendChatResult | Promise<SendChatResult>;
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
  const [pending, setPending] = useState<PendingChatMessage[]>([]);
  const [feedback, setFeedback] = useState<{
    kind: "moderation" | "rate_limit" | "validation";
    message: string;
  } | null>(null);
  const sentTimestampsRef = useRef<number[]>([]);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const tempCounterRef = useRef(0);
  const isOffline = connectionState === "offline";
  const showMatchPicker = liveMatches.length > 1 && Boolean(onSelectMatch);

  // Merge confirmed messages with optimistic Discord-style pending/failed rows
  const displayMessages: DisplayMessage[] = useMemo(() => {
    const scopeId = activeMatchId ?? messages[0]?.matchId ?? "";
    const confirmed: DisplayMessage[] = messages.map((m) => ({ ...m }));
    const relevantPending = pending.filter(
      (p) => !scopeId || p.matchId === scopeId
    );
    const extras: DisplayMessage[] = relevantPending.map((p) => ({
      id: p.tempId,
      tempId: p.tempId,
      matchId: p.matchId,
      userId: p.userId,
      displayName: p.displayName,
      image: p.image ?? null,
      text: p.text,
      createdAt: p.createdAt,
      pendingStatus: p.status,
      pendingError: p.error,
    }));
    return [...confirmed, ...extras];
  }, [messages, pending, activeMatchId]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [displayMessages.length, activeMatchId]);

  function dismissPending(tempId: string) {
    setPending((prev) => prev.filter((p) => p.tempId !== tempId));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || isOffline) return;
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

    // Discord-style optimistic UI: clear composer immediately and render greyed-out pending message
    tempCounterRef.current += 1;
    const tempId = `pending-${Date.now()}-${tempCounterRef.current}`;
    const optimistic: PendingChatMessage = {
      tempId,
      matchId: activeMatchId ?? "",
      userId: currentUser.id,
      displayName: currentUser.name,
      image: currentUser.image ?? null,
      text,
      createdAt: new Date().toISOString(),
      status: "sending",
    };

    setPending((prev) => [...prev, optimistic]);
    setDraft("");

    const result = await onSendMessage(text);
    const failed =
      result === false ||
      (typeof result === "object" && result !== null && result.ok === false);

    if (failed) {
      const errorMsg =
        typeof result === "object" && result !== null && "error" in result
          ? result.error
          : externalError ?? "Message could not be sent.";
      setPending((prev) =>
        prev.map((p) =>
          p.tempId === tempId
            ? { ...p, status: "failed", error: errorMsg }
            : p
        )
      );
      return;
    }

    // Remove optimistic copy cleanly once confirmed (real message is in parent/WS stream)
    setPending((prev) => prev.filter((p) => p.tempId !== tempId));
  }

  const headerStrip = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="kb-live-dot h-2 w-2 rounded-full" />
        <h2 className="text-[15px] font-bold leading-snug tracking-[-0.015em] text-foreground">
          Live Chat
        </h2>
        {!showMatchPicker && matchLabel && (
          <span className="rounded-full bg-surface-elevated px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted">
            {matchLabel}
          </span>
        )}
      </div>

      {!showMatchPicker && messages.length > 0 && (
        <span className="font-mono text-[11px] font-medium text-foreground-subtle tabular-nums">
          {messages.length} msgs
        </span>
      )}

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

  const innerBody = (
    <div className="flex flex-col">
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
        (viewState === "ready" && displayMessages.length === 0)) && (
        <div className="p-4">
          <SectionEmpty
            title="Quiet in here"
            description="Say hello to get the chat going."
            className="border-0 bg-transparent py-8"
          />
        </div>
      )}

      {/* Discord-style grouped chat feed with optimistic greyed-out sending state */}
      {viewState === "ready" && displayMessages.length > 0 && (
        <div
          role="log"
          aria-label="Fan chat messages"
          aria-live="polite"
          className={cn(
            "kb-scroll overflow-y-auto overscroll-contain px-3 py-2.5",
            embedded ? "h-[320px]" : "h-[min(56dvh,420px)]"
          )}
        >
          {displayMessages.map((msg, idx) => {
            const isSelf = currentUser?.id === msg.userId;
            const grouped = isSameAuthorGroup(displayMessages[idx - 1], msg);
            const isSending = msg.pendingStatus === "sending";
            const isFailed = msg.pendingStatus === "failed";

            return (
              <div
                key={msg.id}
                className={cn(
                  "group flex items-start gap-2.5 rounded-lg px-2 transition-colors",
                  grouped ? "mt-0.5 py-0.5" : "mt-2.5 first:mt-0 py-1",
                  isFailed
                    ? "bg-wicket-soft/75"
                    : "hover:bg-surface-sunken",
                  isSending && "opacity-50"
                )}
              >
                {/* Show avatar only on the first message of a consecutive group */}
                <div className="w-7 shrink-0">
                  {!grouped ? (
                    <Avatar
                      name={msg.displayName}
                      src={msg.image}
                      highlight={isSelf}
                      className="mt-0.5 h-7 w-7 text-[9px]"
                    />
                  ) : (
                    <span className="mt-1 hidden text-center font-mono text-[9.5px] text-foreground-subtle opacity-0 transition-opacity group-hover:opacity-100 tabular-nums sm:block">
                      {formatClockTime(msg.createdAt)}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  {!grouped && (
                    <div className="flex items-baseline gap-2">
                      <span
                        className={cn(
                          "truncate text-[12.5px] font-semibold leading-tight",
                          isFailed
                            ? "text-wicket"
                            : isSelf
                              ? "text-lime"
                              : "text-foreground"
                        )}
                      >
                        {msg.displayName}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-foreground-subtle tabular-nums">
                        {isSending ? "sending…" : formatClockTime(msg.createdAt)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={cn(
                        "min-w-0 flex-1 break-words text-[13.5px] leading-[1.45]",
                        grouped ? "" : "mt-0.5",
                        isFailed
                          ? "text-wicket"
                          : isSending
                            ? "text-foreground-subtle"
                            : "text-foreground/90"
                      )}
                    >
                      {msg.text}
                      {grouped && isSending && (
                        <span className="ml-2 font-mono text-[10px] text-foreground-subtle">
                          sending…
                        </span>
                      )}
                    </p>

                    {isFailed && msg.tempId && (
                      <button
                        type="button"
                        onClick={() => dismissPending(msg.tempId!)}
                        aria-label="Dismiss failed message"
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-wicket hover:bg-wicket/15"
                      >
                        <IconX size={12} />
                      </button>
                    )}
                  </div>

                  {isFailed && msg.pendingError && (
                    <p role="alert" className="mt-0.5 text-[11px] font-medium text-wicket">
                      Not sent · {msg.pendingError}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={scrollEndRef} />
        </div>
      )}

      {/* Local validation / mock fallback error toast */}
      {viewState === "ready" && feedback?.message && (
        <p
          role="alert"
          className="mx-3.5 mb-2 rounded-lg bg-wicket-soft px-3 py-1.5 text-[11px] font-medium text-wicket"
        >
          {feedback.message}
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
              <div className="flex items-center gap-1.5 rounded-full border border-foreground/[0.12] bg-surface-sunken py-1 pl-3.5 pr-1 focus-within:border-lime">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder={
                    matchLabel ? `Message ${matchLabel}…` : "Message chat…"
                  }
                  maxLength={MAX_LENGTH}
                  aria-label="Fan chat message"
                  className="h-8 min-w-0 flex-1 bg-transparent text-[13.5px] text-foreground placeholder:text-foreground-subtle outline-none"
                />
                {draft.length > 200 && (
                  <span className="shrink-0 font-mono text-[10px] text-foreground-subtle tabular-nums">
                    {draft.length}/{MAX_LENGTH}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={!draft.trim()}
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
