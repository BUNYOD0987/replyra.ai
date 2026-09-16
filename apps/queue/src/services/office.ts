import { strFromU8, unzipSync } from "fflate"

/**
 * Текст из Word (.docx), Excel (.xlsx) и CSV для базы знаний.
 *
 * Прайсы магазинов в Узбекистане живут в Excel (часто — выгрузка из 1С), а
 * условия доставки и FAQ — в Word. База знаний принимала только PDF и TXT, и
 * владелец либо пересохранял файл, либо копировал таблицу руками — а чаще
 * бросал настройку на этом шаге.
 *
 * Строка таблицы превращается в «Товар: Футболка; Цена: 149000; Размер: M» —
 * с подписями столбцов. Фрагмент для поиска тогда сам себя объясняет: на
 * вопрос «сколько стоит футболка» находится строка, где рядом с названием
 * стоит именно цена, а не голые «Футболка | 149000 | M».
 *
 * Оба формата — zip с XML внутри; разбираем сами (fflate + регулярки), без
 * тяжёлых библиотек. Нужен только текст, не вёрстка.
 */

/** Потолок распакованного размера одной части: защита от zip-бомбы. */
const MAX_PART_BYTES = 40 * 1024 * 1024
/** Больше строк прайсу не нужно, а поиск по 50 тысячам фрагментов бесполезен. */
const MAX_ROWS = 20_000
const MAX_COLS = 60

function unzip(buf: Uint8Array, want: (name: string) => boolean): Record<string, string> {
  let tooBig = false
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(buf, {
      filter: (f) => {
        if (!want(f.name)) return false
        if (f.originalSize > MAX_PART_BYTES) {
          tooBig = true
          return false
        }
        return true
      },
    })
  } catch {
    throw new Error("file_unreadable")
  }
  if (tooBig) throw new Error("file_too_complex")
  const out: Record<string, string> = {}
  for (const [name, data] of Object.entries(files)) out[name] = strFromU8(data)
  return out
}

function xmlText(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&amp;/g, "&")
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim()
const isNumberLike = (s: string) => /^[\s\d.,%+\-−$€₽]*$/.test(s) && /\d/.test(s)

/**
 * Таблица → строки текста с подписями столбцов.
 *
 * Заголовок — первая строка, где хотя бы две непустые ячейки и ни одна не
 * похожа на число. Строка-название над таблицей («Прайс на сентябрь») идёт
 * в текст как есть и заголовком не считается.
 */
export function rowsToText(rows: string[][], title?: string): string {
  const grid = rows.map((r) => r.slice(0, MAX_COLS).map(clean)).filter((r) => r.some(Boolean))
  if (grid.length === 0) return ""
  const width = Math.max(...grid.map((r) => r.length))
  const used = Array.from({ length: width }, (_, c) => grid.some((r) => r[c]))
  const table = grid.map((r) => r.filter((_, c) => used[c]))

  let headerAt = -1
  for (let i = 0; i < Math.min(table.length, 6); i++) {
    const filled = table[i].filter(Boolean)
    if (filled.length >= 2 && filled.every((v) => !isNumberLike(v))) {
      headerAt = i
      break
    }
  }

  const lines: string[] = title ? [title] : []
  table.forEach((row, i) => {
    if (i === headerAt) return
    if (headerAt >= 0 && i > headerAt) {
      const header = table[headerAt]
      const parts = row
        .map((v, c) => (v ? (header[c] ? `${header[c]}: ${v}` : v) : ""))
        .filter(Boolean)
      lines.push(parts.join("; "))
    } else {
      lines.push(row.filter(Boolean).join(" | "))
    }
  })
  return lines.join("\n")
}

// ── Word ─────────────────────────────────────────────────────────────────────

function paragraphText(xml: string): string {
  let out = ""
  for (const m of xml.matchAll(
    /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br(?:\s[^>]*)?\/>|<w:cr\/>/g,
  )) {
    if (m[1] !== undefined) out += xmlText(m[1])
    else out += m[0].startsWith("<w:tab") ? "\t" : "\n"
  }
  return out
}

