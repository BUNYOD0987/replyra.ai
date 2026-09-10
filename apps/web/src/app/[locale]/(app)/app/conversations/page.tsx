import ConversationsInbox from "@/components/app/ConversationsInbox"
import EmptyState from "@/components/app/EmptyState"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import { serverApi } from "@/lib/api-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { MessageSquare } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

/**
 * The inbox.
 *
 * This page used to render four invented customers ("Akmal R.", "Gulnoza S.")
 * from a constant in this file, under a "demo mode" badge, while the product
 * recorded every real conversation and showed the owner none of them.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("conversations"))
}

export default async function ConversationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ open?: string }>
}) {
  const { locale } = await params
  const { open } = await searchParams
  setRequestLocale(locale)
  const t = await getTranslations("conversationsB")

  const api = await serverApi()
  const { data, error } = await api.conversations.get({ query: { limit: "50" } })

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      {error ? (
        <EmptyState
          icon={<MessageSquare className="h-6 w-6" strokeWidth={1.5} />}
          title={t("error")}
          action={<RetryButton />}
        />
      ) : data && data.length > 0 ? (
        <ConversationsInbox items={data} now={new Date().toISOString()} initialOpenId={open} />
      ) : (
        <EmptyState
          icon={<MessageSquare className="h-6 w-6" strokeWidth={1.5} />}
          title={t("empty")}
          description={t("emptyDesc")}
        />
      )}
    </div>
  )
}
