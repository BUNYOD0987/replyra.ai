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

  const user = await getUser();
  if (!user) redirect(`/${locale}/login`);

  const api = await serverApi();
  const { data: agents, error } = await api.agents.get();
  if (error) redirect(`/${locale}/login`);

  const { data: voiceStatus } = await api.voice.status.get();

  return (
    <div>
      <PageHeader title="Голосовые звонки" subtitle="AI-агент звонит и принимает звонки 24/7" />

      {/* Voice widget */}
      <div className="mb-8 max-w-sm">
        <VoiceWidget assistantId={voiceStatus?.enabled ? agents?.[0]?.id : undefined} />
      </div>

      {/* Status banner */}
      {!voiceStatus?.enabled && (
        <div className="rounded-xl border border-border bg-muted/50 p-4 mb-8">
          <p className="text-sm text-muted-foreground">
            ⚠️ Голосовой AI не настроен. Нужен Vapi.ai API ключ для активации.
          </p>
        </div>
      )}

      {/* Call history */}
      <h2 className="font-[var(--font-display)] text-lg font-semibold mb-4">
        История звонков
      </h2>
      <EmptyState
        icon={<Phone className="h-6 w-6" />}
        title="Пока нет звонков"
        description="Включите голосовой AI для агента, чтобы начать принимать звонки"
      />
    </div>
  );
}
