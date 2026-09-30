import { routing } from "@/i18n/routing"
import { buildManifest } from "@/lib/web-manifest"
import { getTranslations } from "next-intl/server"

// Манифест на каждый язык собирается при сборке: /uz, /ru и /en. Чужая
// «локаль» — 404, а не русский манифест по умолчанию.
export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

export async function GET(_req: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "manifest" })
  return Response.json(buildManifest(locale, t), {
    headers: { "Content-Type": "application/manifest+json" },
  })
}
