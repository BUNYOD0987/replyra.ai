"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Loader2, Sparkles, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string; mock?: boolean };

export default function Playground({ agentId, agentName }: { agentId: string; agentName: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    setInput("");
    setMessages((m) => [...m, { role: "user", content: text }]);
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId,
          messages: [...messages, { role: "user", content: text }].map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMessages((m) => [
          ...m,
          { role: "assistant", content: data.content, mock: data.mock },
        ]);
      } else {
        setMessages((m) => [
          ...m,
          { role: "assistant", content: "⚠️ Xatolik: " + (data.error ?? "unknown") },
        ]);
      }
    } catch {
      setMessages((m) => [
        ...m,
        { role: "assistant", content: "⚠️ Tarmoq xatosi" },
      ]);
    }
    setLoading(false);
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
        {messages.map((m, i) => (
          <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[80%] px-4 py-2.5 text-sm leading-relaxed rounded-2xl",
                m.role === "user"
                  ? "bg-[var(--color-lapis-deep)] text-white rounded-tr-md"
                  : "bg-white/[0.04] text-[var(--color-silk)] rounded-tl-md border border-[var(--color-line)]"
              )}
            >
              {m.content}
              {m.mock && (
                <div className="mt-2 flex items-center gap-1 text-[10px] text-[var(--color-gold)]/70 border-t border-[var(--color-line)] pt-1.5">
                  <AlertCircle className="h-3 w-3" /> Demo (AI kaliti ulanmagan)
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-white/[0.04] border border-[var(--color-line)] rounded-2xl rounded-tl-md px-4 py-3">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--color-gold)]" />
            </div>
          </div>
        )}
      </div>

      {/* Composer */}
      <form onSubmit={send} className="flex items-center gap-2 px-5 py-4 border-t border-[var(--color-line)]">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Xabar yozing…"
          className="flex-1 rounded-full bg-white/5 border border-[var(--color-line)] px-4 py-2.5 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 focus:outline-none focus:border-[var(--color-gold)]/60"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="h-9 w-9 rounded-full bg-[var(--color-gold)] grid place-items-center text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] disabled:opacity-40 transition-colors"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
