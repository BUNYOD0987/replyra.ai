"use client";

import { useEffect, useRef } from "react";

/**
 * Premium detail: a soft glow that follows the cursor.
 * Pointer-events disabled, only on fine-pointer (mouse) devices,
 * respects reduced motion. Subtle — gold-tinted radial gradient.
 */
export default function CursorGlow() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Skip on touch / coarse pointers
    if (window.matchMedia("(pointer: coarse)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const el = ref.current;
    if (!el) return;

    let raf = 0;
    let tx = window.innerWidth / 2;
    let ty = window.innerHeight / 2;
    let cx = tx;
    let cy = ty;

    const onMove = (e: MouseEvent) => {
      tx = e.clientX;
      ty = e.clientY;
    };

    const loop = () => {
      // ease toward target
      cx += (tx - cx) * 0.12;
      cy += (ty - cy) * 0.12;
      el.style.transform = `translate3d(${cx - 200}px, ${cy - 200}px, 0)`;
      raf = requestAnimationFrame(loop);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    raf = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-[100] h-[400px] w-[400px] rounded-full opacity-50 mix-blend-screen will-change-transform"
      style={{
        background:
          "radial-gradient(circle, rgba(242,198,97,0.12), rgba(45,125,210,0.06) 40%, transparent 70%)",
      }}
    />
  );
}
