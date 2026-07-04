import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import { ShieldCheck, CreditCard, Languages, Phone } from "lucide-react";

const ICONS = [CreditCard, ShieldCheck, Languages, Phone] as const;
const KEYS = ["payment", "law", "voice", "phone"] as const;

export default async function Trust() {
  const t = await getTranslations("trust");

  return (
    <section className="py-12 border-y border-[var(--color-line)] bg-white/[0.015]">
      <Container>
        <p className="text-center text-xs uppercase tracking-[0.2em] text-[var(--color-muted)] mb-8">
          {t("title")}
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          {KEYS.map((key, i) => {
            const Icon = ICONS[i];
            return (
              <div
                key={key}
                className="flex flex-col items-center text-center gap-3"
              >
                <div className="h-11 w-11 rounded-xl border border-[var(--color-line)] grid place-items-center text-[var(--color-gold)]">
                  <Icon className="h-5 w-5" strokeWidth={1.5} />
                </div>
                <p className="text-sm text-[var(--color-silk)]/80 leading-snug max-w-[180px]">
                  {t(`items.${key}`)}
                </p>
              </div>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
