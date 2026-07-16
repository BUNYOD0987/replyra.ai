import { useTranslations } from "next-intl";

export default function LandingFooter() {
  const t = useTranslations("footer");
  return (
    <footer className="border-t border-[var(--lp-line)] py-7 text-[0.85rem] text-[var(--lp-muted)]">
      <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-2.5 px-5 md:px-10">
        <span>© 2026 Replyra.AI</span>
        <span>{t("tagline")}</span>
      </div>
    </footer>
  );
}
