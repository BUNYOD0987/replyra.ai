import { getTranslations } from "next-intl/server";
import { Sparkles } from "lucide-react";

export default async function DemoBadge() {
  const t = await getTranslations("common");
  return (
    <div className="mb-6 flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/[0.04] px-3 py-2 text-xs text-primary/90">
      <Sparkles className="h-3.5 w-3.5 shrink-0" />
      {t("mockNote")}
    </div>
  );
}
