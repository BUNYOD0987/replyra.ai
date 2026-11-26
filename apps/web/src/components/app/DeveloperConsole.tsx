"use client"

import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Check, Copy, KeyRound, Loader2, Plus, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useState } from "react"

/**
 * Кабинет Developer API: ключи, расход токенов и подсказка для быстрого
 * старта интегратора. Ключ показывается один раз при создании — дальше
 * сервер хранит только хэш, и «показать ещё раз» честно невозможно.
 */

type ApiKeyRow = {
  id: string
  name: string
  keyPrefix: string
  lastUsedAt: Date | string | null
  revokedAt: Date | string | null
  createdAt: Date | string
}

type KeysPayload = {
  keys: ApiKeyRow[]
  usage: {
    tokens: number
    quota: number
    periodEnd: Date | string | null
    plan: string
  }
}

const inputClass =
  "w-full h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25"

function fmtNum(n: number) {
  return new Intl.NumberFormat("en-US").format(n)
}

export default function DeveloperConsole() {
  const t = useTranslations("developersB")
  const [data, setData] = useState<KeysPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [name, setName] = useState("")
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState("")
  // Полный ключ хранится только здесь, в памяти вкладки: не в state страницы
  // после перезагрузки его взять неоткуда — так и задумано.
  const [freshKey, setFreshKey] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    try {
      const { data: d, error: reqError } = await api.developer.keys.get()
      if (reqError || !d) {
        setLoadError(true)
        return
      }
      setData(d as KeysPayload)
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function createKey(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!name.trim()) return
    setCreating(true)
    setError("")
    try {
      const res = await api.developer.keys.post({ name: name.trim() })
      const body = res.data as { key?: string; error?: string } | undefined
      if (res.error || !body?.key) {
        setError(body?.error === "key_limit_reached" ? t("errors.limit") : t("errors.create"))
        setCreating(false)
        return
      }
      setFreshKey(body.key)
      setName("")
      await load()
    } catch {
      setError(t("errors.create"))
    } finally {
      setCreating(false)
    }
  }

  async function revoke(key: ApiKeyRow) {
    if (!window.confirm(t("confirmRevoke", { name: key.name }))) return
    setData((prev) =>
      prev
        ? {
            ...prev,
            keys: prev.keys.map((k) =>
              k.id === key.id ? { ...k, revokedAt: new Date().toISOString() } : k,
            ),
          }
        : prev,
    )
    const { error: reqError } = await api.developer.keys({ id: key.id }).delete()
    if (reqError) {
      setError(t("errors.revoke"))
      void load()
    }
  }

  function copyKey() {
    if (!freshKey) return
    void navigator.clipboard.writeText(freshKey)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const quota = data?.usage.quota ?? 0
  const tokens = data?.usage.tokens ?? 0
  const pct = quota > 0 ? Math.min(100, Math.round((tokens / quota) * 100)) : 0

  return (
    <div className="space-y-5">
      {/* Быстрый старт: скопировать и работает */}
      <section className="rounded-2xl border bg-card shadow-xs p-6 space-y-3">
        <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("quickStart.title")}</h2>
        <p className="text-[15px] leading-normal text-foreground/75">{t("quickStart.hint")}</p>
        <pre className="overflow-x-auto rounded-xl bg-secondary/60 p-4 font-mono text-[13px] leading-relaxed text-foreground">
          {`curl https://api.replyra.flexart.app/api/v1/chat/completions \\
  -H "Authorization: Bearer rra_ВАШ_КЛЮЧ" \\
  -H "Content-Type: application/json" \\
  -d '{ "model": "replyra-1",
        "messages": [{"role": "user", "content": "Salom!"}] }'`}
        </pre>
        <ul className="flex flex-col gap-1.5 text-[13px] text-foreground/80">
          <li>
            <b>base_url:</b> https://api.replyra.flexart.app/api/v1/v1 — совместимо с официальным
            OpenAI SDK (openai-python, openai-node), потоковые ответы поддерживаются.
          </li>
          <li>
            <b>{t("quickStart.models")}:</b> replyra-1 ({t("quickStart.modelPlan")}), replyra-1-pro
            ({t("quickStart.modelPro")}).
          </li>
        </ul>
      </section>

      {/* Расход токенов */}
      <section className="rounded-2xl border bg-card shadow-xs p-6 space-y-2">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("usage.title")}</h2>
          <span className="text-sm text-muted-foreground">
            {data && quota > 0
              ? t("usage.of", { used: fmtNum(tokens), quota: fmtNum(quota) })
              : data && quota === 0
                ? t("usage.unavailable")
                : null}
          </span>
        </div>
        {data && quota > 0 && (
          <>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className={cn("h-full rounded-full", pct >= 100 ? "bg-destructive" : "bg-link")}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-[13px] text-muted-foreground">{t("usage.resets")}</p>
          </>
        )}
      </section>

      {/* Ключи */}
      <section className="rounded-2xl border bg-card shadow-xs p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("keys.title")}</h2>
            <p className="mt-1 text-[15px] leading-normal text-foreground/75">{t("keys.hint")}</p>
          </div>
        </div>

        {loading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="size-4 animate-spin" /> {t("keys.loading")}
          </p>
        ) : loadError ? (
          <p className="text-[15px] text-destructive">{t("errors.load")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {(data?.keys ?? []).map((key) => (
              <li key={key.id} className="flex items-center justify-between gap-4 py-3 first:pt-0">
                <div className="min-w-0">
                  <p
                    className={cn(
                      "text-[15px] font-bold",
                      key.revokedAt && "text-muted-foreground line-through",
                    )}
                  >
                    {key.name}
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    <code className="rounded bg-secondary px-1.5 py-0.5 font-bold">
                      {key.keyPrefix}…
                    </code>{" "}
                    ·{" "}
                    {key.revokedAt
                      ? t("keys.revoked")
                      : key.lastUsedAt
                        ? t("keys.lastUsed", {
                            date: new Date(key.lastUsedAt).toLocaleDateString(),
                          })
                        : t("keys.neverUsed")}
                  </p>
                </div>
                {!key.revokedAt && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void revoke(key)}
                    aria-label={t("keys.revoke")}
                  >
                    <Trash2 className="size-4 text-destructive" aria-hidden />
                  </Button>
                )}
              </li>
            ))}
            {(data?.keys ?? []).length === 0 && (
              <li className="py-2 text-[15px] text-muted-foreground">{t("keys.empty")}</li>
            )}
          </ul>
        )}

        <form onSubmit={createKey} className="flex flex-wrap items-center gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("keys.namePlaceholder")}
            maxLength={100}
            required
            className={cn(inputClass, "flex-1 basis-64")}
          />
          <Button type="submit" disabled={creating} aria-busy={creating}>
            {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            {t("keys.create")}
          </Button>
        </form>

        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {freshKey && (
          <div
            className="rounded-2xl border border-warning/40 bg-warning/10 p-4 space-y-2"
            aria-live="polite"
          >
            <p className="flex items-center gap-2 text-[15px] font-bold">
              <KeyRound className="size-4" /> {t("keys.created")}
            </p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-card px-3 py-2 font-mono text-[13px]">
                {freshKey}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={copyKey}>
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {copied ? t("keys.copied") : t("keys.copy")}
              </Button>
            </div>
            <p className="text-[13px] leading-snug text-foreground/80">{t("keys.createdHint")}</p>
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={() => setFreshKey(null)}>
                {t("keys.done")}
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* MCP — управление из Claude / ChatGPT / Cursor */}
      <section className="rounded-2xl border bg-card shadow-xs p-6 space-y-3">
        <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("mcp.title")}</h2>
        <p className="text-[15px] leading-normal text-foreground/75">{t("mcp.hint")}</p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-secondary/60 px-3 py-2 font-mono text-[13px]">
            https://api.replyra.flexart.app/mcp
          </code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              void navigator.clipboard.writeText("https://api.replyra.flexart.app/mcp")
            }
          >
            <Copy className="size-4" />
          </Button>
        </div>
        <ul className="flex flex-col gap-1.5 text-[13px] text-foreground/80">
          <li>
            <b>Claude:</b> Settings → Connectors → Add custom connector → вставить адрес, ключ rra_…
            — тот же, что для API.
          </li>
          <li>
            <b>Cursor:</b> Settings → MCP → Add server (URL + ключ).
          </li>
          <li>
            <b>ChatGPT:</b> Connectors (Developer Mode) → тот же адрес и ключ.
          </li>
        </ul>
        <p className="text-[13px] text-muted-foreground">{t("mcp.tools")}</p>
      </section>
    </div>
  )
}
