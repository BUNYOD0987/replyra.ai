"use client";

import { motion, useReducedMotion } from "framer-motion";

export default function AuthCard({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const shell = (
    <div className="rounded-[28px] border border-white/18 bg-white/10 p-2 shadow-[0_40px_100px_-30px_rgba(0,0,0,0.55)] backdrop-blur-md">
      <div className="w-[min(420px,88vw)] rounded-[21px] bg-[var(--lp-paper)] px-10 py-9 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] max-sm:px-6">
        {children}
      </div>
    </div>
  );
  if (reduce) return shell;
  return (
    <motion.div
      initial={{ opacity: 0, y: 26, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 1.1, delay: 0.15, ease: [0.32, 0.72, 0, 1] }}
    >
      {shell}
    </motion.div>
  );
}
