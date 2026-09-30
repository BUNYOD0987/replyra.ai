import { safeFetch } from "@replyra/shared"
import { extractText, getDocumentProxy } from "unpdf"
import { crawlSite, htmlToText } from "./crawl"
import {
  csvToText,
  decodeText,
  decodeWindows1251,
  docxToText,
  isLegacyOffice,
  isZip,
  xlsxToText,
} from "./office"

type SourceMeta = {
  text?: string
  url?: string
  /** Legacy: files used to be written to the API container's local disk. */
  path?: string
  mime?: string
  name?: string
}

/**
 * Resolve raw text for a source.
 *
 * Uploaded files arrive as `blobBase64` on the row rather than a path: the API
 * and this worker are separate containers in production, so a path written by
 * one was never readable by the other and every file upload failed with ENOENT.
 */
export async function extractSourceText(
  type: string,
  meta: SourceMeta,
  blobBase64?: string | null,
): Promise<string> {
  if (type === "text") return meta.text ?? ""

  if (type === "url") {
    // SSRF-safe: validates target resolves to a public IP, re-validates
    // redirects, caps body size.
    const buf = await safeFetch(meta.url ?? "")
    const contentType = (buf as Uint8Array & { contentType?: string }).contentType ?? ""

    // Тип содержимого берём из ответа, а не из суффикса ссылки. Прайс по
    // адресу /price или /download?id=7 — обычное дело, и такой PDF раньше
    // декодировался как UTF-8: в базу знаний попадала бинарная каша, источник
    // получал статус «Готов», а агент отвечал по мусору.
    if (contentType.includes("pdf") || (meta.url ?? "").toLowerCase().endsWith(".pdf")) {
      return pdfToText(buf)
    }

    // Кодировка из заголовка: узбекские и русские сайты на windows-1251 и
    // koi8-r ещё живы, а жёсткий UTF-8 превращал их текст в вопросительные
    // знаки — и это тоже уходило в базу со статусом «Готов».
    const charset = /charset=([\w-]+)/i.exec(contentType)?.[1]?.toLowerCase()
    const decode = (cs?: string) => {
      // Своя таблица: TextDecoder в Bun 1.3.x windows-1251 не знает и молча
      // уходил в UTF-8 — ровно те вопросительные знаки, от которых защищались.
      if (cs === "windows-1251" || cs === "cp1251") return decodeWindows1251(buf)
      try {
        return new TextDecoder(cs || "utf-8").decode(buf)
      } catch {
        return new TextDecoder().decode(buf)
      }
    }
    const html = decode(charset)
    // Если в заголовке кодировки нет, её мог объявить сам документ.
    if (!charset) {
      const metaCharset = /<meta[^>]+charset=["\']?([\w-]+)/i.exec(html.slice(0, 2048))?.[1]
      if (metaCharset && metaCharset.toLowerCase() !== "utf-8") {
        return htmlToText(decode(metaCharset.toLowerCase()))
      }
    }
    return htmlToText(html)
  }

  // A whole website from one link — the fastest path a customer has from
  // signing up to a bot that knows their business.
  if (type === "site") {
    const res = await crawlSite(meta.url ?? "")
    if (res.pages === 0) throw new Error("no_pages_read")
    return res.text
  }

  if (type === "file") {
    if (!blobBase64) throw new Error("file_missing")
    return fileToText(new Uint8Array(Buffer.from(blobBase64, "base64")), meta)
  }

  return ""
}

/**
 * Файл → текст по содержимому, а не только по расширению: прайс «price.xls»,
 * который на деле .xlsx, или PDF без расширения читаются как надо. Раньше всё,
 * что не PDF, декодировалось как UTF-8 — Word и Excel попадали в базу знаний
 * двоичной кашей со статусом «Готов», а агент отвечал по мусору.
 */
export async function fileToText(
  bytes: Uint8Array,
  meta: Pick<SourceMeta, "mime" | "name">,
): Promise<string> {
  const mime = (meta.mime ?? "").toLowerCase()
  const name = (meta.name ?? "").toLowerCase()
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : ""

  const isPdfMagic =
    bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
  if (mime.includes("pdf") || ext === "pdf" || isPdfMagic) return pdfToText(bytes)
  if (isLegacyOffice(bytes)) throw new Error("legacy_office")
  if (isZip(bytes)) {
    if (mime.includes("spreadsheetml") || ext === "xlsx" || ext === "xlsm") return xlsxToText(bytes)
    if (mime.includes("wordprocessingml") || ext === "docx") return docxToText(bytes)
    // Расширение потерялось или соврало — пробуем оба формата по содержимому.
    try {
      return docxToText(bytes)
    } catch {
      return xlsxToText(bytes)
    }
  }
  const text = decodeText(bytes)
  if (mime.includes("csv") || ext === "csv") return csvToText(text)
  return text
}

async function pdfToText(data: Uint8Array): Promise<string> {
  // Любой отказ разбора — «Invalid PDF structure.», пароль, обрезанный файл —
  // означает, что сам файл негоден. Сырое сообщение pdf.js кабинет не узнавал
  // и показывал «попробуйте ещё раз», а повтор ничего не менял.
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>
  try {
    pdf = await getDocumentProxy(data)
  } catch {
    throw new Error("file_unreadable")
  }
  const { text } = await extractText(pdf, { mergePages: true })
  return text
}
