"use client"

import { useLocale } from "next-intl"
import { useEffect, useState } from "react"

/**
 * Живые часы Ташкента в финале: «21:47» первого экрана — постановка, а здесь
 * настоящее время, чтобы «агент на смене» читалось про сейчас. Сервер
 * отдаёт пустое место фиксированной ширины (страница статическая, время
 * там было бы временем сборки), клиент заполняет и обновляет раз в минуту.
 */
export default function TashkentClock() {
  const locale = useLocale()
  const [time, setTime] = useState("")

  useEffect(() => {
    const fmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "ru-RU", {
      timeZone: "Asia/Tashkent",
      hour: "2-digit",
      minute: "2-digit",
    })
    const tick = () => setTime(fmt.format(new Date()))
    tick()
    // Первое обновление — на границе минуты, дальше каждую минуту.
    let interval = 0
    const timeout = window.setTimeout(
      () => {
        tick()
        interval = window.setInterval(tick, 60_000)
      },
      60_000 - (Date.now() % 60_000),
    )
    return () => {
      clearTimeout(timeout)
      clearInterval(interval)
    }
  }, [locale])

  return (
    <span className="inline-block min-w-[5ch] font-mono text-link tabular-nums" aria-live="off">
      {time}
    </span>
  )
}
