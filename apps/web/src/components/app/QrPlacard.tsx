"use client"

import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { Printer } from "lucide-react"
import { useTranslations } from "next-intl"
import qrcode from "qrcode-generator"
import { useEffect, useMemo, useState } from "react"

type Bot = { id: string; botUsername: string | null; status: string }

/** Параметр deep-link таблички — тот же, что ждёт воркер (qr-placard.ts). */
const QR_START_PAYLOAD = "qr"

/**
 * QR-код как набор квадратов SVG. Не картинка и не innerHTML: так он печатается
 * без размытия на любом размере и не требует послаблений в CSP.
 */
function QrSvg({ value, className }: { value: string; className?: string }) {
  const cells = useMemo(() => {
    // Уровень Q: табличка стоит на стойке, её царапают и заливают — код должен
    // читаться и с повреждённым углом.
    const qr = qrcode(0, "Q")
    qr.addData(value)
    qr.make()
    const n = qr.getModuleCount()
    const dark: string[] = []
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) dark.push(`M${c} ${r}h1v1h-1z`)
      }
    }
    return { n, path: dark.join("") }
  }, [value])
  // Поле в 4 модуля вокруг кода — без него часть сканеров его не находит.
  const quiet = 4
  const size = cells.n + quiet * 2
  return (
    <svg
      viewBox={`${-quiet} ${-quiet} ${size} ${size}`}
      className={className}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR"
    >
      <rect x={-quiet} y={-quiet} width={size} height={size} fill="#fff" />
      <path d={cells.path} fill="#000" />
    </svg>
  )
}

/**
 * Табличка для стойки: гость сканирует код и попадает в бота заведения.
 * Текст на табличке — сразу на узбекском и русском и не зависит от языка
 * кабинета: её читает гость, а не владелец.
 */
export default function QrPlacard({ initialBotId }: { initialBotId?: string }) {
  const t = useTranslations("qrPlacard")
  const tc = useTranslations("common")
  const [bots, setBots] = useState<Bot[]>([])
  const [botId, setBotId] = useState(initialBotId ?? "")
  const [name, setName] = useState("")
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading")

  function load() {
    setLoadState("loading")
    api.telegram.bots
      .get()
      .then(({ data }) => {
        if (!data) return setLoadState("failed")
        // Табличка ведёт в бота по username — без него ссылку не собрать.
        const usable = (data as Bot[]).filter((b) => b.botUsername)
        setBots(usable)
        setBotId((cur) => (usable.some((b) => b.id === cur) ? cur : (usable[0]?.id ?? "")))
        setLoadState("ready")
      })
      .catch(() => setLoadState("failed"))
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    load()
  }, [])

  const bot = bots.find((b) => b.id === botId)

  if (loadState === "failed") {
    return (
      <p
        role="alert"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
      >
        {tc("loadError")}
        <button type="button" onClick={load} className="font-medium text-link hover:underline">
          {tc("retry")}
        </button>
      </p>
    )
  }
  if (loadState === "loading") return null
  if (!bot?.botUsername) {
    return (
      <p className="flex flex-wrap items-center gap-1.5 rounded-2xl border bg-card px-5 py-4 text-sm text-muted-foreground">
        {t("noBots")}
        <Link href="/app/integrations" className="font-medium text-link hover:underline">
          {t("noBotsCta")}
        </Link>
      </p>
    )
  }

  const username = bot.botUsername
  const url = `https://t.me/${username}?start=${QR_START_PAYLOAD}`
  const field =
    "h-12 w-full rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25"

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5 rounded-[20px] border bg-card p-5 sm:p-6 print:hidden">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-bold text-foreground">{t("nameLabel")}</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("namePh")}
            maxLength={40}
            className={field}
          />
        </label>
        {bots.length > 1 && (
          <label className="flex flex-col gap-2">
            <span className="text-sm font-bold text-foreground">{t("botLabel")}</span>
            <select
              value={botId}
              onChange={(e) => setBotId(e.target.value)}
              className={`${field} cursor-pointer`}
            >
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  @{b.botUsername}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button size="lg" onClick={() => window.print()}>
          <Printer className="size-[18px]" />
          {t("print")}
        </Button>
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-normal text-foreground/80">
          <li>{t("how1")}</li>
          <li>{t("how2")}</li>
          <li>{t("how3")}</li>
        </ol>
        <p className="text-[13px] text-muted-foreground">{t("printHint")}</p>
      </div>

      {/* Сама табличка: белый лист A5 — на экране как превью, на печати один. */}
      <div className="flex justify-center print:block">
        <div className="qr-sheet [container-type:inline-size] flex aspect-[148/210] w-full max-w-[26rem] flex-col items-center rounded-[18px] bg-white px-[7%] py-[8%] text-center text-black shadow-[0_18px_60px_-20px_rgba(0,0,0,0.55)]">
          <div className="text-[7.6cqw] leading-tight font-extrabold tracking-[-0.02em]">
            {name.trim() || `@${username}`}
          </div>
          <div className="mt-[6%] w-[78%] rounded-[14px] border-[3px] border-black p-[3%]">
            <QrSvg value={url} className="block h-auto w-full" />
          </div>
          <div className="mt-[6%] flex flex-col gap-[0.35em]">
            <div
              lang="uz"
              className="text-[6.8cqw] leading-tight font-extrabold tracking-[-0.015em]"
            >
              Savol, taklif yoki shikoyat?
            </div>
            <div lang="uz" className="text-[4.5cqw] leading-snug">
              Skanerlang — Telegramda darhol javob beramiz
            </div>
          </div>
          <div className="mt-[4%] flex flex-col gap-[0.35em]">
            <div
              lang="ru"
              className="text-[6.8cqw] leading-tight font-extrabold tracking-[-0.015em]"
            >
              Вопрос, отзыв или жалоба?
            </div>
            <div lang="ru" className="text-[4.5cqw] leading-snug">
              Отсканируйте — сразу ответим в Telegram
            </div>
          </div>
          <div className="mt-auto pt-[5%] font-mono text-[3.8cqw] text-black/60">
            t.me/{username}
          </div>
        </div>
      </div>
    </div>
  )
}
