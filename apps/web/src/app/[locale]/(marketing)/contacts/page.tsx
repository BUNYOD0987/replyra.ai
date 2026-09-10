import JsonLd from "@/components/seo/JsonLd"
import { CONTACTS } from "@/lib/contacts"
import { buildPageMetadata, contactPageJsonLd, orgJsonLd } from "@/lib/seo"
import { useTranslations } from "next-intl"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { use } from "react"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "contacts" })
  return buildPageMetadata({
    locale,
    path: "/contacts",
    title: t("title"),
    description: t("metaDescription"),
  })
}

export default function ContactsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params)
  setRequestLocale(locale)
  const t = useTranslations("contacts")
  // Почта показывается, только если она есть. Пока домен не куплен,
  // CONTACTS.email === null, и строка «Email» пропадает целиком — страница
  // «Напишите нам» не должна звать писать на адрес, который отбивается.
  const channels = [
    ...(CONTACTS.email
      ? [
          {
            label: t("emailLabel"),
            desc: t("emailDesc"),
            value: CONTACTS.email,
            href: `mailto:${CONTACTS.email}`,
          },
        ]
      : []),
    {
      label: t("tgLabel"),
      desc: t("tgDesc"),
      value: `@${CONTACTS.telegram}`,
      href: `https://t.me/${CONTACTS.telegram}`,
    },
  ]
  return (
    <div>
      <JsonLd data={[orgJsonLd(), contactPageJsonLd(locale, t("title"))]} />
      <div className="max-w-[720px]">
        <h1 className="text-[clamp(2.4rem,4.2vw,3.6rem)] font-extrabold leading-[1.06] tracking-[-0.03em]">
          {t("title")}
        </h1>
        <p className="mt-5 text-[1.12rem] text-muted-foreground">{t("sub")}</p>
      </div>
      <div className="mt-14 grid grid-cols-1 gap-5 md:grid-cols-2">
        {channels.map((c, i) => (
          <div key={c.label}>
            <a
              href={c.href}
              className="block rounded-[20px] border border-border bg-card p-8 transition-colors hover:border-foreground/30"
            >
              <div className="text-[13px] font-bold text-muted-foreground">{c.label}</div>
              <div className="mt-3 text-[1.5rem] font-extrabold tracking-[-0.02em] text-foreground">
                {c.value}
              </div>
              <p className="mt-2 text-[0.95rem] text-muted-foreground">{c.desc}</p>
            </a>
          </div>
        ))}
      </div>
      <div className="mt-10">
        <p className="text-[0.9rem] text-muted-foreground">{t("note")}</p>
      </div>
    </div>
  )
}
