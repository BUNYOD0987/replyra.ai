import { getTranslations, setRequestLocale } from "next-intl/server";
import PageHeader from "@/components/app/PageHeader";
import DemoBadge from "@/components/app/DemoBadge";
import { MessageSquare } from "lucide-react";

const CONVOS = [
  { name: "Akmal R.", channel: "Telegram", last: "Rahmat, buyurtma qabul qilindi", time: "2 min", unread: 2 },
  { name: "Gulnoza S.", channel: "Website", last: "Mahsulot narxi qancha?", time: "12 min", unread: 0 },
  { name: "Bobur A.", channel: "WhatsApp", last: "Yetkazib berish vaqti?", time: "1 soat", unread: 1 },
  { name: "Madina Y.", channel: "Instagram", last: "Tashakkur!", time: "3 soat", unread: 0 },
];

export default async function ConversationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("promptStudio");

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <DemoBadge />

      <div className="card-pro rounded-2xl overflow-hidden">
        {CONVOS.map((c, i) => (
          <div
            key={c.name}
            className={`flex items-center gap-4 px-5 py-4 hover:bg-white/[0.02] transition-colors cursor-pointer ${
              i !== CONVOS.length - 1 ? "border-b border-[var(--color-line)]" : ""
            }`}
          >
            <div className="relative">
              <span className="h-10 w-10 rounded-full bg-gradient-to-br from-[var(--color-lapis)] to-[var(--color-lapis-deep)] grid place-items-center text-sm font-semibold text-[var(--color-gold-soft)]">
                {c.name.charAt(0)}
              </span>
              {c.unread > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-[var(--color-gold)] text-[10px] font-bold text-[var(--color-ink)] grid place-items-center">
                  {c.unread}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-[var(--color-silk)] truncate">{c.name}</span>
                <span className="text-[10px] text-[var(--color-muted)] bg-white/5 rounded px-1.5 py-0.5">{c.channel}</span>
              </div>
              <p className="text-xs text-[var(--color-muted)] truncate mt-0.5">{c.last}</p>
            </div>
            <span className="text-[11px] text-[var(--color-muted)] shrink-0">{c.time}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