function paragraphs(xml: string): string[] {
  const out: string[] = []
  for (const m of xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)) {
    const text = paragraphText(m[1]).trim()
    if (text) out.push(text)
  }
  return out
}

export function docxToText(buf: Uint8Array): string {
  const files = unzip(buf, (n) => n === "word/document.xml")
  const raw = files["word/document.xml"]
  if (!raw) throw new Error("unsupported_format")
  // Удалённый при правке текст и коды полей — не содержимое документа.
  const xml = raw
    .replace(/<w:delText(?:\s[^>]*)?>[^<]*<\/w:delText>/g, "")
    .replace(/<w:instrText(?:\s[^>]*)?>[^<]*<\/w:instrText>/g, "")

  const blocks: string[] = []
  let last = 0
  for (const t of xml.matchAll(/<w:tbl>([\s\S]*?)<\/w:tbl>/g)) {
    blocks.push(...paragraphs(xml.slice(last, t.index)))
    const rows = [...t[1].matchAll(/<w:tr(?:\s[^>]*)?>([\s\S]*?)<\/w:tr>/g)].map((r) =>
      [...r[1].matchAll(/<w:tc(?:\s[^>]*)?>([\s\S]*?)<\/w:tc>/g)].map((c) =>
        paragraphs(c[1]).join(" "),
      ),
    )
    const table = rowsToText(rows)
    if (table) blocks.push(table)
    last = (t.index ?? 0) + t[0].length
  }
  blocks.push(...paragraphs(xml.slice(last)))
  return blocks.join("\n")
}

// ── Excel ────────────────────────────────────────────────────────────────────

function colIndex(ref: string): number {
  const letters = /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() ?? ""
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

const attr = (attrs: string, name: string) =>
  new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1]

export function xlsxToText(buf: Uint8Array): string {
  const files = unzip(
    buf,
    (n) =>
      n === "xl/workbook.xml" ||
      n === "xl/_rels/workbook.xml.rels" ||
      n === "xl/sharedStrings.xml" ||
      /^xl\/worksheets\/[^/]+\.xml$/.test(n),
  )
  const workbook = files["xl/workbook.xml"]
  if (!workbook) throw new Error("unsupported_format")

  const shared = [
    ...(files["xl/sharedStrings.xml"] ?? "").matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g),
  ].map((m) =>
    [...m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)]
      .map((t) => xmlText(t[1]))
      .join(""),
  )

  const targets = new Map<string, string>()
  for (const m of (files["xl/_rels/workbook.xml.rels"] ?? "").matchAll(
    /<Relationship\s([^>]*)\/?>/g,
  )) {
    const id = attr(m[1], "Id")
    const target = attr(m[1], "Target")
    if (id && target) targets.set(id, `xl/${target.replace(/^\/?(xl\/)?/, "")}`)
  }

  const sheets = [...workbook.matchAll(/<sheet\s([^>]*)\/?>/g)]
    .map((m) => ({
      name: xmlText(attr(m[1], "name") ?? ""),
      hidden: (attr(m[1], "state") ?? "visible") !== "visible",
      path: targets.get(attr(m[1], "r:id") ?? "") ?? "",
    }))
    .filter((s) => !s.hidden && files[s.path])

  let budget = MAX_ROWS
  const parts: string[] = []
  for (const sheet of sheets) {
    const rows: string[][] = []
    for (const r of files[sheet.path].matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
      if (budget-- <= 0) break
      const row: string[] = []
      let next = 0
      for (const c of r[1].matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1] ?? ""
        const ref = attr(attrs, "r")
        const col = ref ? colIndex(ref) : next
        next = col + 1
        if (col < 0 || col >= MAX_COLS) continue
        const inner = c[2] ?? ""
        const type = attr(attrs, "t")
        const v = /<v>([^<]*)<\/v>/.exec(inner)?.[1]
        let value = ""
        if (type === "s") value = shared[Number(v)] ?? ""
        else if (type === "inlineStr")
          value = [...inner.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)]
            .map((t) => xmlText(t[1]))
            .join("")
        else if (type === "b") value = v === "1" ? "TRUE" : "FALSE"
        else if (type !== "e" && v !== undefined) value = xmlText(v)
        row[col] = value
      }
      rows.push(Array.from(row, (x) => x ?? ""))
    }
    const text = rowsToText(rows, sheets.length > 1 ? sheet.name : undefined)
    if (text) parts.push(text)
  }
  return parts.join("\n\n")
}

