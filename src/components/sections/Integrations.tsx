import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import {
  Send,
  MessageCircle,
  Instagram,
  Facebook,
  Globe,
  Code,
  Webhook,
} from "lucide-react";

const ICON_MAP: Record<string, typeof Send> = {
  Telegram: Send,
  WhatsApp: MessageCircle,
  Instagram: Instagram,
  "Facebook Messenger": Facebook,
  "Website widget": Globe,
  "REST API": Code,
  Webhook: Webhook,
};

export default async function Integrations() {
  const t = await getTranslations("integrations");
  const list = t.raw("list") as string[];

  return (
    <section id="integrations" className="py-24 md:py-32 border-t border-[var(--color-line)]">
      <Container>
        <div className="text-center mb-16">
          <div className="eyebrow mb-5 text-[var(--color-gold)] flex justify-center">
            <span className="inline-flex items-center gap-2">
              <span className="h-px w-6 bg-[var(--color-gold)]/60" />
              {t("eyebrow")}
            </span>
          </div>
          <h2 className="font-[var(--font-display)] text-4xl md:text-6xl font-bold tracking-tight leading-[1.05] [text-wrap:balance] mx-auto max-w-3xl">
            {t("title")}
          </h2>
          <p className="mt-5 text-lg text-[var(--color-muted)] max-w-2xl mx-auto">
            {t("subtitle")}
          </p>
        </div>

        {/* Orbit-style arrangement */}
        <Reveal>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-4">
            {list.map((name) => {
              const Icon = ICON_MAP[name] ?? Code;
              return (
                <div
                  key={name}
                  className="group flex flex-col items-center gap-3 rounded-2xl border border-[var(--color-line)] p-5 bg-white/[0.02] hover:border-[var(--color-gold)]/40 hover:bg-white/[0.04] hover:-translate-y-1 transition-all duration-400"
                >
                  <div className="h-12 w-12 rounded-full border border-[var(--color-line)] grid place-items-center text-[var(--color-silk)]/70 group-hover:text-[var(--color-gold)] group-hover:border-[var(--color-gold)]/40 transition-colors">
                    <Icon className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <span className="text-xs text-center text-[var(--color-silk)]/70 leading-tight">
                    {name}
                  </span>
                </div>
              );
            })}
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
