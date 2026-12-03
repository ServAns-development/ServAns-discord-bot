"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, Send } from "lucide-react";
import type { TicketMessage } from "@shared/types";

function avatarFor(message: TicketMessage): string {
  if (message.authorAvatar) {
    return `https://cdn.discordapp.com/avatars/${message.authorId}/${message.authorAvatar}.png?size=64`;
  }
  let index = 0;
  try {
    index = Number((BigInt(message.authorId) >> 22n) % 6n);
  } catch {
    index = 0;
  }
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function TicketChat({
  ticketId,
  messages,
  canPost,
  closed,
  lockedReason = null,
}: {
  ticketId: string;
  messages: TicketMessage[];
  canPost: boolean;
  closed: boolean;
  lockedReason?: string | null;
}) {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    if (closed) return;
    const timer = window.setInterval(() => router.refresh(), 15_000);
    return () => window.clearInterval(timer);
  }, [closed, router]);

  async function send() {
    if (!content.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const response = await fetch(`/api/tickets/${ticketId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Could not send the message.");
        return;
      }
      setContent("");
      router.refresh();
    } catch {
      setError("Could not reach the dashboard. Try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
        <div>
          <p className="text-xs font-medium text-white">Website conversation</p>
          <p className="mt-0.5 text-[11px] text-ink-500">
            The ticket opener chats in the private Discord thread. Staff replies here are relayed
            to that thread.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setRefreshing(true);
            router.refresh();
            window.setTimeout(() => setRefreshing(false), 600);
          }}
          className="btn-ghost h-8 px-2.5 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div
        ref={listRef}
        className="max-h-[520px] min-h-[240px] space-y-3 overflow-y-auto px-4 py-4"
      >
        {messages.length === 0 ? (
          <p className="py-10 text-center text-xs text-ink-500">
            No messages yet. Write the first message below.
          </p>
        ) : (
          messages.map((message) => (
            <div key={message.id} className="flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={avatarFor(message)}
                alt=""
                className="mt-0.5 h-8 w-8 shrink-0 rounded-full border border-white/10 bg-ink-800"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-white">{message.authorName}</span>
                  {message.staff && (
                    <span className="badge border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
                      Staff
                    </span>
                  )}
                  {message.source === "web" && (
                    <span className="badge border-amber-400/20 bg-amber-400/10 text-amber-300">
                      Website
                    </span>
                  )}
                  <time
                    className="text-[10px] text-ink-600"
                    suppressHydrationWarning
                  >
                    {formatTime(message.createdAt)}
                  </time>
                </div>
                {message.content && (
                  <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-6 text-ink-200">
                    {message.content}
                  </p>
                )}
                {message.attachments.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {message.attachments.map((attachment) => (
                      <a
                        key={attachment.url}
                        href={attachment.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate text-[11px] text-accent hover:underline"
                      >
                        📎 {attachment.name}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {canPost ? (
        <div className="border-t border-white/[0.07] p-3">
          <textarea
            className="textarea min-h-[84px]"
            placeholder="Write a message… (Enter to send, Shift+Enter for a new line)"
            value={content}
            maxLength={2000}
            onChange={(event) => setContent(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-ink-600">{content.length}/2000</span>
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || !content.trim()}
              className="btn-primary h-8 px-3 text-xs"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Send
            </button>
          </div>
          {error && <p className="mt-2 text-[11px] text-red-300">{error}</p>}
        </div>
      ) : (
        <p className="border-t border-white/[0.07] px-4 py-3 text-[11px] text-ink-500">
          {lockedReason ??
            (closed
              ? "This ticket is closed. The conversation is read-only."
              : "You cannot reply to this ticket.")}
        </p>
      )}
    </div>
  );
}
