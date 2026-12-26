"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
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
import { SPRING_POP } from "@/lib/motion";
import { playSound } from "@/lib/sound";
import { cn, formatClockTime } from "@/lib/utils";

const MAX_LENGTH = 240;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10_000;
const FLAGGED_TERMS = ["abuse", "idiot", "hate", "spam"];
const GROUP_WINDOW_MS = 2 * 60 * 1000;

const RING_SIZE = 38;
const RING_RADIUS = 16.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const SLOT_SPAN = RING_CIRCUMFERENCE / RATE_LIMIT_MAX;
const SLOT_GAP = 3.6;
const SLOT_ARC_LEN = SLOT_SPAN - SLOT_GAP;
const SLOT_DRAW_IN_MS = 260;

type SlotEntry = { id: number; sentAt: number };

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

const CHAT_SCROLL_MEMORY = new Map<
  string,
  { scrollTop: number; pinnedToBottom: boolean }
>();
const BOTTOM_THRESHOLD_PX = 48;

export type ChatMatchOption = {
  id: string;
  label: string;
};

export type SendChatResult =
  | void
  | boolean
  | { ok: true; message?: ChatMessage }
  | { ok: false; error: string; status?: number; retryAfterSeconds?: number };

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

type QuotaSlotState = {
  /** 0..1 visual arc length (smoothly draws in over 260ms, then drains smoothly over 10s). */
  fill: number;
  /** 0..1 opacity so rounded stroke caps fade out gracefully instead of popping off. */
  opacity: number;
};

type QuotaSnapshot = {
  /** Fixed 5-slot array so expiring messages never cause remaining arcs to jump. */
  slots: Array<QuotaSlotState | null>;
  usedCount: number;
  isRateLimited: boolean;
  secondsLeft: number;
  /** Non-null when synced directly to an HTTP 429 Retry-After header from the server. */
  serverProgress: number | null;
};

const EMPTY_QUOTA: QuotaSnapshot = {
  slots: [null, null, null, null, null],
  usedCount: 0,
  isRateLimited: false,
  secondsLeft: 0,
  serverProgress: null,
};

/**
 * Smooth 5-slot sliding-window quota ring around Live Chat's Send button.
 * Matches the backend rule (5 messages / 10s per user) in real time:
 * - Each message claims a fixed arc slot, smoothly draws in (260ms cubic-out),
 *   and smoothly drains & fades out over its exact 10s lifetime with zero jumping.
 * - 1-3 used: accent blue. 4/5 used: amber warning. 5/5 used: red lock + countdown.
 * - On an HTTP 429 from the server, syncs a solid red ring to `Retry-After`.
 */
