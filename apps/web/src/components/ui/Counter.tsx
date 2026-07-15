"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";

/**
 * Count-up number that starts when scrolled into view.
 * Parses the first number out of `value` and animates it, keeping any
 * prefix/suffix ("99.9%", "< 1 sek", "2 481") verbatim.
 */
export default function Counter({
  value,
  className,
  duration = 1200,
}: {
  value: string;
  className?: string;
  duration?: number;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = useState(value);
  const started = useRef(false);

  useEffect(() => {
    const match = value.replace(/ /g, " ").match(/([\d\s]*\d(?:[.,]\d+)?)/);
    if (reduce || !match || !ref.current) {
      setDisplay(value);
      return;
    }

    const numText = match[1];
    const target = Number.parseFloat(numText.replace(/\s/g, "").replace(",", "."));
    const decimals = (numText.split(/[.,]/)[1] ?? "").length;
    const grouped = /\d[\s]\d/.test(numText);
    const el = ref.current;

    const format = (n: number) => {
      let s = n.toFixed(decimals);
      if (grouped) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
      if (numText.includes(",")) s = s.replace(".", ",");
      return value.replace(numText, s);
    };

    setDisplay(format(0));

    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting || started.current) return;
        started.current = true;
        io.disconnect();
        const t0 = performance.now();
        const tick = (now: number) => {
          const p = Math.min((now - t0) / duration, 1);
          const eased = 1 - (1 - p) ** 3;
          setDisplay(format(target * eased));
          if (p < 1) requestAnimationFrame(tick);
          else setDisplay(value);
        };
        requestAnimationFrame(tick);
      },
      { threshold: 0.4 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [value, reduce, duration]);

  return (
    <span ref={ref} className={className}>
      {display}
    </span>
  );
}
