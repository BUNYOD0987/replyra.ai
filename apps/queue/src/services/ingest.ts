import { readFile } from "node:fs/promises";
import { safeFetch } from "@replyra/shared";
import { extractText, getDocumentProxy } from "unpdf";

type SourceMeta = {
  text?: string;
  url?: string;
  path?: string;
  mime?: string;
};

/** Resolve raw text for a source from its meta (text | url | file path). */
export async function extractSourceText(
  type: string,
  meta: SourceMeta,
): Promise<string> {
  if (type === "text") return meta.text ?? "";

  if (type === "url") {
    // SSRF-safe: validates target resolves to a public IP, re-validates
    // redirects, caps body size.
    const buf = await safeFetch(meta.url ?? "");
    if ((meta.url ?? "").toLowerCase().endsWith(".pdf")) return pdfToText(buf);
    // Strip tags for HTML-ish content.
    return new TextDecoder().decode(buf).replace(/<[^>]+>/g, " ");
  }

  if (type === "file") {
    const buf = await readFile(meta.path ?? "");
    if ((meta.mime ?? "").includes("pdf") || (meta.path ?? "").endsWith(".pdf")) {
      return pdfToText(new Uint8Array(buf));
    }
    return buf.toString("utf8");
  }

  return "";
}

async function pdfToText(data: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(data);
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}
