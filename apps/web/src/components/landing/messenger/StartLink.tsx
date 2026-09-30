import { Link } from "@/i18n/routing"
import { TELEGRAM_URL } from "@/lib/contacts"
import type { ComponentProps } from "react"

/**
 * Куда ведёт «Начать»: на регистрацию или, пока она закрыта (SIGNUPS_CLOSED на
 * API, см. lib/signups.ts), сразу в Telegram — там подключают по заявке.
 *
 * Раньше все «Начать бесплатно» и «Выбрать» вели на форму, которая отказывала
 * только после отправки, без контакта. Флаг читает сервер, а сюда он приходит
 * пропсом: компонент без хуков годится и серверным, и клиентским родителям.
 */
export default function StartLink({
  open,
  ...props
}: { open: boolean } & Omit<ComponentProps<"a">, "href">) {
  return open ? (
    <Link href="/signup" {...props} />
  ) : (
    <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer" {...props} />
  )
}
