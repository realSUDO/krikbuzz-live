"use client";

import { useRef, useState } from "react";
import type { ChatMessage, PublicUser } from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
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
  isApiLive = false,
  viewState = "ready",
  onRetry,
  embedded = false,
  externalError = null,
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
}) {
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "moderation" | "rate_limit" | "validation";
    message: string;
  } | null>(null);
  const sentTimestampsRef = useRef<number[]>([]);
  const isOffline = connectionState === "offline";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSending) return;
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

    if (!isApiLive) {
      const now = Date.now();
      sentTimestampsRef.current = sentTimestampsRef.current.filter(
        (ts) => now - ts < RATE_LIMIT_WINDOW_MS
      );
      if (sentTimestampsRef.current.length >= RATE_LIMIT_MAX) {
        setFeedback({
          kind: "rate_limit",
          message: "Rate limit preview (HTTP 429): max 5 messages per 10 seconds.",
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

  const innerBody = (
    <div className={cn("flex flex-col gap-3", embedded ? "p-3" : "px-4 pb-4")}>
      {viewState === "loading" && (
        <div className="rounded-xl bg-surface p-3 shadow-xs">
          <ListSkeleton rows={4} />
        </div>
      )}
      {viewState === "error" && (
        <SectionError title="Fan chat unavailable" onRetry={onRetry} />
      )}
      {viewState === "empty" && (
        <SectionEmpty
          title="No messages yet"
          description="Start the conversation. All messages pass AI moderation before broadcast."
        />
      )}

      {viewState === "ready" && (
        <>
          {/* Pure white chat stream box */}
          <div
            role="log"
            aria-label="Fan chat messages"
            aria-live="polite"
            className={cn(
              "kb-scroll space-y-2.5 overflow-y-auto rounded-xl bg-surface p-3 shadow-xs",
              embedded ? "max-h-[300px]" : "max-h-[380px]"
            )}
          >
            {messages.map((msg) => {
              const isSelf = currentUser?.id === msg.userId;
              return (
                <div
                  key={msg.id}
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl p-2.5",
                    isSelf ? "bg-pastel-sky/75" : "bg-surface-sunken"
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
                          "truncate text-xs font-bold",
                          isSelf ? "text-lime" : "text-foreground"
                        )}
                      >
                        {msg.displayName}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-foreground-subtle tabular-nums">
                        {formatClockTime(msg.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-[13px] leading-snug text-foreground">
                      {msg.text}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {(feedback || externalError) && (
            <div
              role="alert"
              className={cn(
                "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs shadow-xs",
                feedback?.kind === "moderation" || externalError
                  ? "border-wicket-border bg-pastel-rose text-foreground"
                  : "border-six-border bg-pastel-butter text-foreground"
              )}
            >
              <IconShieldAlert
                size={14}
                className={cn(
                  "mt-0.5 shrink-0",
                  feedback?.kind === "moderation" || externalError
                    ? "text-wicket"
                    : "text-stale"
                )}
              />
              <span>{feedback?.message ?? externalError}</span>
            </div>
          )}

          {/* White pill composer */}
          {isOffline ? (
            <div className="flex items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-xs font-medium text-foreground-muted shadow-xs">
              <IconWifiOff size={14} className="shrink-0 text-offline" />
              <span>Chat composer is paused while offline.</span>
            </div>
          ) : !currentUser ? (
            <div className="flex items-center justify-between gap-3 rounded-full bg-surface py-1.5 pl-4 pr-1.5 shadow-xs">
              <p className="truncate text-xs font-medium text-foreground-muted">
                Sign in to join fan chat
              </p>
              <Button variant="primary" size="sm" onClick={onRequestSignIn}>
                Sign in
              </Button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2">
              <div className="flex items-center gap-2 rounded-full bg-surface p-1.5 pl-3 shadow-xs">
                <Input
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder="Say something about the chase…"
                  maxLength={MAX_LENGTH}
                  aria-label="Fan chat message"
                  disabled={isSending}
                  className="h-9 border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-0"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="icon"
                  disabled={isSending}
                  className="h-9 w-9 shrink-0"
                  aria-label="Send message"
                >
                  <IconSend size={14} />
                </Button>
              </div>

              <div className="flex items-center justify-between px-2 text-[10px] font-medium text-foreground-muted tabular-nums">
                <span>Moderated · 5 msgs / 10s</span>
                <div className="flex items-center gap-2">
                  {!isApiLive && (
                    <button
                      type="button"
                      onClick={() =>
                        setFeedback({
                          kind: "moderation",
                          message:
                            "Blocked by AI moderation preview (HTTP 422). Message was not saved or broadcast.",
                        })
                      }
                      className="rounded-full bg-surface px-2 py-0.5 font-semibold text-foreground-muted shadow-xs hover:text-wicket"
                    >
                      Preview 422
                    </button>
                  )}
                  <span>
                    {draft.length}/{MAX_LENGTH}
                  </span>
                </div>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );

  if (embedded) return innerBody;

  return (
    <Card tone="mint">
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-live shadow-xs">
            <IconMessage size={14} />
          </span>
          <CardTitle>Fan Chat</CardTitle>
        </div>
        <span className="rounded-full bg-surface px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-live shadow-xs">
          Moderated
        </span>
      </CardHeader>
      {innerBody}
    </Card>
  );
}
