import { getTranslations } from "next-intl/server";
import { Sparkles } from "lucide-react";

export default async function DemoBadge() {
  const t = await getTranslations("common");
  return (
    <div className="mb-6 flex items-center gap-2 rounded-lg border border-[var(--color-gold)]/20 bg-[var(--color-gold)]/[0.04] px-3 py-2 text-xs text-[var(--color-gold)]/90">
      <Sparkles className="h-3.5 w-3.5 shrink-0" />
      {t("mockNote")}
    </div>
  );
}