// ── CSV ──────────────────────────────────────────────────────────────────────

/** CSV из Excel с русской локалью разделён «;», из Google Таблиц — «,». */
export function csvToText(text: string): string {
  const nl = text.indexOf("\n")
  const firstLine = nl === -1 ? text : text.slice(0, nl)
  const delim = [";", ",", "\t"].reduce((best, d) =>
    firstLine.split(d).length > firstLine.split(best).length ? d : best,
  )
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === delim) {
      row.push(cell)
      cell = ""
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++
      row.push(cell)
      rows.push(row)
      if (rows.length >= MAX_ROWS) return rowsToText(rows)
      row = []
      cell = ""
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rowsToText(rows)
}

// ── Определение формата ──────────────────────────────────────────────────────

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((x, i) => b[i] === x)
export const isZip = (b: Uint8Array) => startsWith(b, [0x50, 0x4b, 0x03, 0x04])
/** Старые .doc / .xls (OLE2) — формат закрытый, из него текст не достать надёжно. */
export const isLegacyOffice = (b: Uint8Array) =>
  startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])

/**
 * Байты → текст. UTF-8, а если он не сходится — windows-1251: «Блокнот» и
 * Excel с русской локалью до сих пор сохраняют TXT и CSV именно в ней, и
 * такой файл раньше попадал в базу знаний вопросительными знаками.
 * Двоичный файл (картинка, архив, неизвестный формат) — ошибка, а не «Готов»
 * с мусором внутри.
 */
export function decodeText(b: Uint8Array): string {
  // «Юникод» из «Блокнота» — UTF-16 с меткой порядка байтов.
  if (startsWith(b, [0xff, 0xfe])) return new TextDecoder("utf-16le").decode(b.subarray(2))
  if (startsWith(b, [0xfe, 0xff])) return new TextDecoder("utf-16be").decode(b.subarray(2))
  for (const x of b.subarray(0, 8192)) {
    if (x < 9 || (x > 13 && x < 32 && x !== 27)) throw new Error("unsupported_format")
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b).replace(/^\uFEFF/, "")
  } catch {
    return decodeWindows1251(b)
  }
}

// Байты 0x80–0xBF windows-1251; 0xC0–0xFF — подряд «А»…«я» (U+0410–U+044F).
const CP1251_80_BF =
  "ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—\u0098™љ›њќћџ\u00a0ЎўЈ¤Ґ¦§Ё©Є«¬\u00ad®Ї°±Ііґµ¶·ё№є»јЅѕї"

/**
 * windows-1251 по таблице: `TextDecoder` в Bun 1.3.x (прод и CI) этой
 * кодировки не знает и бросает RangeError, а в 1.4 на машине разработчика
 * она есть — локально тесты зелёные, а на сервере русский CSV не загружался.
 */
export function decodeWindows1251(b: Uint8Array): string {
  const codes = new Array<number>(b.length)
  for (let i = 0; i < b.length; i++) {
    const x = b[i] as number
    codes[i] = x < 0x80 ? x : x < 0xc0 ? CP1251_80_BF.charCodeAt(x - 0x80) : x + 0x350
  }
  let out = ""
  for (let i = 0; i < codes.length; i += 8192) {
    out += String.fromCharCode(...codes.slice(i, i + 8192))
  }
  return out
}
