"use client";

import type { AgentUIMessage } from "@linza/ai";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { AlertCircle, Loader2, Send, Sparkles, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3011";

export default function Playground({
  agentId,
  agentName,
}: {
  agentId: string;
  agentName: string;
}) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, stop, error } = useChat<AgentUIMessage>({
    transport: new DefaultChatTransport({
      api: `${API_URL}/chat`,
      credentials: "include", // send better-auth session cookie to :3011
      body: { agentId },
    }),
  });

  const busy = status === "submitted" || status === "streaming";

  // biome-ignore lint/correctness/useExhaustiveDependencies: scrollRef is a stable ref, not a dependency
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, status]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    sendMessage({ text });
    setInput("");
  }

  return (
    <div className="flex flex-col h-[600px] card-pro rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-4 border-b border-[var(--color-line)]">
        <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[var(--color-lapis)] to-[var(--color-lapis-deep)] grid place-items-center">
          <Sparkles className="h-4 w-4 text-[var(--color-gold)]" />
        </div>
        <div>
          <div className="text-sm font-medium text-[var(--color-silk)]">{agentName}</div>
          <div className="text-[11px] text-[var(--color-muted)]">Playground · test rejimi</div>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-5 space-y-3">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center text-[var(--color-muted)]">
            <Sparkles className="h-8 w-8 mb-3 opacity-50" />
            <p className="text-sm">Agent bilan suhbatni boshlang — xabar yozing.</p>
          </div>
        )}
        {messages.map((m) => {
          const text = m.parts
            .filter((p) => p.type === "text")
            .map((p) => (p.type === "text" ? p.text : ""))
            .join("");
          return (
            <div
              key={m.id}
              className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}
            >
              <div
                className={cn(
                  "max-w-[80%] px-4 py-2.5 text-sm leading-relaxed rounded-2xl whitespace-pre-wrap",
                  m.role === "user"
                    ? "bg-[var(--color-lapis-deep)] text-white rounded-tr-md"
                    : "bg-white/[0.04] text-[var(--color-silk)] rounded-tl-md border border-[var(--color-line)]",
                )}
              >
                {text}
              </div>
            </div>
          );
        })}
        {status === "submitted" && (
          <div className="flex justify-start">
            <div className="bg-white/[0.04] border border-[var(--color-line)] rounded-2xl rounded-tl-md px-4 py-3">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--color-gold)]" />
            </div>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-1.5 text-[11px] text-red-400/80">
            <AlertCircle className="h-3.5 w-3.5" /> Xatolik yuz berdi. Qayta urinib ko'ring.
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 px-5 py-4 border-t border-[var(--color-line)]"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Xabar yozing…"
          className="flex-1 rounded-full bg-white/5 border border-[var(--color-line)] px-4 py-2.5 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 focus:outline-none focus:border-[var(--color-gold)]/60"
        />
        {busy ? (
          <button
            type="button"
            onClick={() => stop()}
            className="h-9 w-9 rounded-full bg-white/10 grid place-items-center text-[var(--color-silk)] hover:bg-white/20 transition-colors"
            aria-label="To'xtatish"
          >
            <Square className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            className="h-9 w-9 rounded-full bg-[var(--color-gold)] grid place-items-center text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] disabled:opacity-40 transition-colors"
            aria-label="Yuborish"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </form>
    </div>
  );
}
