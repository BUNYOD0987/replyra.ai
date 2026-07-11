import { getTranslations, setRequestLocale } from "next-intl/server";
import PageHeader from "@/components/app/PageHeader";
import DemoBadge from "@/components/app/DemoBadge";
import TelegramConnect from "@/components/app/TelegramConnect";
import InstagramConnect from "@/components/app/InstagramConnect";
import WhatsAppConnect from "@/components/app/WhatsAppConnect";
import Bitrix24Connect from "@/components/app/Bitrix24Connect";
import { Send, MessageCircle, Instagram, Facebook, Globe, Code, Link2, Check } from "lucide-react";

const CHANNELS = [
  { key: "telegram", Icon: Send, connected: true },
  { key: "whatsapp", Icon: MessageCircle, connected: true },
  { key: "instagram", Icon: Instagram, connected: true },
  { key: "bitrix24", Icon: Link2, connected: true },
  { key: "messenger", Icon: Facebook, connected: false },
  { key: "widget", Icon: Globe, connected: true },
  { key: "api", Icon: Code, connected: false },
] as const;

export default async function IntegrationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("integrationsB");

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <TelegramConnect />
      <InstagramConnect />
      <WhatsAppConnect />
      <Bitrix24Connect />

      <DemoBadge />

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {CHANNELS.map(({ key, Icon, connected }) => (
          <div key={key} className="rounded-2xl border bg-card shadow-xs p-6">
            <div className="flex items-start justify-between mb-4">
              <div className="h-11 w-11 rounded-xl border border-border bg-accent/50 grid place-items-center text-foreground/80">
                <Icon className="h-5 w-5" strokeWidth={1.5} />
              </div>
              {connected && (
                <span className="flex items-center gap-1 text-[11px] text-success">
                  <Check className="h-3 w-3" /> {t("connected")}
                </span>
              )}
            </div>
            <h3 className="text-base font-semibold text-foreground">
              {t(`channels.${key}.name`)}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground mb-4">{t(`channels.${key}.desc`)}</p>
            <button type="button"
              className={`w-full rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                connected
                  ? "border border-border text-foreground/70 hover:bg-accent"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              }`}
            >
              {connected ? t("configure") : t("connect")}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
