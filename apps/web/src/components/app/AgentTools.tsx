"use client"

import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { Agent } from "@replyra/db/schema"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useState } from "react"

/**
 * Пользовательские инструменты агента — HTTP-вебхуки.
 *
 * Владелец описывает внешний эндпоинт, и модель сама решает, когда его звать:
 * сверить остатки в Google Таблице, записать бронь в свою CRM, проверить
 * статус заказа. Показывается только в карточке существующего агента —
 * привязывать инструменты к ещё не созданному не к чему.
 */

type AgentTool = {
  id: string
  name: string
  description: string
  method: string
  url: string
  headersJson: string | null
  parametersJson: string | null
  enabled: boolean
}

/** Ошибки сервера → понятные подписи. Остальное — «попробуйте ещё раз». */
function serverError(code: string | undefined, t: ReturnType<typeof useTranslations<"agents">>) {
  switch (code) {
    case "invalid_name":
      return t("tools.errors.name")
    case "invalid_description":
      return t("tools.errors.description")
    case "invalid_url":
      return t("tools.errors.url")
    case "invalid_method":
      return t("tools.errors.method")
    case "invalid_headersJson":
      return t("tools.errors.headers")
    case "invalid_parametersJson":
      return t("tools.errors.parameters")
    case "duplicate_name":
      return t("tools.errors.duplicate")
    case "tool_limit_reached":
      return t("tools.errors.limit")
    default:
      return t("tools.errors.generic")
  }
}

type FormState = {
  name: string
  description: string
  method: "POST" | "GET"
  url: string
  headersJson: string
  parametersJson: string
}

const EMPTY_FORM: FormState = {
  name: "",
  description: "",
  method: "POST",
  url: "",
  headersJson: "",
  parametersJson: "",
}

const inputClass =
  "w-full h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25"

