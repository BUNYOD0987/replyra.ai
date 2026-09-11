import { readFile } from "node:fs/promises"
import path from "node:path"
import { SITE_URL } from "@/lib/seo"

/**
 * Общее для картинок-превью ссылок: цвета «Мессенджера» и шрифт сайта.
 *
 * Превью — первое, что видит человек, которому скинули ссылку в Telegram.
 * Раньше там был прежний дизайн (кремовый фон, оранжевая точка, Manrope) и
 * адрес replyra.ai, который нам не принадлежит, — ссылка обещала один сайт,
 * а открывала другой.
 */
// Тёмная палитра (11.09.2026): главная всегда тёмная, и превью должно
// обещать ту же страницу, что откроется. Значения — токены .dark из
// globals.css; полупрозрачные рамки и подложки сведены к непрозрачным
// цветам поверх карточки, Satori с alpha работает хуже.
export const OG = {
  bg: "#0e110f",
  fg: "#eef1ec",
  muted: "#a1aaa3",
  line: "#2b302c",
  card: "#161a17",
  brand: "#e8b14c",
  brandFg: "#1c1305",
  link: "#6fd6a1",
  onlineSoft: "#1d3427",
} as const

/** Адрес сайта без протокола — ровно тот, что откроется по ссылке. */
export const OG_HOST = new URL(SITE_URL).host

export async function ogFonts() {
  const dir = path.join(process.cwd(), "src/lib/og")
  const [medium, extra] = await Promise.all([
    readFile(path.join(dir, "Onest-Medium.ttf")),
    readFile(path.join(dir, "Onest-ExtraBold.ttf")),
  ])
  return [
    { name: "Onest", data: medium, weight: 500 as const, style: "normal" as const },
    { name: "Onest", data: extra, weight: 800 as const, style: "normal" as const },
  ]
}
