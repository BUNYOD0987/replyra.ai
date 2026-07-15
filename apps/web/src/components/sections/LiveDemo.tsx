"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useReducedMotion, motion } from "framer-motion";
import { Send, Sparkles, FileText, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

type Turn = { role: "user" | "bot"; text: string };

/**
 * Signature element: a self-playing conversation in a product-grade window
 * chrome, with floating insight cards and an animated voice waveform.
 */
export default function LiveDemo() {
  const t = useTranslations("hero.demo");
  const reduce = useReducedMotion();

  const turns: Turn[] = [
    { role: "user", text: t("user1") },
    { role: "bot", text: t("bot1") },
    { role: "user", text: t("user2") },
    { role: "bot", text: t("bot2") },
  ];

  const [visible, setVisible] = useState<Turn[]>([]);
  const [typing, setTyping] = useState("");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  function clearTimers() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }
  function addTimer(fn: () => void, ms: number) {
    timers.current.push(setTimeout(fn, ms));
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: animation state machine; intentionally only restarts on `reduce` toggle
  useEffect(() => {
    clearTimers();
    setVisible([]);
    setTyping("");
    if (reduce) {
      setVisible(turns);
      return;
    }

    // Start with the first user message already visible so the chat is never empty
    setVisible([turns[0]]);
    let i = 1; // resume from the bot reply
    function playTurn() {
      const turn = turns[i];
      if (!turn) return;
      if (turn.role === "user") {
        addTimer(() => {
          setVisible((v) => [...v, turn]);
          i = (i + 1) % turns.length;
          addTimer(playTurn, 900);
        }, 500);
      } else {
        let c = 0;
        setTyping("");
        const typeChar = () => {
          if (c <= turn.text.length) {
            setTyping(turn.text.slice(0, c));
            c++;
            addTimer(typeChar, 22 + Math.random() * 26);
          } else {
            setTyping("");
            setVisible((v) => [...v, turn]);
            addTimer(() => {
              i = (i + 1) % turns.length;
              if (i === 0) {
                addTimer(() => {
                  setVisible([turns[0]]);
                  i = 1;
                  addTimer(playTurn, 600);
                }, 2200);
              } else {
                addTimer(playTurn, 1000);
              }
            }, 1600);
          }
        };
        addTimer(typeChar, 650);
      }
    }
    addTimer(playTurn, 900);
    return clearTimers;
  }, [reduce]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scrollRef is a stable ref
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [visible, typing]);

  const isBotSpeaking = typing.length > 0 || visible[visible.length - 1]?.role === "bot";

  return (
    <div className="relative w-full max-w-md mx-auto">
      {/* Floating insight cards (decorative, depth) */}
      <FloatCard
        className="-left-12 top-28 hidden md:flex"
        delay={0.6}
        icon={<FileText className="h-3.5 w-3.5 text-[var(--color-lapis)]" />}
        label="Knowledge Base"
        value="12 docs · indexed"
      />
      <FloatCard
        className="-right-8 bottom-24 hidden md:flex"
        delay={0.9}
        icon={<Zap className="h-3.5 w-3.5 text-primary" />}
        label="Avg. response"
        value="0.8s"
      />

      {/* Window chrome */}
      <div className="rounded-[1.75rem] overflow-hidden border border-border bg-card shadow-[var(--shadow-card)]">
        {/* Title bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-secondary/60">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
            <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
            <span className="h-3 w-3 rounded-full bg-[#28c840]" />
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-[var(--font-mono)]">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            app.replyra.ai/chat
          </div>
          <div className="w-12" />
        </div>

        {/* Agent header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[var(--color-lapis)] to-[var(--color-lapis-deep)] grid place-items-center">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-success ring-2 ring-card" />
            </div>
            <div>
              <div className="text-sm font-medium text-foreground">Replyra agent</div>
              <div className="text-[11px] text-success">{t("label")}</div>
            </div>
          </div>
          <Waveform active={isBotSpeaking} reduce={!!reduce} />
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="h-[340px] overflow-y-auto px-5 py-5 space-y-3 scroll-smooth">
          {visible.map((m, idx) => (
            <Bubble key={`vis-${idx}-${m.role}-${m.text.slice(0, 8)}`} side={m.role} text={m.text} />
          ))}
          {typing && <Bubble side="bot" text={typing} typing />}
        </div>

        {/* Composer */}
        <div className="flex items-center gap-2 px-5 py-4 border-t border-border">
          <div className="flex-1 flex items-center rounded-full bg-secondary px-4 py-2.5 text-sm text-muted-foreground">
            {isBotSpeaking ? (
              <span className="flex items-center gap-2">
                <span className="flex gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0ms" }} />
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "150ms" }} />
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "300ms" }} />
                </span>
                <span className="text-xs">{t("typing")}</span>
              </span>
            ) : (
              t("placeholder")
            )}
          </div>
          <div className="h-9 w-9 rounded-full bg-primary grid place-items-center">
            <Send className="h-4 w-4 text-primary-foreground" />
          </div>
        </div>
      </div>
    </div>
  );
}

function FloatCard({
  className,
  icon,
  label,
  value,
  delay,
}: {
  className?: string;
  icon: React.ReactNode;
  label: string;
  value: string;
  delay: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: [0, -6, 0] }}
      transition={{
        opacity: { duration: 0.6, delay },
        y: { duration: 4, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut", delay },
      }}
      className={cn(
        "absolute z-20 items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-[var(--shadow-card)]",
        className
      )}
    >
      <span className="grid place-items-center h-7 w-7 rounded-lg bg-secondary border border-border">
        {icon}
      </span>
      <div>
        <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{label}</div>
        <div className="text-xs font-semibold text-foreground">{value}</div>
      </div>
    </motion.div>
  );
}

function Bubble({ side, text, typing = false }: { side: "user" | "bot"; text: string; typing?: boolean }) {
  const isBot = side === "bot";
  return (
    <div className={cn("flex", isBot ? "justify-start" : "justify-end")}>
      <div
        className={cn(
          "max-w-[80%] px-4 py-2.5 text-[13px] leading-relaxed rounded-2xl",
          isBot
            ? "bg-secondary text-foreground rounded-tl-md border border-border"
            : "bg-[var(--color-lapis-deep)] text-white rounded-tr-md"
        )}
      >
        {text}
        {typing && (
          <span className="inline-block w-[2px] h-3.5 ml-0.5 bg-primary align-middle animate-pulse" />
        )}
      </div>
    </div>
  );
}

function Waveform({ active, reduce }: { active: boolean; reduce: boolean }) {
  const bars = [10, 16, 22, 16, 10];
  return (
    <div className="flex items-end gap-0.5 h-6" aria-hidden="true">
      {bars.map((h, i) => (
        <span
          key={`bar-${i}-${h}`}
          className={cn("w-1 rounded-full", active ? "bg-primary" : "bg-muted-foreground/40")}
          style={{
            height: reduce ? h : undefined,
            animation: active && !reduce ? `wave 0.9s ease-in-out ${i * 0.12}s infinite` : "none",
          }}
        />
      ))}
      <style>{`@keyframes wave { 0%,100%{height:${bars[0]}px} 50%{height:${bars[2]}px} }`}</style>
    </div>
  );
}
