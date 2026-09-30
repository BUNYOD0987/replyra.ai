import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { canReplyFromCabinet } from "@/lib/waiting"
import { BookOpen, Check, Hand } from "lucide-react"
import { getFormatter, getTranslations } from "next-intl/server"

type Waiting = {
  id: string
  contactName: string | null
  channel: string
  lastMessage: string
  lastMessageAt: string
}
type Gap = { query: string; askedCount: number }

/** Предел, с которым API отдаёт пробелы (listKnowledgeGaps, limit 20). */
const GAPS_PAGE = 20

function clip(text: string, max = 70): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/**
 * «Нужно ваше внимание» — первое, что владелец видит на панели.
 *
 * Раньше панель была отчётом: четыре числа, график, таблица. Чтобы узнать,
 * что клиент ждёт живого человека, надо было открыть «Диалоги» и искать
 * оранжевую точку. Здесь только то, что требует действия, и кнопка к нему:
 * - диалог у человека, а человек ещё не ответил — клиент ждёт;
 * - вопросы, на которые в базе знаний не нашлось ответа.
 * Когда дел нет, так и сказано — пустая карточка выглядела бы поломкой.
 */
export default async function AttentionCard({
  waiting,
  gaps,
  now,
}: {
  waiting: Waiting[]
  gaps: Gap[]
  now: Date
}) {
  const t = await getTranslations("dashboard.attention")
  const tc = await getTranslations("conversationsB")
  const format = await getFormatter()
  const items = (waiting.length > 0 ? 1 : 0) + (gaps.length > 0 ? 1 : 0)
  const first = waiting[0]
  const topGap = gaps[0]
  // Звать «Ответить» туда, где ответить нельзя, — тупик: в диалоге с сайта
  // поле ввода закрыто. Там кнопка просто открывает переписку, а подпись
  // говорит, что делать: связаться по контакту, который бот попросил оставить.
  const replyable = first ? canReplyFromCabinet(first.channel) : true
  const firstDesc = !first
    ? ""
    : t(
        replyable
          ? "waitingDesc"
          : first.channel === "web"
            ? "waitingDescSandbox"
            : "waitingDescSite",
        {
          text: clip(first.lastMessage),
          time: format.relativeTime(new Date(first.lastMessageAt), now),
        },
      )

  return (
    <section className="flex flex-col rounded-[20px] border bg-card px-5 pt-5 pb-1.5 sm:px-6">
      <div className="flex items-baseline justify-between gap-3 pb-3">
        <h2 className="text-xl font-extrabold tracking-[-0.02em]">{t("title")}</h2>
        {items > 0 && (
          <span className="text-[13px] text-muted-foreground">{t("count", { count: items })}</span>
        )}
      </div>

      {items === 0 && (
        <div className="flex items-center gap-3.5 border-t py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-online-soft text-link">
            <Check className="size-[19px]" aria-hidden />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[15px] font-bold">{t("clear")}</span>
            <span className="text-sm leading-normal text-foreground/75">{t("clearDesc")}</span>
          </div>
        </div>
      )}

      {first && (
        <Row
          icon={<Hand className="size-[19px]" aria-hidden />}
          tone="bg-warning/12 text-warning"
          title={
            waiting.length === 1
              ? t("waitingOne", { name: first.contactName ?? tc("unknownContact") })
              : t("waitingMany", { count: waiting.length })
          }
          desc={firstDesc}
          action={
            <Button asChild size="sm">
              <Link href={`/app/conversations?open=${first.id}`}>
                {replyable ? t("reply") : t("open")}
              </Link>
            </Button>
          }
        />
      )}

      {topGap && (
        <Row
          icon={<BookOpen className="size-[19px]" aria-hidden />}
          tone="bg-brand/15 text-foreground"
          title={gaps.length >= GAPS_PAGE ? t("gapsLots") : t("gaps", { count: gaps.length })}
          desc={t("gapsDesc", { query: clip(topGap.query, 60), count: topGap.askedCount })}
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/app/knowledge#gaps">{t("addAnswers")}</Link>
            </Button>
          }
        />
      )}
    </section>
  )
}

function Row({
  icon,
  tone,
  title,
  desc,
  action,
}: {
  icon: React.ReactNode
  tone: string
  title: string
  desc: string
  action: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3 border-t py-4">
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}>{icon}</span>
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
        <span className="text-[15px] font-bold">{title}</span>
        <span className="text-sm leading-normal text-foreground/75">{desc}</span>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  )
}
