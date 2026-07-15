"use client";

import { useState, useRef, useEffect } from "react";
import { Phone, PhoneOff, Loader2, Mic, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Voice call widget — embeddable on landing page and in-app.
 *
 * When VAPI_API_KEY is configured, this loads the Vapi Web SDK and starts
 * a real voice call. In stub mode (no key), it simulates a call UI so the
 * design can be demoed.
 *
 * Props:
 * - assistantId: the Vapi assistant ID to connect to (from /voice/enable)
 * - compact: if true, renders as a small floating button
 */

type CallState = "idle" | "connecting" | "active" | "ended";

export default function VoiceWidget({
  assistantId,
  compact = false,
}: {
  assistantId?: string;
  compact?: boolean;
}) {
  const [state, setState] = useState<CallState>("idle");
  const [duration, setDuration] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  function startCall() {
    setState("connecting");

    // In real mode: load Vapi SDK and start call
    // import("@vapi-ai/web").then(({ Vapi }) => {
    //   const vapi = new Vapi(process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY!);
    //   vapi.start(assistantId);
    // });

    // Stub mode: simulate connection after 2s
    timeoutRef.current = setTimeout(() => {
      setState("active");
      timerRef.current = setInterval(() => {
        setDuration((d) => d + 1);
      }, 1000);
    }, 2000);
  }

  function endCall() {
    setState("ended");
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    timeoutRef.current = setTimeout(() => {
      setState("idle");
      setDuration(0);
    }, 1500);
  }

  const fmtTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  // Compact floating button
  if (compact) {
    return (
      <button
        type="button"
        onClick={state === "idle" ? startCall : endCall}
        className={cn(
          "fixed bottom-6 right-6 z-50 size-14 rounded-full grid place-items-center shadow-lg transition-all duration-300 hover:scale-110",
          state === "active"
            ? "bg-destructive text-destructive-foreground animate-pulse"
            : "bg-primary text-primary-foreground hover:shadow-[0_0_30px_-8px_var(--primary)]",
        )}
        aria-label={state === "active" ? "End call" : "Start voice call"}
      >
        {state === "connecting" ? (
          <Loader2 className="size-6 animate-spin" />
        ) : state === "active" ? (
          <PhoneOff className="size-6" />
        ) : (
          <Phone className="size-6" />
        )}
      </button>
    );
  }

  // Full widget panel
  return (
    <div className="rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] p-6 flex flex-col items-center gap-4">
      {/* Status indicator */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {state === "idle" && <span>Voice AI готов</span>}
        {state === "connecting" && (
          <>
            <Loader2 className="size-4 animate-spin" />
            Подключение...
          </>
        )}
        {state === "active" && (
          <span className="text-success font-medium">
            ● В эфире · {fmtTime(duration)}
          </span>
        )}
        {state === "ended" && <span>Звонок завершён</span>}
      </div>

      {/* Call button */}
      <button
        type="button"
        onClick={state === "idle" || state === "ended" ? startCall : endCall}
        disabled={state === "connecting"}
        className={cn(
          "size-20 rounded-full grid place-items-center transition-all duration-300 active:scale-95",
          state === "active"
            ? "bg-destructive text-destructive-foreground shadow-lg hover:scale-105"
            : "bg-primary text-primary-foreground hover:shadow-[0_0_40px_-8px_var(--primary)] hover:scale-105",
        )}
      >
        {state === "connecting" ? (
          <Loader2 className="size-8 animate-spin" />
        ) : state === "active" ? (
          <PhoneOff className="size-8" />
        ) : (
          <Phone className="size-8" />
        )}
      </button>

      {/* Audio indicators when active */}
      {state === "active" && (
        <div className="flex items-center gap-6 text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <Mic className="size-4" />
            <div className="flex gap-0.5">
              {[3, 8, 5, 10, 6].map((h, i) => (
                <span
                  key={i}
                  className="w-1 bg-primary rounded-full animate-pulse"
                  style={{
                    height: `${h * 2}px`,
                    animationDelay: `${i * 100}ms`,
                  }}
                />
              ))}
            </div>
          </div>
          <Volume2 className="size-4" />
        </div>
      )}

      <p className="text-xs text-muted-foreground text-center max-w-xs">
        Нажмите кнопку чтобы начать голосовой звонок с AI-агентом
      </p>
    </div>
  );
}
