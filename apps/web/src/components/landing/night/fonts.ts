import { Golos_Text, Unbounded } from "next/font/google"

/* Шрифты «Одной ночи» — общий модуль для лендинга и страниц входа.
 * next/font сам хостит сабсеты (латиница + кириллица), внешних запросов нет. */
export const nightDisplayFont = Unbounded({
  subsets: ["latin", "cyrillic"],
  weight: ["500", "800"],
  variable: "--font-display-night",
  display: "swap",
})

export const nightBodyFont = Golos_Text({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "600"],
  variable: "--font-body-night",
  display: "swap",
})

export const nightFontClass = `${nightDisplayFont.variable} ${nightBodyFont.variable}`