function SendButtonWithRing({
  quota,
  disabled,
  canSend,
}: {
  quota: QuotaSnapshot;
  disabled: boolean;
  canSend: boolean;
}) {
  const { slots, usedCount, isRateLimited, secondsLeft, serverProgress } = quota;
  const isWarning = !isRateLimited && usedCount === RATE_LIMIT_MAX - 1;
  const showSegments = usedCount > 0 && serverProgress === null;
  const showServerRing = serverProgress !== null && serverProgress > 0.005;

  const strokeTone = isRateLimited
    ? "stroke-wicket"
    : isWarning
      ? "stroke-stale"
      : "stroke-lime";

  const remainingSlots = Math.max(0, RATE_LIMIT_MAX - usedCount);

  return (
    <div
      className="relative flex h-[38px] w-[38px] shrink-0 items-center justify-center"
      title={
        isRateLimited
          ? `Rate limit reached. Ready in ${secondsLeft}s`
          : usedCount > 0
            ? `${remainingSlots} of ${RATE_LIMIT_MAX} messages left in 10s window`
            : undefined
      }
    >
      <motion.svg
        viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
        aria-hidden="true"
        animate={{
          scale: isRateLimited ? [1, 1.07, 1] : 1,
          opacity: showSegments || showServerRing ? 1 : 0,
        }}
        transition={{
          scale: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
          opacity: { duration: 0.24, ease: "easeOut" },
        }}
        className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
      >
        {showServerRing && (
          <>
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              strokeWidth={2.25}
              className="stroke-wicket/20"
            />
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={
                RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, serverProgress)))
              }
              style={{ opacity: Math.min(1, serverProgress / 0.08) }}
              className="stroke-wicket"
            />
          </>
        )}

        {!showServerRing &&
          Array.from({ length: RATE_LIMIT_MAX }).map((_, idx) => {
            const offset = -(idx * SLOT_SPAN + SLOT_GAP / 2);
            const slot = slots[idx];
            const fill = slot?.fill ?? 0;
            const arcOpacity = slot?.opacity ?? 0;
            return (
              <g key={idx}>
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeDasharray={`${SLOT_ARC_LEN} ${RING_CIRCUMFERENCE}`}
                  strokeDashoffset={offset}
                  className="stroke-foreground/10"
                />
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeDasharray={`${SLOT_ARC_LEN * Math.max(0, Math.min(1, fill))} ${RING_CIRCUMFERENCE}`}
                  strokeDashoffset={offset}
                  style={{ opacity: arcOpacity }}
                  className={cn(
                    "transition-[stroke] duration-300 ease-out",
                    strokeTone
                  )}
                />
              </g>
            );
          })}
      </motion.svg>

      <motion.button
        type="submit"
        disabled={disabled}
        onPointerDown={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
        whileTap={!disabled ? { scale: 0.88 } : undefined}
        transition={SPRING_POP}
        aria-label={
          isRateLimited
            ? `Wait ${secondsLeft} seconds before sending`
            : usedCount > 0
              ? `Send message (${remainingSlots} of ${RATE_LIMIT_MAX} left)`
              : "Send message"
        }
        className={cn(
          "relative z-10 flex h-7 w-7 items-center justify-center rounded-full transition-colors duration-300 ease-out",
          isRateLimited
            ? "bg-wicket-soft text-wicket font-mono text-[10.5px] font-bold"
            : canSend
              ? isWarning
                ? "bg-stale text-white hover:opacity-90"
                : "bg-lime text-lime-foreground hover:bg-lime-hover"
              : "bg-surface-elevated text-foreground-subtle"
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          {isRateLimited ? (
            <motion.span
              key="cooldown"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="tabular-nums"
            >
              {secondsLeft}
            </motion.span>
          ) : (
            <motion.span
              key="icon"
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="flex items-center justify-center"
            >
              <IconSend size={12} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </div>
  );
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
  onComposerFocusChange,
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
  onComposerFocusChange?: (focused: boolean) => void;
}) {
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<PendingChatMessage[]>([]);
  const [feedback, setFeedback] = useState<{
    kind: "moderation" | "rate_limit" | "validation";
    message: string;
  } | null>(null);
  const [quota, setQuota] = useState<QuotaSnapshot>(EMPTY_QUOTA);

  const ringSlotsRef = useRef<Array<SlotEntry | null>>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const slotCounterRef = useRef(0);
  const serverCooldownRef = useRef<{ startMs: number; endMs: number } | null>(null);
  const rafRef = useRef<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const didInitScrollRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef(0);
  const tempCounterRef = useRef(0);
  const isOffline = connectionState === "offline";
  const showMatchPicker = liveMatches.length > 1 && Boolean(onSelectMatch);

  // Stop rAF cleanly on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  function pruneExpiredSlots(now: number): SlotEntry[] {
    const active: SlotEntry[] = [];
    for (let i = 0; i < RATE_LIMIT_MAX; i += 1) {
      const entry = ringSlotsRef.current[i];
      if (!entry) continue;
      if (now - entry.sentAt >= RATE_LIMIT_WINDOW_MS) {
        ringSlotsRef.current[i] = null;
      } else {
        active.push(entry);
      }
    }
    return active;
  }

  function recordSentSlot(now: number) {
    pruneExpiredSlots(now);
    slotCounterRef.current += 1;
    const entry: SlotEntry = { id: slotCounterRef.current, sentAt: now };
    const freeIdx = ringSlotsRef.current.findIndex((s) => s === null);
    if (freeIdx !== -1) {
      ringSlotsRef.current[freeIdx] = entry;
    } else {
      // Defensive fallback: replace oldest slot if ever called past cap
      let oldestIdx = 0;
      for (let i = 1; i < RATE_LIMIT_MAX; i += 1) {
        const curr = ringSlotsRef.current[i];
        const oldest = ringSlotsRef.current[oldestIdx];
        if (curr && oldest && curr.sentAt < oldest.sentAt) {
          oldestIdx = i;
        }
      }
      ringSlotsRef.current[oldestIdx] = entry;
    }
    ensureQuotaLoop();
  }

  function ensureQuotaLoop() {
    if (rafRef.current !== null) return;

    const tick = () => {
      const now = Date.now();
      const active = pruneExpiredSlots(now);

      const serverCooldown = serverCooldownRef.current;
      let serverProgress: number | null = null;
      let serverSecondsLeft = 0;

      if (serverCooldown) {
        const remaining = serverCooldown.endMs - now;
        if (remaining <= 0) {
          serverCooldownRef.current = null;
        } else {
          const total = Math.max(1, serverCooldown.endMs - serverCooldown.startMs);
          serverProgress = remaining / total;
          serverSecondsLeft = Math.ceil(remaining / 1000);
        }
      }

      if (active.length === 0 && serverProgress === null) {
        setQuota(EMPTY_QUOTA);
        rafRef.current = null;
        return;
      }

      const slots: Array<QuotaSlotState | null> = ringSlotsRef.current.map(
        (entry) => {
          if (!entry) return null;
          const ageMs = Math.max(0, now - entry.sentAt);
          const drain = Math.max(0, Math.min(1, 1 - ageMs / RATE_LIMIT_WINDOW_MS));
          const drawIn =
            ageMs < SLOT_DRAW_IN_MS
              ? easeOutCubic(ageMs / SLOT_DRAW_IN_MS)
              : 1;
          const fill = drain * drawIn;
          const fadeIn = Math.min(1, ageMs / 100);
          const fadeOut = Math.min(1, drain / 0.08);
          return { fill, opacity: fadeIn * fadeOut };
        }
      );

      const oldestSentAt = active.reduce(
        (min, entry) => Math.min(min, entry.sentAt),
        Infinity
      );
      const localLimited = active.length >= RATE_LIMIT_MAX;
      const localSecondsLeft = localLimited
        ? Math.ceil(Math.max(0, RATE_LIMIT_WINDOW_MS - (now - oldestSentAt)) / 1000)
        : 0;

      setQuota({
        slots,
        usedCount: active.length,
        isRateLimited: localLimited || serverProgress !== null,
        secondsLeft: Math.max(localSecondsLeft, serverSecondsLeft),
        serverProgress,
      });

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }

  function applyServerCooldown(retryAfterSeconds: number) {
    const now = Date.now();
    const durationMs = Math.max(1_000, retryAfterSeconds * 1000);
    serverCooldownRef.current = { startMs: now, endMs: now + durationMs };
    ensureQuotaLoop();
  }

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

  // Restore saved scroll position (or snap straight to latest) without moving the page window.
  // Only smooth-scroll on genuinely new messages when the user is pinned near the bottom or sent one.
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || viewState !== "ready" || displayMessages.length === 0) return;

    const scopeKey = activeMatchId ?? "__default__";
    const isInitialForScope = didInitScrollRef.current !== scopeKey;

    if (isInitialForScope) {
      const saved = CHAT_SCROLL_MEMORY.get(scopeKey);
      if (saved && !saved.pinnedToBottom) {
        el.scrollTop = saved.scrollTop;
      } else {
        el.scrollTop = el.scrollHeight;
      }
      didInitScrollRef.current = scopeKey;
      prevMsgCountRef.current = displayMessages.length;
      return;
    }

    const grew = displayMessages.length > prevMsgCountRef.current;
    prevMsgCountRef.current = displayMessages.length;
    if (!grew) return;

    const latest = displayMessages[displayMessages.length - 1];
    const sentBySelf =
      Boolean(latest?.pendingStatus === "sending") ||
      Boolean(currentUser && latest?.userId === currentUser.id);
    const saved = CHAT_SCROLL_MEMORY.get(scopeKey);
    const pinned =
      saved?.pinnedToBottom ??
      el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_THRESHOLD_PX;

    if (pinned || sentBySelf) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      CHAT_SCROLL_MEMORY.set(scopeKey, {
        scrollTop: el.scrollHeight,
        pinnedToBottom: true,
      });
    }
  }, [displayMessages, activeMatchId, viewState, currentUser]);

  function handleChatScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const scopeKey = activeMatchId ?? "__default__";
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    CHAT_SCROLL_MEMORY.set(scopeKey, {
      scrollTop: el.scrollTop,
      pinnedToBottom: distanceFromBottom <= BOTTOM_THRESHOLD_PX,
    });
  }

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

    const now = Date.now();
    const activeSlots = pruneExpiredSlots(now);

    if (
      activeSlots.length >= RATE_LIMIT_MAX ||
      (serverCooldownRef.current && serverCooldownRef.current.endMs > now)
    ) {
      ensureQuotaLoop();
      playSound("chat_rate_limit");
      const oldestSentAt = activeSlots.reduce(
        (min, entry) => Math.min(min, entry.sentAt),
        Infinity
      );
      const waitMs =
        serverCooldownRef.current && serverCooldownRef.current.endMs > now
          ? serverCooldownRef.current.endMs - now
          : Math.max(500, RATE_LIMIT_WINDOW_MS - (now - oldestSentAt));
      setFeedback({
        kind: "rate_limit",
        message: `Cooling down (${Math.ceil(waitMs / 1000)}s). Max 5 messages per 10s.`,
      });
      return;
    }

    if (!isApiLive) {
      const lower = text.toLowerCase();
      if (FLAGGED_TERMS.some((term) => lower.includes(term))) {
        setFeedback({
          kind: "moderation",
          message: "Message blocked by moderation.",
        });
        return;
      }

      recordSentSlot(now);
      playSound("chat_send");
      await onSendMessage(text);
      setDraft("");
      inputRef.current?.focus({ preventScroll: true });
      return;
    }

    // Track real sliding-window slot (1..5 within 10s) and smoothly animate arc segment
    recordSentSlot(now);
    playSound("chat_send");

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
    inputRef.current?.focus({ preventScroll: true });

    const result = await onSendMessage(text);
    const failed =
      result === false ||
      (typeof result === "object" && result !== null && result.ok === false);

    if (failed) {
      // Sync red countdown ring directly to server Retry-After if a real 429 occurs
      if (
        typeof result === "object" &&
        result !== null &&
        result.status === 429
      ) {
        applyServerCooldown(result.retryAfterSeconds ?? 10);
        playSound("chat_rate_limit");
      }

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

  const canSend = Boolean(draft.trim()) && !quota.isRateLimited;

  const innerBody = (
    <div className={cn("flex flex-col", !embedded && "min-h-0 flex-1")}>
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
        <div className={cn("p-4", !embedded && "flex-1")}>
          <SectionEmpty
            title="Quiet in here"
            description="Say hello to get the chat going."
            className="border-0 bg-transparent py-8"
          />
        </div>
      )}

      {/* Discord-style grouped chat feed with spring entrance + optimistic sending state */}
      {viewState === "ready" && displayMessages.length > 0 && (
        <div
          ref={scrollContainerRef}
          onScroll={handleChatScroll}
          role="log"
          aria-label="Fan chat messages"
          aria-live="polite"
          className={cn(
            "kb-scroll overflow-y-auto overscroll-contain px-3 py-2.5",
            embedded ? "h-[320px]" : "min-h-0 flex-1"
          )}
        >
          <AnimatePresence initial={false}>
            {displayMessages.map((msg, idx) => {
              const isSelf = currentUser?.id === msg.userId;
              const grouped = isSameAuthorGroup(displayMessages[idx - 1], msg);
              const isSending = msg.pendingStatus === "sending";
              const isFailed = msg.pendingStatus === "failed";

              return (
                <motion.div
                  key={msg.id}
                  layout="position"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: isSending ? 0.5 : 1, y: 0 }}
                  exit={{ opacity: 0, height: 0, marginTop: 0 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className={cn(
                    "group flex items-start gap-2.5 rounded-lg px-2 transition-colors",
                    grouped ? "mt-0.5 py-0.5" : "mt-2.5 first:mt-0 py-1",
                    isFailed ? "bg-wicket-soft/75" : "hover:bg-surface-sunken"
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
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Local validation / rate-limit toast */}
      <AnimatePresence>
        {viewState === "ready" && feedback?.message && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.16 }}
            className="mx-3.5 mb-2 rounded-lg bg-wicket-soft px-3 py-1.5 text-[11px] font-medium text-wicket"
          >
            {feedback.message}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Sleek bottom composer bar with circular countdown ring around Send */}
      {viewState === "ready" && (
        <div className="shrink-0 border-t border-hairline p-2.5">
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
              <div className="flex items-center gap-1.5 rounded-full border border-foreground/[0.12] bg-surface-sunken py-0.5 pl-3.5 pr-1 focus-within:border-lime">
                <input
                  ref={inputRef}
                  type="text"
                  value={draft}
                  onFocus={(e) => {
                    onComposerFocusChange?.(true);
                    const el = e.currentTarget;
                    window.setTimeout(() => {
                      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
                    }, 120);
                  }}
                  onBlur={() => onComposerFocusChange?.(false)}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder={
                    quota.isRateLimited
                      ? `Ready in ${quota.secondsLeft}s…`
                      : matchLabel
                        ? `Message ${matchLabel}…`
                        : "Message chat…"
                  }
                  maxLength={MAX_LENGTH}
                  aria-label="Fan chat message"
                  className="h-9 min-w-0 flex-1 bg-transparent text-[13.5px] text-foreground placeholder:text-foreground-subtle outline-none"
                />
                {draft.length > 200 && (
                  <span className="shrink-0 font-mono text-[10px] text-foreground-subtle tabular-nums">
                    {draft.length}/{MAX_LENGTH}
                  </span>
                )}
                <SendButtonWithRing
                  quota={quota}
                  disabled={!draft.trim() || quota.isRateLimited}
                  canSend={canSend}
                />
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );

  if (embedded) return innerBody;

  return (
    <Card tone="mint" className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0">{headerStrip}</div>
      {innerBody}
    </Card>
  );
}
