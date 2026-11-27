import MiniAppBoard from "@/components/miniapp/MiniAppBoard"
import type { Metadata } from "next"

/**
 * Telegram Mini App — кабинет владельца внутри бота магазина.
 *
 * Открывается из бота (кнопка меню) как вэб-вью: /miniapp?bot=<botId>.
 * Аутентификация по подписанному initData от Telegram, серверная проверка —
 * в apps/api (modules/miniapp). Без ?bot= показываем понятный тупик.
 *
 * Тема: Telegram-вью тёмный по умолчанию — держим фиксированный тёмный
 * контейнер, независимо от темы кабинета пользователя.
 */
export async function generateMetadata(): Promise<Metadata> {
  return { title: "Кабинет Replyra", robots: { index: false } }
}

export default function MiniAppPage() {
  return (
    <div className="min-h-svh bg-[#0b0e0c] text-white antialiased">
      <MiniAppBoard />
    </div>
  )
}
