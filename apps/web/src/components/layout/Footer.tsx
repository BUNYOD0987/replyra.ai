import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import { Link } from "@/i18n/routing";
import Logo from "./Logo";
import { Github, Twitter, Send } from "lucide-react";

export default async function Footer() {
  const t = await getTranslations("footer");
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-[var(--color-line)] py-16">
      <Container>
        <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
          {/* Brand */}
          <div>
            <Link href="/" className="flex items-center gap-2.5">
              <Logo className="h-8 w-8" />
              <span className="font-[var(--font-display)] text-xl font-bold text-[var(--color-silk)]">
                Replyra.AI
              </span>
            </Link>
            <p className="mt-4 text-sm text-[var(--color-muted)] max-w-xs leading-relaxed">
              {t("tagline")}
            </p>
            <div className="mt-5 flex items-center gap-3">
              {[
                { Icon: Send, label: "Telegram", href: "https://t.me" },
                { Icon: Twitter, label: "Twitter", href: "https://twitter.com" },
                { Icon: Github, label: "GitHub", href: "https://github.com" },
              ].map(({ Icon, label, href }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  rel="noopener noreferrer"
                  target="_blank"
                  className="h-9 w-9 rounded-full border border-[var(--color-line)] grid place-items-center text-[var(--color-muted)] hover:text-[var(--color-gold)] hover:border-[var(--color-gold)]/40 transition-all duration-300 hover:shadow-[0_0_20px_-6px_rgba(242,198,97,0.4)] hover:scale-105"
                >
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          </div>

          {/* Columns */}
          <FooterCol
            title={t("product")}
            links={[
              { label: `${t("product")} — Features`, href: "/#features" },
              { label: "Modules", href: "/#modules" },
              { label: "Pricing", href: "/#pricing" },
            ]}
          />
          <FooterCol
            title={t("company")}
            links={[
              { label: "About", href: "/about" },
              { label: "Blog", href: "/blog" },
              { label: "Contact", href: "/contact" },
            ]}
          />
          <FooterCol
            title={t("legal")}
            links={[
              { label: "Privacy", href: "/privacy" },
              { label: "Terms", href: "/terms" },
              { label: "ZRU-547", href: "/#features" },
            ]}
          />
        </div>

        <div className="mt-12 pt-8 border-t border-[var(--color-line)] flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-[var(--color-muted)]">
            © {year} Replyra.AI. {t("rights")}.
          </p>
          <p className="text-xs text-[var(--color-muted)] font-[var(--font-mono)]">
            Toshkent · Uzbekistan
          </p>
        </div>
      </Container>
    </footer>
  );
}

function FooterCol({
  title,
  links,
}: {
  title: string;
  links: { label: string; href: string }[];
}) {
  return (
    <div>
      <h4 className="font-[var(--font-display)] text-sm font-semibold text-[var(--color-silk)] mb-4">
        {title}
      </h4>
      <ul className="space-y-3">
        {links.map((l) => (
          <li key={l.label}>
            <Link
              href={l.href}
              className="text-sm text-[var(--color-muted)] hover:text-[var(--color-silk)] transition-colors"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
