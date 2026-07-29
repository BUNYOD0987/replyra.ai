import fs from "node:fs"
import path from "node:path"
import matter from "gray-matter"

const LEGAL_DIR = path.join(process.cwd(), "content", "legal")

export type LegalDoc = "privacy" | "terms" | "data-deletion"

export function getLegal(doc: LegalDoc, locale: string): { updated: string; content: string } {
  const tryFile = path.join(LEGAL_DIR, `${doc}.${locale}.mdx`)
  const file = fs.existsSync(tryFile) ? tryFile : path.join(LEGAL_DIR, `${doc}.ru.mdx`)
  const { data, content } = matter(fs.readFileSync(file, "utf8"))
  return { updated: data.updated as string, content }
}