export default function AgentTools({ agent }: { agent: Agent }) {
  const t = useTranslations("agents")
  const [tools, setTools] = useState<AgentTool[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    try {
      const { data, error: reqError } = await api.agents({ id: agent.id }).tools.get()
      if (reqError || !data) {
        setError(t("tools.errors.load"))
        return
      }
      setTools(data.tools as AgentTool[])
    } catch {
      setError(t("tools.errors.load"))
    } finally {
      setLoading(false)
    }
  }, [agent.id, t])

  useEffect(() => {
    void load()
  }, [load])

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError("")
    try {
      const { error: reqError } = await api.agents({ id: agent.id }).tools.post({
        name: form.name.trim(),
        description: form.description.trim(),
        method: form.method,
        url: form.url.trim(),
        headersJson: form.headersJson.trim() || null,
        parametersJson: form.parametersJson.trim() || null,
      })
      const val = (reqError as { value?: { error?: string } } | undefined)?.value
      if (reqError) {
        setError(serverError(val?.error, t))
        setSaving(false)
        return
      }
      setForm(EMPTY_FORM)
      setShowForm(false)
      await load()
    } catch {
      setError(t("tools.errors.generic"))
    } finally {
      setSaving(false)
    }
  }

  async function toggle(tool: AgentTool) {
    setTools((prev) => prev.map((x) => (x.id === tool.id ? { ...x, enabled: !x.enabled } : x)))
    const { error: reqError } = await api
      .agents({ id: agent.id })
      .tools({ toolId: tool.id })
      .patch({ enabled: !tool.enabled })
    if (reqError) {
      setError(t("tools.errors.generic"))
      void load()
    }
  }

  async function remove(tool: AgentTool) {
    if (!window.confirm(t("tools.confirmDelete", { name: tool.name }))) return
    setTools((prev) => prev.filter((x) => x.id !== tool.id))
    const { error: reqError } = await api
      .agents({ id: agent.id })
      .tools({ toolId: tool.id })
      .delete()
    if (reqError) {
      setError(t("tools.errors.generic"))
      void load()
    }
  }

  return (
    <section className="rounded-2xl border bg-card shadow-xs p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("tools.title")}</h2>
          <p className="mt-1 text-[15px] leading-normal text-foreground/75">{t("tools.hint")}</p>
        </div>
        {!showForm && (
          <Button type="button" variant="outline" onClick={() => setShowForm(true)}>
            <Plus className="size-4" aria-hidden /> {t("tools.add")}
          </Button>
        )}
      </div>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
          <Loader2 className="size-4 animate-spin" /> {t("tools.loading")}
        </p>
      ) : tools.length === 0 && !showForm ? (
        <p className="text-[15px] leading-normal text-muted-foreground">{t("tools.empty")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {tools.map((tool) => (
            <li key={tool.id} className="flex items-start justify-between gap-4 py-3 first:pt-0">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[15px] font-bold">
                  <code className="rounded-md bg-secondary px-1.5 py-0.5 text-[13px] font-bold">
                    {tool.name}
                  </code>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-bold",
                      tool.enabled
                        ? "bg-online-soft text-link"
                        : "bg-secondary text-muted-foreground",
                    )}
                  >
                    {tool.enabled ? t("tools.on") : t("tools.off")}
                  </span>
                </p>
                <p className="mt-1 text-[13px] leading-snug text-foreground/80">
                  {tool.description}
                </p>
                <p className="mt-1 truncate text-[13px] text-muted-foreground">
                  {tool.method} {tool.url}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void toggle(tool)}
                  disabled={saving}
                >
                  {tool.enabled ? t("tools.disable") : t("tools.enable")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void remove(tool)}
                  aria-label={t("tools.delete")}
                >
                  <Trash2 className="size-4 text-destructive" aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {showForm && (
        <form onSubmit={create} className="space-y-4 rounded-2xl border bg-accent/20 p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 block">
              <span className="text-[13px] font-semibold text-foreground/80">
                {t("tools.fields.name")}
              </span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="check_appointment"
                pattern="[A-Za-z0-9_-]{1,64}"
                title={t("tools.namePattern")}
                required
                className={inputClass}
              />
            </label>
            <label className="space-y-1.5 block">
              <span className="text-[13px] font-semibold text-foreground/80">
                {t("tools.fields.method")}
              </span>
              <select
                value={form.method}
                onChange={(e) =>
                  setForm({ ...form, method: e.target.value as FormState["method"] })
                }
                className={inputClass}
              >
                <option value="POST">POST</option>
                <option value="GET">GET</option>
              </select>
            </label>
          </div>

          <label className="space-y-1.5 block">
            <span className="text-[13px] font-semibold text-foreground/80">
              {t("tools.fields.url")}
            </span>
            <input
              type="url"
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              placeholder="https://api.example.uz/orders"
              required
              className={inputClass}
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-[13px] font-semibold text-foreground/80">
              {t("tools.fields.description")}
            </span>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder={t("tools.descriptionPlaceholder")}
              required
              minLength={3}
              maxLength={1000}
              className="w-full resize-none rounded-[14px] border border-input bg-card px-4 py-3 text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25"
            />
            <span className="text-xs text-muted-foreground">{t("tools.descriptionHint")}</span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 block">
              <span className="text-[13px] font-semibold text-foreground/80">
                {t("tools.fields.headers")}
              </span>
              <textarea
                rows={3}
                value={form.headersJson}
                onChange={(e) => setForm({ ...form, headersJson: e.target.value })}
                placeholder='{"Authorization": "Bearer …"}'
                className="w-full resize-none rounded-[14px] border border-input bg-card px-4 py-3 font-mono text-[13px] text-foreground placeholder:text-muted-foreground outline-none focus:border-foreground focus:ring-[3px] focus:ring-ring/25"
              />
            </label>
            <label className="space-y-1.5 block">
              <span className="text-[13px] font-semibold text-foreground/80">
                {t("tools.fields.parameters")}
              </span>
              <textarea
                rows={3}
                value={form.parametersJson}
                onChange={(e) => setForm({ ...form, parametersJson: e.target.value })}
                placeholder='{"type":"object","properties":{"order_id":{"type":"string"}}}'
                className="w-full resize-none rounded-[14px] border border-input bg-card px-4 py-3 font-mono text-[13px] text-foreground placeholder:text-muted-foreground outline-none focus:border-foreground focus:ring-[3px] focus:ring-ring/25"
              />
            </label>
          </div>
          <p className="text-xs leading-snug text-muted-foreground">{t("tools.hintAdvanced")}</p>

          {error && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setShowForm(false)
                setForm(EMPTY_FORM)
                setError("")
              }}
            >
              {t("tools.cancel")}
            </Button>
            <Button type="submit" disabled={saving} aria-busy={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : t("tools.save")}
            </Button>
          </div>
        </form>
      )}

      {error && !showForm && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}
    </section>
  )
}
