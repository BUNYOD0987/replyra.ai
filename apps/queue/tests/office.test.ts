import { describe, expect, test } from "bun:test"
import { strToU8, zipSync } from "fflate"
import { fileToText } from "../src/services/ingest"
import { csvToText, rowsToText } from "../src/services/office"

// Минимальные, но настоящие по структуре OOXML-файлы: так их пишут Excel,
// Google Таблицы и 1С (элементы без префикса пространства имён).
function docx(body: string): Uint8Array {
  return zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "word/document.xml": strToU8(
      `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`,
    ),
  })
}

const p = (text: string) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`
const cell = (text: string) => `<w:tc><w:tcPr/>${p(text)}</w:tc>`

function xlsx(sheets: { name: string; rows: string; hidden?: boolean }[], shared: string[]) {
  const files: Record<string, Uint8Array> = {
    "xl/workbook.xml": strToU8(
      `<workbook><sheets>${sheets
        .map(
          (s, i) =>
            `<sheet name="${s.name}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ""} r:id="rId${i + 1}"/>`,
        )
        .join("")}</sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<Relationships>${sheets
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join("")}</Relationships>`,
    ),
    "xl/sharedStrings.xml": strToU8(
      `<sst>${shared.map((s) => `<si><t>${s}</t></si>`).join("")}</sst>`,
    ),
  }
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(
      `<worksheet><sheetData>${s.rows}</sheetData></worksheet>`,
    )
  })
  return zipSync(files)
}

describe("Word (.docx)", () => {
  test("абзацы и таблица с подписями столбцов", async () => {
    const body = [
      p("Доставка по Ташкенту — 1–2 дня."),
      `<w:tbl><w:tr>${cell("Товар")}${cell("Цена")}</w:tr><w:tr>${cell("Футболка")}${cell("149 000 сум")}</w:tr></w:tbl>`,
      p("Возврат — 10 дней &amp; с чеком."),
    ].join("")
    const text = await fileToText(docx(body), { name: "Условия.docx" })
    expect(text).toBe(
      "Доставка по Ташкенту — 1–2 дня.\nТовар: Футболка; Цена: 149 000 сум\nВозврат — 10 дней & с чеком.",
    )
  })

  test("удалённый при правке текст не попадает в базу", async () => {
    const body =
      "<w:p><w:r><w:t>Цена </w:t></w:r><w:del><w:r><w:delText>старая</w:delText></w:r></w:del><w:r><w:t>новая</w:t></w:r></w:p>"
    expect(await fileToText(docx(body), { name: "a.docx" })).toBe("Цена новая")
  })
})

describe("Excel (.xlsx)", () => {
  test("общие строки, числа, пропуски и строка-название над таблицей", async () => {
    const shared = ["Прайс на сентябрь", "Товар", "Цена", "Наличие", "Футболка", "есть", "Кепка"]
    const rows = [
      `<row r="1"><c r="A1" t="s"><v>0</v></c></row>`,
      `<row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" t="s"><v>2</v></c><c r="C3" t="s"><v>3</v></c></row>`,
      `<row r="4"><c r="A4" t="s"><v>4</v></c><c r="B4"><v>149000</v></c><c r="C4" t="s"><v>5</v></c></row>`,
      `<row r="5"><c r="A5" t="s"><v>6</v></c><c r="B5" s="2"><f>B4/2</f><v>74500</v></c><c r="C5" s="1"/></row>`,
    ].join("")
    const text = await fileToText(xlsx([{ name: "Лист1", rows }], shared), {
      name: "price.xlsx",
    })
    expect(text).toBe(
      "Прайс на сентябрь\nТовар: Футболка; Цена: 149000; Наличие: есть\nТовар: Кепка; Цена: 74500",
    )
  })

  test("несколько листов подписаны, скрытый лист пропущен", async () => {
    const shared = ["Товар", "Цена", "Чай", "Кофе", "секрет"]
    const head = `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>`
    const book = xlsx(
      [
        {
          name: "Напитки",
          rows: `${head}<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>9000</v></c></row>`,
        },
        {
          name: "Кофе",
          rows: `${head}<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>18000</v></c></row>`,
        },
        { name: "Служебный", hidden: true, rows: `<row r="1"><c r="A1" t="s"><v>4</v></c></row>` },
      ],
      shared,
    )
    const text = await fileToText(book, { name: "menu.xlsx" })
    expect(text).toBe("Напитки\nТовар: Чай; Цена: 9000\n\nКофе\nТовар: Кофе; Цена: 18000")
    expect(text).not.toContain("секрет")
  })

  test("строка прямо в ячейке (inlineStr) и файл без расширения", async () => {
    const rows = `<row r="1"><c r="A1" t="inlineStr"><is><t>Самса</t></is></c><c r="B1"><v>7000</v></c></row>`
    expect(await fileToText(xlsx([{ name: "S", rows }], []), { name: "download" })).toBe(
      "Самса | 7000",
    )
  })
})

describe("CSV и текст", () => {
  test("CSV из Excel с «;» и кавычками", () => {
    expect(csvToText('Товар;Цена\n"Платье ""Лето""";250 000\r\nШарф;90 000\n')).toBe(
      'Товар: Платье "Лето"; Цена: 250 000\nТовар: Шарф; Цена: 90 000',
    )
  })

  test("CSV в windows-1251 читается по-русски", async () => {
    // «Цена;100» в windows-1251
    const bytes = new Uint8Array([0xd6, 0xe5, 0xed, 0xe0, 0x3b, 0x31, 0x30, 0x30])
    expect(await fileToText(bytes, { name: "p.csv", mime: "text/csv" })).toBe("Цена | 100")
  })

  test("windows-1251: Ё, Ў и знаки вне алфавита", async () => {
    // «Ёлка Ўзбек №5 «я» — 1 €» в windows-1251
    const bytes = new Uint8Array([
      0xa8, 0xeb, 0xea, 0xe0, 0x20, 0xa1, 0xe7, 0xe1, 0xe5, 0xea, 0x20, 0xb9, 0x35, 0x20, 0xab,
      0xff, 0xbb, 0x20, 0x97, 0x20, 0x31, 0x20, 0x88,
    ])
    expect(await fileToText(bytes, { name: "a.txt" })).toBe("Ёлка Ўзбек №5 «я» — 1 €")
  })

  test("TXT в UTF-8 с меткой BOM", async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("Salom")])
    expect(await fileToText(bytes, { name: "a.txt" })).toBe("Salom")
  })

  test("строки без заголовка — через черту", () => {
    expect(rowsToText([["Адрес", ""], ["", ""], ["Чиланзар 7"]])).toBe("Адрес\nЧиланзар 7")
  })
})

describe("отказ вместо мусора", () => {
  test("картинка или неизвестный двоичный файл", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
    await expect(fileToText(png, { name: "logo.png" })).rejects.toThrow("unsupported_format")
  })

  test("старый .xls/.doc", async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])
    await expect(fileToText(ole, { name: "price.xls" })).rejects.toThrow("legacy_office")
  })

  test("битый zip", async () => {
    const broken = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])
    await expect(fileToText(broken, { name: "x.xlsx" })).rejects.toThrow("file_unreadable")
  })

  test("битый PDF — код file_unreadable, а не сырое сообщение pdf.js", async () => {
    const notPdf = strToU8("this is not a pdf at all")
    await expect(fileToText(notPdf, { name: "broken.pdf" })).rejects.toThrow("file_unreadable")
  })
})
