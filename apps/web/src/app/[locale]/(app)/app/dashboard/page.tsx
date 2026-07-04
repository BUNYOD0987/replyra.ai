import { getTranslations, setRequestLocale, getLocale } from "next-intl/server";
import { getUser } from "@/lib/auth-server";
import PageHeader from "@/components/app/PageHeader";
import StatCard from "@/components/app/StatCard";
import DemoBadge from "@/components/app/DemoBadge";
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
  const t = await getTranslations("dashboard");
  const tA = await getTranslations("agents");

  const quickActions = [
    { icon: Plus, label: t("newAgent"), href: "/app/agents/new" },
    { icon: Upload, label: t("uploadDoc"), href: "/app/knowledge" },
    { icon: Plug, label: t("connectChannel"), href: "/app/integrations" },
    { icon: BarChart3, label: t("viewAnalytics"), href: "/app/analytics" },
  ];

  type Activity = {
    type: "agentCreated" | "docUploaded" | "channelConnected" | "callEnded";
    name: string;
    channel: string;
    duration: string;
    time: string;
    color: "lapis" | "gold";
  };

  const activities: Activity[] = [
    { type: "agentCreated", name: "Sotuv yordamchisi", channel: "", duration: "", time: "5 daqiqa oldin", color: "lapis" },
    { type: "channelConnected", name: "", channel: "Telegram", duration: "", time: "1 soat oldin", color: "gold" },
    { type: "docUploaded", name: "mahsulotlar.pdf", channel: "", duration: "", time: "3 soat oldin", color: "lapis" },
    { type: "callEnded", name: "", channel: "", duration: "4:12", time: "Bugun, 14:30", color: "gold" },
  ];

  return (
    <div>
      <PageHeader
        title={t("welcome", { name: user?.name ?? "" })}
        subtitle={t("subtitle")}
      />

      <DemoBadge />

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label={t("stats.chats")} value="2 481" delta="18%" icon={<MessageSquare className="h-4 w-4" />} />
        <StatCard label={t("stats.leads")} value="342" delta="24%" icon={<UserPlus className="h-4 w-4" />} />
        <StatCard label={t("stats.agents")} value="5" delta="2" icon={<Bot className="h-4 w-4" />} />
        <StatCard label={t("stats.response")} value="0.8s" delta="0.2s" up={false} icon={<Zap className="h-4 w-4" />} />
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Activity */}
        <div className="lg:col-span-2">
          <div className="card-pro rounded-2xl p-6">
            <h3 className="font-[var(--font-display)] text-base font-semibold text-[var(--color-silk)] mb-5">
              {t("recentActivity")}
            </h3>
            <div className="space-y-1">
              {activities.map((a, i) => (
                <div
                  key={`act-${i}-${a.name}`}
                  className="flex items-center gap-4 py-3 border-b border-[var(--color-line)] last:border-0"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      a.color === "gold" ? "bg-[var(--color-gold)]" : "bg-[var(--color-lapis-glow)]"
                    }`}
                  />
                  <span className="flex-1 text-sm text-[var(--color-silk)]/90">
                    {a.type === "agentCreated" && t("activity.agentCreated", { name: a.name })}
                    {a.type === "docUploaded" && t("activity.docUploaded", { name: a.name })}
                    {a.type === "channelConnected" && t("activity.channelConnected", { channel: a.channel })}
                    {a.type === "callEnded" && t("activity.callEnded", { duration: a.duration })}
                  </span>
                  <span className="text-xs text-[var(--color-muted)]">{a.time}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Quick actions */}
        <div>
          <div className="card-pro rounded-2xl p-6">
            <h3 className="font-[var(--font-display)] text-base font-semibold text-[var(--color-silk)] mb-5">
              {t("quickActions")}
            </h3>
            <div className="space-y-2">
              {quickActions.map((a) => {
                const Icon = a.icon;
                return (
                  <Link
                    key={a.href}
                    href={a.href}
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-[var(--color-silk)]/80 hover:bg-white/[0.04] hover:text-[var(--color-silk)] transition-colors group"
                  >
                    <span className="h-8 w-8 rounded-lg border border-[var(--color-line)] grid place-items-center text-[var(--color-gold)] group-hover:border-[var(--color-gold)]/40 transition-colors">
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
