import { getTranslations, setRequestLocale } from "next-intl/server";
import { getUser } from "@/lib/auth-server";
import { serverApi } from "@/lib/api-server";
import { redirect } from "next/navigation";
import PageHeader from "@/components/app/PageHeader";
import VoiceWidget from "@/components/app/VoiceWidget";
import EmptyState from "@/components/app/EmptyState";
import { Phone } from "lucide-react";

export default async function CallsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("callsB");

  const user = await getUser();
  if (!user) redirect(`/${locale}/login`);

  const api = await serverApi();
  const { error } = await api.agents.get();
  if (error) redirect(`/${locale}/login`);

  const { data: voiceStatus } = await api.voice.status.get();
  const { data: voiceAgents } = await api.voice.agents.get();
  // The widget needs the Vapi assistant ID, not the Replyra agent ID.
  const activeVoiceAgent = Array.isArray(voiceAgents)
    ? voiceAgents.find((va) => va.enabled && va.vapiAssistantId)
    : undefined;

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      {/* Voice widget */}
      <div className="mb-8 max-w-sm">
        <VoiceWidget
          assistantId={
            voiceStatus?.enabled
              ? (activeVoiceAgent?.vapiAssistantId ?? undefined)
              : undefined
          }
        />
      </div>

      {/* Status banner */}
      {!voiceStatus?.enabled && (
        <div className="rounded-xl border border-border bg-muted/50 p-4 mb-8">
          <p className="text-sm text-muted-foreground">
            ⚠️ {t("notConfigured")}
          </p>
        </div>
      )}

      {/* Call history */}
      <h2 className="font-[var(--font-display)] text-lg font-semibold mb-4">
        {t("history")}
      </h2>
      <EmptyState
        icon={<Phone className="h-6 w-6" />}
        title={t("noCalls")}
        description={t("noCallsDesc")}
      />
    </div>
  );
}
