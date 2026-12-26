"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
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
import { EASE_OUT_EXPO, SPRING_POP } from "@/lib/motion";
import type {
  ConnectionState,
  MockAskItem,
  ViewState,
} from "@/components/match-centre/types";
import { cn } from "@/lib/utils";

const THINKING_PHRASES = [
  "Reading live scorecard…",
  "Checking recent overs…",
  "Verifying match stats…",
  "Drafting reply…",
];

function AiThinkingBubble() {
  const [phraseIdx, setPhraseIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPhraseIdx((prev) => (prev + 1) % THINKING_PHRASES.length);
    }, 1_600);
    return () => window.clearInterval(id);
  }, []);

  return (
    <motion.div
      key="ai-thinking"
      initial={{ opacity: 0, y: 10, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.97 }}
      transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
      className="flex items-start gap-2.5"
    >
      {/* Breathing rotating 4-point sparkle halo inspired by Claude / Meta AI */}
      <motion.span
        aria-hidden="true"
        animate={{
          rotate: [0, 90, 180, 270, 360],
          scale: [1, 1.12, 0.96, 1.08, 1],
        }}
        transition={{
          duration: 3.4,
          repeat: Number.POSITIVE_INFINITY,
          ease: "easeInOut",
        }}
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-boundary-soft via-lime-soft to-six-soft text-boundary ring-1 ring-boundary/25 shadow-xs"
      >
        <IconSparkles size={13} />
      </motion.span>

      <div className="relative overflow-hidden rounded-2xl rounded-tl-sm border border-boundary/20 bg-surface/90 px-4 py-3 shadow-xs">
        {/* Subtle travelling sheen sweep */}
        <span
          aria-hidden="true"
          className="kb-shimmer-sheen pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-boundary/10 to-transparent"
        />

        <div className="relative flex items-center gap-2.5">
          <AnimatePresence mode="wait">
            <motion.span
              key={phraseIdx}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
              className="kb-shimmer-text text-[12.5px] font-semibold"
            >
              {THINKING_PHRASES[phraseIdx]}
            </motion.span>
          </AnimatePresence>

          {/* Subtle breathing orbital dots */}
          <span aria-hidden="true" className="flex items-center gap-1">
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                animate={{
                  scale: [0.65, 1.2, 0.65],
                  opacity: [0.35, 1, 0.35],
                }}
                transition={{
                  duration: 1.15,
                  repeat: Number.POSITIVE_INFINITY,
                  delay: i * 0.16,
                  ease: "easeInOut",
                }}
                className="h-1.5 w-1.5 rounded-full bg-boundary"
              />
            ))}
          </span>
        </div>
      </div>
    </motion.div>
  );
}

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

export type AskThreadError = { question: string; message: string };

const ASK_SCROLL_MEMORY = new Map<
  string,
  { scrollTop: number; pinnedToBottom: boolean }
