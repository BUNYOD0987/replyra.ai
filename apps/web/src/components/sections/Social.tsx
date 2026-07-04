import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import { Quote } from "lucide-react";

export default async function Social() {
  const t = await getTranslations("social");
  const logos = t.raw("logos") as string[];
  const quotes = t.raw("quotes") as { text: string; author: string; role: string }[];

  return (
    <section className="py-20 md:py-24 border-t border-[var(--color-line)]">
      <Container>
        {/* Logo strip */}
        <Reveal>
          <p className="text-center eyebrow text-[var(--color-muted)] mb-10">
            {t("eyebrow")} · {t("title")}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-5 mb-16">
            {logos.map((logo) => (
              <span
                key={logo}
                className="font-[var(--font-display)] text-xl md:text-2xl font-semibold text-[var(--color-silk)]/35 hover:text-[var(--color-silk)]/70 transition-colors duration-300"
              >
                {logo}
              </span>
            ))}
          </div>
        </Reveal>

        {/* Testimonials */}
        <div className="grid md:grid-cols-2 gap-5">
          {quotes.map((q, i) => (
            <Reveal key={q.author} delay={i * 0.1}>
              <figure className="card-pro relative h-full rounded-3xl p-8">
                <Quote className="absolute top-6 right-6 h-8 w-8 text-[var(--color-gold)]/15" />
                <blockquote className="font-[var(--font-display)] text-xl md:text-2xl font-medium leading-snug text-[var(--color-silk)] [text-wrap:balance]">
                  “{q.text}”
                </blockquote>
                <figcaption className="mt-6 flex items-center gap-3">
                  <span className="h-10 w-10 rounded-full bg-gradient-to-br from-[var(--color-lapis)] to-[var(--color-lapis-deep)] grid place-items-center text-sm font-semibold text-[var(--color-gold-soft)]">
                    {q.author.charAt(0)}
                  </span>
                  <div>
                    <div className="text-sm font-medium text-[var(--color-silk)]">{q.author}</div>
                    <div className="text-xs text-[var(--color-muted)]">{q.role}</div>
                  </div>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
