"use client"

import FormField from "@/components/app/FormField"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import {
  REPLY_TEMPLATE_LIMIT,
  REPLY_TEMPLATE_TEXT_MAX,
  REPLY_TEMPLATE_TITLE_MAX,
  type ReplyTemplate,
  templatePreview,
} from "@/lib/reply-templates"
import { BookmarkPlus, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useRef, useState } from "react"

/** Что открыто в окне: список, форма нового шаблона или правка существующего. */
type View = { mode: "list" } | { mode: "form"; id: string | null; title: string; text: string }

/**
 * Шаблоны ответов оператора: кнопка у поля ответа и окно со списком.
 *
 * Владелец отвечает клиенту сам редко, но одними и теми же словами: адрес,
 * часы, реквизиты, «сейчас уточню». Нажал шаблон — текст в поле ответа, окно
 * закрылось; отправляет он по-прежнему сам, прочитав, что уходит клиенту.
 *
 * Список грузится при первом открытии окна, а не вместе со страницей:
 * большинство заходов в «Диалоги» — прочитать, а не ответить.
 */
export default function ReplyTemplates({
  draft,
  disabled = false,
  onPick,
  onPicked,
}: {
  /** Текст в поле ответа: из него удобно сделать новый шаблон. */
  draft: string
  disabled?: boolean
  onPick: (text: string) => void
  /** Окно закрылось после выбора шаблона — пора вернуть курсор в поле ответа. */
  onPicked?: () => void
}) {
  const t = useTranslations("conversationsB.templates")
  const tc = useTranslations("common")
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<ReplyTemplate[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [view, setView] = useState<View>({ mode: "list" })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  /** Шаблон, удаление которого ждёт второго нажатия. */
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  /** Окно закрывается выбором шаблона, а не крестиком. */
  const picked = useRef(false)

  async function load() {
    setLoadFailed(false)
    try {
      const { data, error: reqError } = await api["reply-templates"].get()
      if (reqError || !data || !("templates" in data)) {
        setLoadFailed(true)
        return
      }
      setItems(data.templates.map((x) => ({ id: x.id, title: x.title, text: x.text })))
    } catch {
      setLoadFailed(true)
    }
  }

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (!next) return
    setView({ mode: "list" })
    setError("")
    setConfirmDelete(null)
    if (items === null) void load()
  }

  function pick(text: string) {
    picked.current = true
    onPick(text)
    setOpen(false)
  }

  function startNew() {
    setError("")
    // Набранный ответ — готовая заготовка: чаще всего шаблон и рождается из
    // текста, который только что написали в третий раз.
    setView({
      mode: "form",
      id: null,
      title: "",
      text: draft.trim().slice(0, REPLY_TEMPLATE_TEXT_MAX),
    })
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    // Окно нарисовано порталом вне формы ответа, но для React оно её потомок:
    // без этой строки «Сохранить» всплывало в форму ответа, и набранный текст
    // уходил клиенту в момент сохранения шаблона. Поймано прогоном в браузере.
    e.stopPropagation()
    if (view.mode !== "form" || saving) return
    const body = { title: view.title, text: view.text }
    setSaving(true)
    setError("")
    try {
      const { data, error: reqError } = view.id
        ? await api["reply-templates"]({ id: view.id }).put(body)
        : await api["reply-templates"].post(body)
      if (reqError || !data || !("id" in data)) {
        const code = (reqError as { value?: { error?: string } } | null)?.value?.error
        setError(
          code === "template_limit"
            ? t("errLimit", { limit: REPLY_TEMPLATE_LIMIT })
            : code === "invalid_title"
              ? t("errTitle")
              : code === "invalid_text"
                ? t("errText")
                : t("errSave"),
        )
        return
      }
      const saved = { id: data.id, title: data.title, text: data.text }
      setItems((cur) => {
        const list = cur ?? []
        return list.some((x) => x.id === saved.id)
          ? list.map((x) => (x.id === saved.id ? saved : x))
          : [...list, saved]
      })
      setView({ mode: "list" })
    } catch {
      setError(t("errSave"))
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: string) {
    setError("")
    try {
      const { error: reqError } = await api["reply-templates"]({ id }).delete()
      // 404 — шаблон уже удалён в другой вкладке: для списка итог тот же.
      if (reqError && Number(reqError.status) !== 404) {
        setError(t("errDelete"))
        return
      }
      setItems((cur) => (cur ?? []).filter((x) => x.id !== id))
    } catch {
      setError(t("errDelete"))
    } finally {
      setConfirmDelete(null)
    }
  }

  const atLimit = (items?.length ?? 0) >= REPLY_TEMPLATE_LIMIT

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-12 shrink-0 px-3.5"
        disabled={disabled}
        onClick={() => onOpenChange(true)}
        aria-label={t("open")}
        title={t("open")}
      >
        <BookmarkPlus className="size-[18px]" aria-hidden />
        <span className="hidden lg:inline">{t("button")}</span>
      </Button>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          closeLabel={tc("close")}
          // Закрытое окно возвращает фокус кнопке, которая его открыла. После
          // выбора шаблона нужнее поле ответа: текст вставлен, его дописывают.
          onCloseAutoFocus={(e) => {
            if (!picked.current) return
            picked.current = false
            e.preventDefault()
            onPicked?.()
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {view.mode === "list" ? t("title") : view.id ? t("editTitle") : t("newTitle")}
            </DialogTitle>
            <DialogDescription>
              {view.mode === "list" ? t("desc") : t("formDesc")}
            </DialogDescription>
          </DialogHeader>

          {view.mode === "form" ? (
            <form onSubmit={save} className="flex min-w-0 flex-col gap-4">
              <FormField
                name="reply-template-title"
                label={t("fieldTitle")}
                placeholder={t("fieldTitlePh")}
                value={view.title}
                onChange={(e) => setView({ ...view, title: e.target.value })}
                maxLength={REPLY_TEMPLATE_TITLE_MAX}
                required
                autoFocus
              />
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="reply-template-text"
                  className="block text-[13px] font-semibold text-foreground/80"
                >
                  {t("fieldText")}
                </label>
                <Textarea
                  id="reply-template-text"
                  value={view.text}
                  onChange={(e) => setView({ ...view, text: e.target.value })}
                  maxLength={REPLY_TEMPLATE_TEXT_MAX}
                  placeholder={t("fieldTextPh")}
                  required
                  className="max-h-60 min-h-28"
                />
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setError("")
                    setView({ mode: "list" })
                  }}
                  disabled={saving}
                >
                  {tc("cancel")}
                </Button>
                <Button
                  type="submit"
                  disabled={saving || !view.title.trim() || !view.text.trim()}
                  aria-busy={saving}
                >
                  {saving ? <Loader2 className="animate-spin" aria-hidden /> : tc("save")}
                </Button>
              </div>
            </form>
          ) : (
            // min-w-0: окно — сетка, и без него строка с длинным текстом
            // шаблона растягивала список шире окна — кнопки «Изменить» и
            // «Удалить» уезжали за край (на телефоне — за экран).
            <div className="flex min-w-0 flex-col gap-3">
              {items === null && !loadFailed && (
                <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  {tc("loading")}
                </p>
              )}
              {loadFailed && (
                <div role="alert" className="flex flex-wrap items-center gap-3 py-3">
                  <p className="min-w-0 flex-1 text-[15px]">{tc("loadError")}</p>
                  <Button type="button" variant="outline" onClick={() => void load()}>
                    {tc("retry")}
                  </Button>
                </div>
              )}
              {items !== null && items.length === 0 && (
                <p className="py-2 text-[15px] leading-normal text-foreground/75">{t("empty")}</p>
              )}
              {items !== null && items.length > 0 && (
                <ul className="-mx-2 flex max-h-[min(22rem,50dvh)] flex-col overflow-y-auto">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center gap-1 rounded-2xl px-2 transition-colors hover:bg-foreground/[0.04]"
                    >
                      <button
                        type="button"
                        onClick={() => pick(item.text)}
                        className="flex min-w-0 flex-1 flex-col gap-0.5 py-2.5 text-left"
                      >
                        <span className="truncate text-[15px] font-bold text-foreground">
                          {item.title}
                        </span>
                        <span className="truncate text-[13px] text-muted-foreground">
                          {templatePreview(item.text)}
                        </span>
                      </button>
                      {confirmDelete === item.id ? (
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={() => void remove(item.id)}
                        >
                          {t("confirmDelete")}
                        </Button>
                      ) : (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-10"
                            aria-label={t("edit", { title: item.title })}
                            title={t("edit", { title: item.title })}
                            onClick={() => {
                              setError("")
                              setView({ mode: "form", ...item })
                            }}
                          >
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-10"
                            aria-label={t("delete", { title: item.title })}
                            title={t("delete", { title: item.title })}
                            onClick={() => setConfirmDelete(item.id)}
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              {items !== null && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {t("count", { n: items.length, limit: REPLY_TEMPLATE_LIMIT })}
                  </span>
                  <Button type="button" onClick={startNew} disabled={atLimit}>
                    <Plus aria-hidden />
                    {t("add")}
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
