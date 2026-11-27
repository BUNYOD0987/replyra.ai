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

export default async function MiniAppPage({
  searchParams,
}: {
  searchParams: Promise<{ bot?: string }>
}) {
  const { bot } = await searchParams
  return (
    <div className="min-h-svh bg-[#0b0e0c] text-white antialiased">
      {bot ? (
        <MiniAppBoard botId={bot} />
      ) : (
        <div className="grid min-h-svh place-items-center px-6 text-center">
          <p className="text-sm text-white/50">Открой кабинет из бота магазина</p>
        </div>
      )}
    </div>
  )
}
