import { getTranslations, setRequestLocale, getFormatter } from "next-intl/server";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth-server";
import { serverApi } from "@/lib/api-server";
import PageHeader from "@/components/app/PageHeader";
import KpiCard from "@/components/app/KpiCard";
import TrendChart from "@/components/app/TrendChart";
import ActivityFeed from "@/components/app/ActivityFeed";
import { Link } from "@/i18n/routing";
import {
  MessageSquare,
  UserPlus,
  Bot,
  Zap,
  Plus,
  Upload,
  Plug,
  BarChart3,
} from "lucide-react";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getUser();
  if (!user) redirect(`/${locale}/login`);
  const t = await getTranslations("dashboard");
  const format = await getFormatter();

  const api = await serverApi();
  const { data, error } = await api.metrics.overview.get();
  if (error) redirect(`/${locale}/login`);

  const { kpis, trend, activity } = data;
  const spark = trend.map((d) => d.count);
  const fmtLatency = kpis.avgLatencySec == null ? "—" : `${kpis.avgLatencySec}s`;

  const quickActions = [
    { icon: Plus, label: t("newAgent"), href: "/app/agents/new" },
    { icon: Upload, label: t("uploadDoc"), href: "/app/knowledge" },
    { icon: Plug, label: t("connectChannel"), href: "/app/integrations" },
    { icon: BarChart3, label: t("viewAnalytics"), href: "/app/analytics" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("welcome", { name: user.name ?? "" })}
        subtitle={t("subtitle")}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label={t("stats.chats")}
          value={String(kpis.chats)}
          delta={kpis.deltas.chats}
          series={spark}
          icon={<MessageSquare className="h-4 w-4" />}
        />
        <KpiCard
          label={t("stats.leads")}
          value={String(kpis.contacts)}
          series={spark}
          icon={<UserPlus className="h-4 w-4" />}
        />
        <KpiCard
          label={t("stats.agents")}
          value={String(kpis.activeAgents)}
          icon={<Bot className="h-4 w-4" />}
        />
        <KpiCard
          label={t("stats.response")}
          value={fmtLatency}
          deltaGoodWhenUp={false}
          icon={<Zap className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TrendChart title={t("trendTitle")} data={trend} />
        </div>
        <div className="space-y-6">
          <ActivityFeed
            title={t("recentActivity")}
            emptyLabel={t("activity.emptyActivity")}
            items={activity}
            formatTime={(iso) => format.relativeTime(new Date(iso))}
            render={(a) =>
              a.type === "agentCreated"
                ? t("activity.agentCreated", { name: a.label })
                : a.type === "docUploaded"
                  ? t("activity.docUploaded", { name: a.label })
                  : t("activity.conversationStarted", {
                      name: a.label || a.channel || "",
                    })
            }
          />
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="mb-4 font-[var(--font-display)] text-base font-semibold text-foreground">
              {t("quickActions")}
            </h3>
            <div className="space-y-2">
              {quickActions.map((a) => {
                const Icon = a.icon;
                return (
                  <Link
                    key={a.href}
                    href={a.href}
                    className="group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-foreground/80 transition-colors hover:bg-white/[0.04] hover:text-foreground"
                  >
                    <span className="grid h-8 w-8 place-items-center rounded-lg border border-border text-primary transition-colors group-hover:border-primary/40">
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                    </span>
                    {a.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
