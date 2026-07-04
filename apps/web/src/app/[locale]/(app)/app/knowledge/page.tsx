import { getTranslations, setRequestLocale } from "next-intl/server";
import PageHeader from "@/components/app/PageHeader";
import DemoBadge from "@/components/app/DemoBadge";
import { Upload, Link2, FileText, CheckCircle2, Loader2 } from "lucide-react";

const MOCK_DOCS = [
  { name: "mahsulotlar-katalogi.pdf", size: "2.4 MB", status: "indexed", chunks: 142 },
  { name: "yetkazib-berish-qoidalari.docx", size: "180 KB", status: "indexed", chunks: 28 },
  { name: "faq-sahifa.txt", size: "12 KB", status: "processing", chunks: 0 },
];

export default async function KnowledgePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("knowledge");

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <DemoBadge />

      {/* Upload zone */}
      <div className="grid md:grid-cols-[2fr_1fr] gap-4 mb-8">
        <div className="card-pro rounded-2xl p-8 border-dashed border-2 border-[var(--color-line)] flex flex-col items-center justify-center text-center min-h-[160px] hover:border-[var(--color-gold)]/40 transition-colors cursor-pointer">
          <div className="h-12 w-12 rounded-xl bg-[var(--color-gold)]/10 text-[var(--color-gold)] grid place-items-center mb-3">
            <Upload className="h-5 w-5" />
          </div>
          <p className="text-sm font-medium text-[var(--color-silk)]">{t("dragDrop")}</p>
          <p className="text-xs text-[var(--color-muted)] mt-1">{t("formats")}</p>
        </div>
        <div className="card-pro rounded-2xl p-6 flex flex-col justify-center">
          <div className="flex items-center gap-2 mb-3 text-sm text-[var(--color-muted)]">
            <Link2 className="h-4 w-4" /> {t("orUrl")}
          </div>
          <input
            type="url"
            placeholder={t("urlPlaceholder")}
            className="w-full rounded-xl bg-white/[0.03] border border-[var(--color-line)] px-4 py-2.5 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 focus:outline-none focus:border-[var(--color-gold)]/60 mb-3"
          />
          <button type="button" className="rounded-lg bg-white/5 border border-[var(--color-line)] px-4 py-2 text-sm text-[var(--color-silk)] hover:bg-white/10 transition-colors">
            {t("addUrl")}
          </button>
        </div>
      </div>

      {/* Documents */}
      <h3 className="font-[var(--font-display)] text-base font-semibold text-[var(--color-silk)] mb-4">
        {t("documents")}
      </h3>
      <div className="card-pro rounded-2xl overflow-hidden">
        {MOCK_DOCS.map((d, i) => (
          <div
            key={d.name}
            className={`flex items-center gap-4 px-5 py-4 ${
              i !== MOCK_DOCS.length - 1 ? "border-b border-[var(--color-line)]" : ""
            }`}
          >
            <div className="h-10 w-10 rounded-lg bg-white/[0.04] border border-[var(--color-line)] grid place-items-center text-[var(--color-muted)]">
              <FileText className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-[var(--color-silk)] truncate">{d.name}</div>
              <div className="text-xs text-[var(--color-muted)]">{d.size}{d.chunks > 0 && ` · ${d.chunks} ${t("chunks")}`}</div>
            </div>
            {d.status === "indexed" ? (
              <span className="flex items-center gap-1.5 text-xs text-[#3ddc84]">
                <CheckCircle2 className="h-3.5 w-3.5" /> {t("status.indexed")}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-[var(--color-gold)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("status.processing")}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
