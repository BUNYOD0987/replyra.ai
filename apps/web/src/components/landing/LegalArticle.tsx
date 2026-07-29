import { type LegalDoc, getLegal } from "@/lib/legal"
import { getTranslations } from "next-intl/server"
import { MDXRemote } from "next-mdx-remote/rsc"

export default async function LegalArticle({
  doc,
  locale,
  titleKey,
  draft = true,
}: {
  doc: LegalDoc
  locale: string
  titleKey: "privacyTitle" | "termsTitle" | "deletionTitle"
  /** Плашка «Черновик» — про документы, ждущие юриста. Инструкция по удалению
   *  данных описывает то, что мы уже делаем, и висит по ссылке, которую
   *  проверяет Meta: «черновик» там сказал бы неправду о процессе. */
  draft?: boolean
}) {
  const t = await getTranslations("legal")
  const { updated, content } = getLegal(doc, locale)
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" })
  return (
    <article className="max-w-[72ch]">
      <h1 className="text-[clamp(2rem,3.6vw,2.9rem)] font-extrabold leading-[1.1] tracking-[-0.025em]">
        {t(titleKey)}
      </h1>
      <p className="mt-3 text-[0.9rem] font-bold text-[var(--lp-muted)]">
        {t("updated")}: {fmt.format(new Date(updated))}
      </p>
      {draft && <div className="legal-draft">{t("draft")}</div>}
      <div className="prose-landing mt-10">
        <MDXRemote source={content} />
      </div>
    </article>
  )
}
