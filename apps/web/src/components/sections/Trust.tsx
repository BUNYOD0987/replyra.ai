import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Marquee from "@/components/ui/Marquee";
import { ShieldCheck, CreditCard, Languages, Phone } from "lucide-react";

const ICONS = [CreditCard, ShieldCheck, Languages, Phone] as const;
const KEYS = ["payment", "law", "voice", "phone"] as const;

export default async function Trust() {
  const t = await getTranslations("trust");

  return (
    <section className="py-10 border-y border-border">
      <Container className="flex items-center gap-10">
        <p className="eyebrow hidden md:block shrink-0 text-muted-foreground max-w-[200px] leading-relaxed">
          {t("title")}
        </p>
        <div className="min-w-0 flex-1">
          <Marquee duration={26}>
            {KEYS.map((key, i) => {
              const Icon = ICONS[i];
              return (
                <span
                  key={key}
                  className="flex items-center gap-3 whitespace-nowrap text-sm text-muted-foreground"
                >
                  <Icon className="h-4 w-4 text-primary" strokeWidth={1.5} />
                  {t(`items.${key}`)}
                </span>
              );
            })}
          </Marquee>
        </div>
      </Container>
    </section>
  );
}
