import { cn } from "@/lib/utils";

export default function SectionHeader({
  number,
  eyebrow,
  title,
  subtitle,
  align = "left",
}: {
  number: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  align?: "left" | "center";
}) {
  return (
    <div className={cn("mb-14 md:mb-20", align === "center" && "text-center")}>
      <div
        className={cn(
          "eyebrow flex items-center gap-3 text-muted-foreground",
          align === "center" && "justify-center"
        )}
      >
        <span className="text-primary">{number}</span>
        <span className="h-px w-8 bg-border" />
        {eyebrow}
      </div>
      <h2
        className={cn(
          "mt-5 font-[var(--font-display)] font-bold tracking-tight leading-[1.04] [text-wrap:balance] text-[clamp(2rem,4.5vw,3.5rem)]",
          align === "left" ? "max-w-3xl" : "mx-auto max-w-3xl"
        )}
      >
        {title}
      </h2>
      {subtitle && (
        <p
          className={cn(
            "mt-5 text-lg text-muted-foreground leading-relaxed",
            align === "left" ? "max-w-2xl" : "mx-auto max-w-2xl"
          )}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}
