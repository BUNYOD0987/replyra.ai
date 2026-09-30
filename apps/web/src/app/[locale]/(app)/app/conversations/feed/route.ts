import { routing } from "@/i18n/routing"
import { loadInboxWindow } from "@/lib/inbox-data"
import { inboxWindowSize } from "@/lib/inbox-window"
import { hasLocale } from "next-intl"
import type { NextRequest } from "next/server"

/**
 * Автообновление «Диалогов»: то же окно, что рисует страница, только JSON.
 *
 * Не router.refresh(): он перерисовывает и оболочку кабинета, а та на каждый
 * рендер спрашивает сессию (/api/auth/get-session). У better-auth на этот путь
 * 20 запросов в минуту с адреса — опрос раз в 10 с из двух-трёх вкладок одного
 * офиса упирался бы в лимит, getUser получал бы 429, и оператора выкидывало
 * на вход посреди ответа клиенту. Здесь — только список диалогов: сессию API
 * проверяет у себя, без этого маршрута.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const noStore = { "cache-control": "no-store" }
  if (!hasLocale(routing.locales, locale)) {
    return Response.json({ error: "not_found" }, { status: 404, headers: noStore })
  }
  const size = inboxWindowSize(req.nextUrl.searchParams.get("more") ?? undefined)
  const win = await loadInboxWindow(locale, size)
  if (!win) return Response.json({ error: "unavailable" }, { status: 502, headers: noStore })
  return Response.json(win, { headers: noStore })
}
