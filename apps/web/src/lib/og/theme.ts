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
export const OG = {
  bg: "#f5f6f3",
  fg: "#121613",
  muted: "#5d655f",
  line: "#e1e5df",
  card: "#ffffff",
  brand: "#c9962e",
  brandFg: "#1c1305",
  link: "#1f7a4a",
  onlineSoft: "#dcf1e3",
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
