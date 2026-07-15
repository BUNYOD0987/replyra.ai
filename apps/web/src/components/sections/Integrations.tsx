import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";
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
    <section id="integrations" className="py-24 md:py-32 border-t border-border">
      <Container>
        <SectionHeader
          number="05"
          eyebrow={t("eyebrow")}
          title={t("title")}
          subtitle={t("subtitle")}
        />

        <Reveal>
          <div className="flex flex-wrap gap-3">
            {list.map((name) => {
              const Icon = ICON_MAP[name] ?? Code;
              return (
                <div
                  key={name}
                  className="group flex items-center gap-3 rounded-full border border-border bg-card px-5 py-3 shadow-[var(--shadow-card)] hover:border-primary/40 transition-colors"
                >
                  <Icon
                    className="h-4.5 w-4.5 text-muted-foreground group-hover:text-primary transition-colors"
                    strokeWidth={1.5}
                  />
                  <span className="text-sm text-foreground">{name}</span>
                </div>
              );
            })}
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
