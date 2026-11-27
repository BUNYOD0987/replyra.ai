import BroadcastDialog from "@/components/app/BroadcastDialog"
import ConversationsInbox from "@/components/app/ConversationsInbox"
import EmptyState from "@/components/app/EmptyState"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import { loadInboxWindow } from "@/lib/inbox-data"
import { inboxWindowSize } from "@/lib/inbox-window"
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
  searchParams: Promise<{ open?: string; more?: string }>
}) {
  const { locale } = await params
  const { open, more } = await searchParams
  setRequestLocale(locale)
  const t = await getTranslations("conversationsB")

  // Окно — первые N диалогов, N растёт кнопкой «Показать ещё» (?more=).
  // Раньше здесь стояло жёсткое limit=50, и 51-й диалог был недоступен.
  // Подписи времени считает сервер — см. lib/inbox-data.ts.
  const size = inboxWindowSize(more)
  const win = await loadInboxWindow(locale, size)

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} action={<BroadcastDialog />} />

      {!win ? (
        <EmptyState
          icon={<MessageSquare className="h-6 w-6" strokeWidth={1.5} />}
          title={t("error")}
          action={<RetryButton />}
        />
      ) : (
        // Инбокс и при пустом списке: он сам опрашивает сервер, и первый
        // диалог нового кабинета появляется без F5.
        <ConversationsInbox
          items={win.items}
          hasMore={win.hasMore}
          windowSize={size}
          initialOpenId={open}
          empty={
            <EmptyState
              icon={<MessageSquare className="h-6 w-6" strokeWidth={1.5} />}
              title={t("empty")}
              description={t("emptyDesc")}
            />
          }
        />
      )}
    </div>
  )
}
