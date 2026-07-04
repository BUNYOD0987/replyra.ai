import { cn } from "@/lib/utils";
import Container from "./Container";

export default function SectionHeading({
  eyebrow,
  title,
  subtitle,
  center = true,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  center?: boolean;
}) {
  return (
    <Container className={cn("py-20 md:py-28", center && "text-center")}>
      {eyebrow && (
        <div
          className={cn(
            "eyebrow mb-5 text-[var(--color-gold)]",
            center && "justify-center flex"
          )}
        >
          <span className="inline-flex items-center gap-2">
            <span className="h-px w-6 bg-[var(--color-gold)]/60" />
            {eyebrow}
          </span>
        </div>
      )}
      <h2 className="font-[var(--font-display)] text-4xl md:text-6xl font-bold tracking-tight text-[var(--color-silk)] max-w-4xl leading-[1.05] [text-wrap:balance] mx-auto">
        {title}
      </h2>
      {subtitle && (
        <p
          className={cn(
            "mt-6 text-lg text-[var(--color-muted)] max-w-2xl leading-relaxed",
            center && "mx-auto"
          )}
        >
          {subtitle}
        </p>
      )}
    </Container>
  );
}
