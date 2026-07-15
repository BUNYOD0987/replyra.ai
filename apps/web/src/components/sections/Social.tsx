import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import Marquee from "@/components/ui/Marquee";

export default async function Social() {
  const t = await getTranslations("social");
  const logos = t.raw("logos") as string[];
  const quotes = t.raw("quotes") as { text: string; author: string; role: string }[];

  return (
    <section className="py-20 md:py-24 border-t border-border">
      <Container>
        {/* Logo strip */}
        <Reveal>
          <p className="text-center eyebrow text-muted-foreground mb-10">
            {t("eyebrow")} · {t("title")}
          </p>
          <div className="mb-16">
            <Marquee duration={24}>
              {logos.map((logo) => (
                <span
                  key={logo}
                  className="font-[var(--font-display)] text-xl md:text-2xl font-semibold text-muted-foreground/60 whitespace-nowrap"
                >
                  {logo}
                </span>
              ))}
            </Marquee>
          </div>
        </Reveal>

        {/* Testimonials — editorial pull quotes */}
        <div className="grid md:grid-cols-2 gap-5">
          {quotes.map((q, i) => (
            <Reveal key={q.author} delay={i * 0.1}>
              <figure className="relative h-full rounded-2xl border border-border bg-card p-8 shadow-[var(--shadow-card)]">
                <span
                  aria-hidden="true"
                  className="font-[var(--font-display)] text-6xl leading-none text-primary/25 select-none"
                >
                  “
                </span>
                <blockquote className="mt-2 font-[var(--font-display)] text-xl md:text-2xl font-medium leading-snug text-foreground [text-wrap:balance]">
                  {q.text}
                </blockquote>
                <figcaption className="mt-6 pt-5 border-t border-border flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium text-foreground">{q.author}</span>
                  <span className="text-xs text-muted-foreground font-[var(--font-mono)]">
                    {q.role}
                  </span>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
