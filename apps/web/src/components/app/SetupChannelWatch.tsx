"use client"

import { useRouter } from "@/i18n/routing"
import { api } from "@/lib/api"
import { useEffect } from "react"

/** Как часто спрашиваем, подключён ли канал, и сколько раз — около получаса. */
const EVERY_MS = 4000
const MAX_TICKS = 450

/**
 * Последний шаг мастера запуска: полоска шагов нарисована сервером и о
 * подключении канала узнавала только после перезагрузки. Владелец вставлял
 * токен бота, видел «подключено» в карточке — а полоска над ней продолжала
 * говорить «шаг 4 из 4» и «Позже», как будто ничего не произошло.
 *
 * Каналов пять, и подключаются они по-разному (токен, QR, вход через Meta),
 * поэтому следим не за карточками, а за итогом: появился ли у воркспейса
 * канал. Появился — просим сервер перерисовать страницу; состояние карточек
 * при этом остаётся на месте. Вкладка в фоне не опрашивает, а через полчаса
 * опрос прекращается совсем: забытая вкладка не должна стучаться вечно.
 */
export default function SetupChannelWatch() {
  const router = useRouter()

  useEffect(() => {
    let ticks = 0
    let busy = false
    const timer = setInterval(async () => {
      if (document.hidden || busy) return
      if (++ticks > MAX_TICKS) return clearInterval(timer)
      busy = true
      try {
        const { data } = await api.metrics.setup.get()
        if (data && "channels" in data && data.channels > 0) {
          clearInterval(timer)
          router.refresh()
        }
      } catch {
        // Сеть моргнула — попробуем на следующем тике.
      } finally {
        busy = false
      }
    }, EVERY_MS)
    return () => clearInterval(timer)
  }, [router])

  return null
}
