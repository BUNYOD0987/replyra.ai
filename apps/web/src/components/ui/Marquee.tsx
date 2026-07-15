import type { ReactNode } from "react";

export default function Marquee({
  children,
  duration = 30,
}: {
  children: ReactNode;
  duration?: number;
}) {
  return (
    <div className="marquee relative overflow-hidden">
      <div
        className="marquee-track flex w-max items-center gap-12"
        style={{ animationDuration: `${duration}s` }}
      >
        <div className="flex items-center gap-12">{children}</div>
        <div className="flex items-center gap-12" aria-hidden="true">
          {children}
        </div>
      </div>
    </div>
  );
}
