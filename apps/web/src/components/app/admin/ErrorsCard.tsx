"use client"

import { cn } from "@/lib/utils"
import { useFormatter, useTranslations } from "next-intl"
import { useCallback, useEffect, useState } from "react"
import type { PlatformErr } from "./admin-types"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

/** Страница журнала. Сотня записей разом растягивала консоль на ~10 000 px. */
const PAGE = 20

/**
 * Ошибки платформы — API и воркеры, вместе со стеками. Сам грузит себя
 * постранично (`/admin/errors?limit&offset`), как карточки очередей: список
 * ошибок не должен ни задерживать, ни ронять остальную консоль.
 */
export default function ErrorsCard() {
  const t = useTranslations("adminB")
  const tc = useTranslations("common")
  const format = useFormatter()
  const [items, setItems] = useState<PlatformErr[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  // Смещение следующей страницы — по тому, сколько отдал сервер, а не по длине
  // списка: после отброса дублей длина могла не вырасти, и «Показать ещё»
  // запрашивало бы одну и ту же страницу бесконечно.
  const [nextOffset, setNextOffset] = useState(0)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  const loadPage = useCallback(async (offset: number) => {
    setLoading(true)
    setFailed(false)
    try {
      const res = await fetch(`${API}/admin/errors?limit=${PAGE}&offset=${offset}`, {
        credentials: "include",
      })
      if (!res.ok) throw new Error(String(res.status))
      const page = (await res.json()) as PlatformErr[]
      // Между страницами могли прийти новые ошибки и сдвинуть смещение —
      // тогда часть записей придёт второй раз. Дубли отбрасываем по id.
      setItems((prev) => {
        const base = offset === 0 ? [] : (prev ?? [])
        const seen = new Set(base.map((e) => e.id))
        return [...base, ...page.filter((e) => !seen.has(e.id))]
      })
      setNextOffset(offset + page.length)
      setHasMore(page.length === PAGE)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadPage(0)
  }, [loadPage])

  // Дата и время в поясе кабинета (Asia/Tashkent из провайдера): по одной дате
  // не понять, упало ли это до выкатки или после.
  const when = (iso: string) => {
    const d = new Date(iso)
    return Number.isNaN(d.getTime())
      ? "—"
      : format.dateTime(d, {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
  }

  return (
    <div className="rounded-[20px] border bg-card">
      <div className="border-b px-6 py-4">
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
          {t("errorsTitle")}
        </h2>
      </div>
      {items === null ? (
        <p className="px-6 py-8 text-center text-sm text-muted-foreground">
          {failed ? tc("loadError") : "…"}
        </p>
      ) : items.length === 0 ? (
        <p className="px-6 py-8 text-center text-sm text-success">{t("errorsEmpty")}</p>
      ) : (
        <>
          <ul className="divide-y">
            {items.map((e) => (
              <li key={e.id} className="px-6 py-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="w-36 shrink-0 tabular-nums text-xs text-muted-foreground">
                    {when(e.createdAt)}
                  </span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[11px] font-semibold",
                      e.source === "api"
                        ? "bg-destructive/10 text-destructive"
                        : "bg-primary/10 text-primary",
                    )}
                  >
                    {e.source}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{e.route ?? ""}</span>
                </div>
                {/* Три строки — причина и начало запроса; целиком текст есть в
                    стеке ниже. Старые записи хранят по 500 символов вектора. */}
                <p className="mt-1 line-clamp-3 whitespace-pre-line break-words font-medium text-foreground">
                  {e.message}
                </p>
                {e.stack && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-muted-foreground">
                      {t("errorsStack")}
                    </summary>
                    <pre className="mt-1 max-h-80 overflow-auto rounded-lg bg-accent/60 p-3 text-xs leading-relaxed text-muted-foreground">
                      {e.stack}
                    </pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
          {(hasMore || failed) && (
            <div className="border-t px-6 py-3">
              {failed && <p className="mb-2 text-xs text-destructive">{tc("loadError")}</p>}
              <button
                type="button"
                onClick={() => void loadPage(nextOffset)}
                disabled={loading}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50"
              >
                {loading ? "…" : failed ? tc("retry") : t("errorsMore")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