>();
const ASK_BOTTOM_THRESHOLD_PX = 48;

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
  history: controlledHistory,
  pendingQuestion: controlledPending,
  askError: controlledError,
  onSubmitQuestion,
  onClearHistory,
  onComposerFocusChange,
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
  history?: MockAskItem[];
  pendingQuestion?: string | null;
  askError?: AskThreadError | null;
  onSubmitQuestion?: (question: string) => void | Promise<void>;
  onClearHistory?: () => void;
  onComposerFocusChange?: (focused: boolean) => void;
}) {
  const [question, setQuestion] = useState("");
  const [localPendingByMatch, setLocalPendingByMatch] = useState<
    Record<string, string | null>
  >({});
  const [localErrorByMatch, setLocalErrorByMatch] = useState<
    Record<string, AskThreadError | null>
  >({});
  const [localHistoryByMatch, setLocalHistoryByMatch] = useState<
    Record<string, MockAskItem[]>
  >({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const didInitScrollRef = useRef<string | null>(null);
  const prevTurnCountRef = useRef(0);

  const threadKey = matchId ?? "default";
  const isControlled = controlledHistory !== undefined && Boolean(onSubmitQuestion);
  const history = isControlled
    ? controlledHistory
    : (localHistoryByMatch[threadKey] ?? []);
  const pendingQuestion = isControlled
    ? (controlledPending ?? null)
    : (localPendingByMatch[threadKey] ?? null);
  const isLoading = Boolean(pendingQuestion);
  const askError = isControlled
    ? (controlledError ?? null)
    : (localErrorByMatch[threadKey] ?? null);
  const isOffline = connectionState === "offline";
  const showMatchPicker = liveMatches.length > 1 && Boolean(onSelectMatch);

  // Scroll ONLY the inner Ask AI container; restore saved position instantaneously on tab switch.
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || viewState !== "ready") return;

    const turnCount =
      history.length + (pendingQuestion ? 1 : 0) + (askError ? 1 : 0);

    if (didInitScrollRef.current !== threadKey) {
      const saved = ASK_SCROLL_MEMORY.get(threadKey);
      if (saved && !saved.pinnedToBottom) {
        el.scrollTop = saved.scrollTop;
      } else if (turnCount > 0) {
        el.scrollTop = el.scrollHeight;
      }
      didInitScrollRef.current = threadKey;
      prevTurnCountRef.current = turnCount;
      return;
    }

    if (turnCount > prevTurnCountRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      ASK_SCROLL_MEMORY.set(threadKey, {
        scrollTop: el.scrollHeight,
        pinnedToBottom: true,
      });
    }
    prevTurnCountRef.current = turnCount;
  }, [history.length, pendingQuestion, askError, threadKey, viewState]);

  function handleAskScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    ASK_SCROLL_MEMORY.set(threadKey, {
      scrollTop: el.scrollTop,
      pinnedToBottom: distanceFromBottom <= ASK_BOTTOM_THRESHOLD_PX,
    });
  }

  async function submitQuestion(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed || isOffline || !currentUser || isLoading) return;

    setQuestion("");
    inputRef.current?.focus({ preventScroll: true });
    if (isControlled && onSubmitQuestion) {
      await onSubmitQuestion(trimmed);
      return;
    }

    // Fallback local state if used standalone
    setLocalErrorByMatch((prev) => ({ ...prev, [threadKey]: null }));
    setLocalPendingByMatch((prev) => ({ ...prev, [threadKey]: trimmed }));

    if (!isApiLive || !matchId || !authToken) {
      setLocalPendingByMatch((prev) => ({ ...prev, [threadKey]: null }));
      setLocalErrorByMatch((prev) => ({
        ...prev,
        [threadKey]: {
          question: trimmed,
          message: !isApiLive
            ? "Live server unreachable."
            : "Sign in to ask questions.",
        },
      }));
      return;
    }

    const result = await requestLiveAnswer(matchId, authToken, trimmed);

    if (!result.ok) {
      setLocalPendingByMatch((prev) => ({ ...prev, [threadKey]: null }));
      setLocalErrorByMatch((prev) => ({
        ...prev,
        [threadKey]: { question: trimmed, message: result.message },
      }));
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
    setLocalHistoryByMatch((prev) => ({
      ...prev,
      [threadKey]: [...(prev[threadKey] ?? []), item].slice(-20),
    }));
    setLocalPendingByMatch((prev) => ({ ...prev, [threadKey]: null }));
  }

  function handleClear() {
    if (onClearHistory) {
      onClearHistory();
      return;
    }
    setLocalHistoryByMatch((prev) => ({ ...prev, [threadKey]: [] }));
    setLocalErrorByMatch((prev) => ({ ...prev, [threadKey]: null }));
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  const headerStrip = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3">
      <div>
        <h2 className="text-[15px] font-bold leading-tight tracking-[-0.015em] text-foreground">
          Ask AI
        </h2>
        <p className="text-[11px] text-foreground-muted">
          Live facts for {matchLabel ?? "this match"}
        </p>
      </div>

      <div className="flex items-center gap-2">
        {history.length > 0 && !isLoading && (
          <button
            type="button"
            onClick={handleClear}
            className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-[10.5px] font-semibold text-foreground-muted transition-colors hover:bg-foreground/[0.1] hover:text-foreground"
          >
            Clear
          </button>
        )}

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
    </div>
  );

  const innerBody = (
    <div className={cn("flex flex-col", !embedded && "min-h-0 flex-1")}>
      {embedded && showMatchPicker && headerStrip}
      {embedded && !showMatchPicker && history.length > 0 && !isLoading && (
        <div className="flex items-center justify-between border-b border-hairline px-3.5 py-1.5">
          <span className="text-[10.5px] font-medium text-foreground-subtle">
            {history.length} {history.length === 1 ? "turn" : "turns"} saved for this session
          </span>
          <button
            type="button"
            onClick={handleClear}
            className="text-[10.5px] font-semibold text-foreground-muted transition-colors hover:text-foreground"
          >
            Clear
          </button>
        </div>
      )}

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
            ref={scrollContainerRef}
            onScroll={handleAskScroll}
            aria-live="polite"
            className={cn(
              "kb-scroll flex flex-col gap-3 overflow-y-auto overscroll-contain px-3.5 py-3",
              embedded ? "h-[320px]" : "min-h-0 flex-1"
            )}
          >
            {/* Empty state: crisp 2-column tappable prompt cards */}
            {!isLoading && history.length === 0 && !askError && (
              <div className="space-y-2.5 py-1">
                <p className="text-[11.5px] font-medium text-foreground-muted">
                  Try asking:
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {quickPrompts.map((prompt) => (
                    <motion.button
                      key={prompt}
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      transition={SPRING_POP}
                      disabled={isOffline || isLoading}
                      onClick={() => {
                        if (!currentUser) {
                          onRequestSignIn();
                          return;
                        }
                        void submitQuestion(prompt);
                      }}
                      className="group flex items-center justify-between gap-2 rounded-xl border border-border bg-surface/80 px-3 py-2.5 text-left text-[12px] font-medium text-foreground transition-colors hover:border-border-strong hover:bg-surface disabled:opacity-45"
                    >
                      <span className="line-clamp-2">{prompt}</span>
                      <span
                        aria-hidden="true"
                        className="shrink-0 text-xs text-foreground-subtle transition-transform duration-150 group-hover:translate-x-0.5"
                      >
                        →
                      </span>
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            {/* Completed Q&A turns */}
            <AnimatePresence initial={false}>
              {history.map((item) => (
                <div key={item.id} className="space-y-2.5">
                  <div className="flex justify-end">
                    <p className="max-w-[82%] rounded-2xl rounded-br-sm bg-lime px-3.5 py-2 text-[13px] font-medium leading-snug text-lime-foreground">
                      {item.question}
                    </p>
                  </div>

                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                    className="flex items-start gap-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                        item.refused
                          ? "bg-six-soft text-stale"
                          : "bg-boundary-soft text-boundary"
                      )}
                    >
                      {item.refused ? (
                        <IconShieldAlert size={13} />
                      ) : (
                        <IconSparkles size={13} />
                      )}
                    </span>
                    <p
                      className={cn(
                        "max-w-[88%] rounded-2xl rounded-tl-sm border px-3.5 py-2.5 text-[13px] leading-relaxed",
                        item.refused
                          ? "border-six-border bg-six-soft text-foreground"
                          : "border-border bg-surface text-foreground shadow-xs"
                      )}
                    >
                      {item.answer}
                    </p>
                  </motion.div>
                </div>
              ))}
            </AnimatePresence>

            {/* Immediate optimistic question + Claude/Meta-inspired thinking animation */}
            <AnimatePresence>
              {pendingQuestion && (
                <motion.div
                  key="pending-turn"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                  className="space-y-2.5"
                >
                  <div className="flex justify-end">
                    <motion.p
                      initial={{ scale: 0.94, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={SPRING_POP}
                      className="max-w-[82%] rounded-2xl rounded-br-sm bg-lime px-3.5 py-2 text-[13px] font-medium leading-snug text-lime-foreground"
                    >
                      {pendingQuestion}
                    </motion.p>
                  </div>

                  <AiThinkingBubble />
                </motion.div>
              )}
            </AnimatePresence>

            {askError && (
              <motion.div
                role="alert"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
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
              </motion.div>
            )}
          </div>

          {/* Sleek bottom composer bar */}
          <div className="shrink-0 border-t border-hairline p-2.5">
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
                <div className="flex items-center gap-1.5 rounded-full border border-foreground/[0.12] bg-surface/80 py-1 pl-3.5 pr-1 focus-within:border-lime">
                  <input
                    ref={inputRef}
                    type="text"
                    value={question}
                    onFocus={(e) => {
                      onComposerFocusChange?.(true);
                      const el = e.currentTarget;
                      window.setTimeout(() => {
                        el.scrollIntoView({ block: "nearest", behavior: "smooth" });
                      }, 120);
                    }}
                    onBlur={() => onComposerFocusChange?.(false)}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder={isLoading ? "Thinking…" : "Ask about the match…"}
                    aria-label="Ask a question about the match"
                    className="h-8 min-w-0 flex-1 bg-transparent text-[13px] text-foreground placeholder:text-foreground-subtle outline-none"
                  />
                  <motion.button
                    type="submit"
                    onPointerDown={(e) => e.preventDefault()}
                    onMouseDown={(e) => e.preventDefault()}
                    whileTap={!isLoading && question.trim() ? { scale: 0.9 } : undefined}
                    transition={SPRING_POP}
                    disabled={isLoading || !question.trim()}
                    aria-label="Submit question"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lime text-lime-foreground transition-opacity hover:bg-lime-hover disabled:opacity-35"
                  >
                    <IconSend size={13} />
                  </motion.button>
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
    <Card tone="periwinkle" className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0">{headerStrip}</div>
      {innerBody}
    </Card>
  );
}
