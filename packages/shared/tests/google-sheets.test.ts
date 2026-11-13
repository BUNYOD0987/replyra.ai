import { describe, expect, test } from "bun:test"
import { googleSheetCsvUrl } from "../src/google-sheets"

/**
 * Google Таблица по ссылке → адрес выгрузки CSV.
 *
 * Владелец копирует ссылку из адресной строки или из кнопки «Поделиться» —
 * видов таких ссылок полдюжины. Все должны превращаться в один адрес выгрузки
 * именно того листа, на который человек смотрел.
 */
const ID = "1AbC-dEf_GhIjKlMnOpQrStUvWxYz0123456789abcdE"
const csv = (gid = "0") =>
  `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=${gid}`

describe("googleSheetCsvUrl", () => {
  test("ссылка из адресной строки: лист берётся из #gid", () => {
    expect(googleSheetCsvUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=1234567`)).toBe(
      csv("1234567"),
    )
  })

  test("новый вид ссылки: gid и в запросе, и в якоре", () => {
    expect(
      googleSheetCsvUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=42#gid=42`),
    ).toBe(csv("42"))
  })

  test("ссылка из «Поделиться» без листа — первый лист", () => {
    expect(googleSheetCsvUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing`)).toBe(
      csv(),
    )
    expect(googleSheetCsvUrl(`https://docs.google.com/spreadsheets/d/${ID}`)).toBe(csv())
    expect(googleSheetCsvUrl(`  https://docs.google.com/spreadsheets/d/${ID}/view  `)).toBe(csv())
  })

  test("«Опубликовать в интернете»: адрес публикации, а не редактирования", () => {
    const pub = "2PACX-1vT_abcDEF-123"
    expect(
      googleSheetCsvUrl(
        `https://docs.google.com/spreadsheets/d/e/${pub}/pubhtml?gid=7&single=true`,
      ),
    ).toBe(`https://docs.google.com/spreadsheets/d/e/${pub}/pub?output=csv&gid=7`)
    expect(googleSheetCsvUrl(`https://docs.google.com/spreadsheets/d/e/${pub}/pubhtml`)).toBe(
      `https://docs.google.com/spreadsheets/d/e/${pub}/pub?output=csv`,
    )
  })

  test("не таблица Google — null", () => {
    for (const bad of [
      "",
      "просто текст",
      "https://example.com/spreadsheets/d/abc/edit",
      "https://docs.google.com/document/d/abc/edit",
      `http://docs.google.com/spreadsheets/d/${ID}/edit`,
      // Чужой хост, который лишь похож на Google: выгружать оттуда нельзя.
      `https://docs.google.com.evil.example/spreadsheets/d/${ID}/edit`,
      `https://evil.example/?u=https://docs.google.com/spreadsheets/d/${ID}/edit`,
      "https://docs.google.com/spreadsheets/d//edit",
    ]) {
      expect([bad, googleSheetCsvUrl(bad)]).toEqual([bad, null])
    }
  })

  test("в адрес выгрузки не попадает ничего, кроме id и номера листа", () => {
    // Номер листа — только цифры: всё остальное из ссылки отбрасывается.
    expect(
      googleSheetCsvUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=12&x=<script>`),
    ).toBe(csv("12"))
    expect(googleSheetCsvUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=abc`)).toBe(
      csv(),
    )
  })
})
