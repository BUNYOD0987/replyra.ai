import { safeFetch } from "@replyra/shared"
import { extractText, getDocumentProxy } from "unpdf"
import { crawlSite, htmlToText } from "./crawl"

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
    const buf = Buffer.from(blobBase64, "base64")
    const isPdf =
      (meta.mime ?? "").includes("pdf") || (meta.name ?? "").toLowerCase().endsWith(".pdf")
    if (isPdf) return pdfToText(new Uint8Array(buf))
    return buf.toString("utf8")
  }

  return ""
}

async function pdfToText(data: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(data)
  const { text } = await extractText(pdf, { mergePages: true })
  return text
}
