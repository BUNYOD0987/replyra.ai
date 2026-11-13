import { describe, expect, test } from "bun:test"
import {
  OnecError,
  type OnecFetcher,
  normalizeOnecBaseUrl,
  onecDetect,
  onecSearchProducts,
} from "../src/onec"

/**
 * Клиент 1С (стандартный интерфейс OData опубликованной базы). Только чтение.
 *
 * У 1С нет общего адреса: у каждого магазина своя база и своя конфигурация,
 * поэтому названия регистров остатков и цен определяются пробами. Сеть
 * подменена; настоящей базы 1С у нас на 13.11.2026 не было — эти тесты держат
 * логику, а не доказывают совместимость с живой 1С.
 */
const CONN = { baseUrl: "https://1c.shop.uz/trade", login: "Робот", password: "p@ss" }
const ROOT = "https://1c.shop.uz/trade/odata/standard.odata/"

/** Подделка базы: отвечает по началу пути; чего нет в таблице — 404. */
function fakeBase(tables: Record<string, unknown[] | OnecError>) {
  const urls: string[] = []
  const fetcher: OnecFetcher = async (url, headers) => {
    urls.push(decodeURIComponent(url))
    expect(headers.Authorization.startsWith("Basic ")).toBe(true)
    const path = decodeURIComponent(url.slice(ROOT.length).split("?")[0] ?? "")
    const hit = tables[path]
    if (!hit) throw new OnecError("not_found", 404)
    if (hit instanceof OnecError) throw hit
    return { value: hit }
  }
  return { fetcher, urls }
}

const ITEM = {
  Ref_Key: "11111111-1111-1111-1111-111111111111",
  Description: "Кроссовки Nike Air Max",
  Артикул: "NK-AM-42",
  IsFolder: false,
}
const RETAIL = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
const WHOLESALE = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"

describe("normalizeOnecBaseUrl", () => {
  test("принимает адрес базы в любом виде, каким его копируют", () => {
    for (const raw of [
      "https://1c.shop.uz/trade",
      " https://1c.shop.uz/trade/ ",
      "https://1c.shop.uz/trade/odata/standard.odata",
      "https://1c.shop.uz/trade/odata/standard.odata/",
      "1c.shop.uz/trade",
    ]) {
      expect([raw, normalizeOnecBaseUrl(raw)]).toEqual([raw, "https://1c.shop.uz/trade"])
    }
  })

  test("без шифрования не подключаем: логин и пароль 1С ушли бы открытым текстом", () => {
    expect(normalizeOnecBaseUrl("http://1c.shop.uz/trade")).toBeNull()
    expect(normalizeOnecBaseUrl("ftp://1c.shop.uz/trade")).toBeNull()
    expect(normalizeOnecBaseUrl("просто текст")).toBeNull()
    expect(normalizeOnecBaseUrl("")).toBeNull()
  })

  test("логин и пароль в самом адресе не принимаются", () => {
    expect(normalizeOnecBaseUrl("https://user:pass@1c.shop.uz/trade")).toBeNull()
  })
})

describe("onecDetect", () => {
  test("находит справочник товаров, регистр остатков с его полем, цены и виды цен", async () => {
    const { fetcher } = fakeBase({
      Catalog_Номенклатура: [ITEM],
      "AccumulationRegister_ТоварыНаСкладах/Balance": [
        {
          Номенклатура_Key: ITEM.Ref_Key,
          Склад_Key: "s1",
          ВНаличииBalance: 5,
          КОтгрузкеBalance: 1,
        },
      ],
      "InformationRegister_ЦеныНоменклатуры/SliceLast": [
        { Номенклатура_Key: ITEM.Ref_Key, ВидЦены_Key: RETAIL, Цена: 1_250_000 },
      ],
      Catalog_ВидыЦен: [
        { Ref_Key: RETAIL, Description: "Розничная" },
        { Ref_Key: WHOLESALE, Description: "Оптовая" },
      ],
    })
    expect(await onecDetect(CONN, { fetcher })).toEqual({
      stock: { register: "ТоварыНаСкладах", field: "ВНаличииBalance" },
      price: { register: "ЦеныНоменклатуры" },
      priceTypes: [
        { key: RETAIL, name: "Розничная" },
        { key: WHOLESALE, name: "Оптовая" },
      ],
    })
  })

  test("другая конфигурация: регистр «Запасы» с количеством", async () => {
    const { fetcher } = fakeBase({
      Catalog_Номенклатура: [ITEM],
      "AccumulationRegister_Запасы/Balance": [
        { Номенклатура_Key: ITEM.Ref_Key, КоличествоBalance: 3, СуммаBalance: 900 },
      ],
    })
    const cfg = await onecDetect(CONN, { fetcher })
    expect(cfg.stock).toEqual({ register: "Запасы", field: "КоличествоBalance" })
    // Цен и видов цен в базе не нашлось — это не отказ: агент назовёт остаток.
    expect(cfg.price).toBeNull()
    expect(cfg.priceTypes).toEqual([])
  })

  test("регистр остатков есть, но пуст — поле количества узнаем при первом поиске", async () => {
    const { fetcher } = fakeBase({
      Catalog_Номенклатура: [ITEM],
      "AccumulationRegister_ТоварыНаСкладах/Balance": [],
    })
    expect((await onecDetect(CONN, { fetcher })).stock).toEqual({
      register: "ТоварыНаСкладах",
      field: null,
    })
  })

  test("справочника товаров нет в интерфейсе — понятный отказ", async () => {
    const { fetcher } = fakeBase({})
    const err = (await onecDetect(CONN, { fetcher }).catch((e) => e)) as OnecError
    expect(err.code).toBe("catalog_not_found")
  })

  test("неверный логин или пароль — отказ сразу, без перебора регистров", async () => {
    const { fetcher, urls } = fakeBase({ Catalog_Номенклатура: new OnecError("invalid_key", 401) })
    const err = (await onecDetect(CONN, { fetcher }).catch((e) => e)) as OnecError
    expect(err.code).toBe("invalid_key")
    expect(urls).toHaveLength(1)
  })
})

describe("onecSearchProducts", () => {
  const CFG = {
    stock: { register: "ТоварыНаСкладах", field: "ВНаличииBalance" as string | null },
    price: { register: "ЦеныНоменклатуры" },
    priceTypeKey: RETAIL as string | null,
  }
  const base = () =>
    fakeBase({
      Catalog_Номенклатура: [
        ITEM,
        { Ref_Key: "f", Description: "Кроссовки (группа)", IsFolder: true },
      ],
      "AccumulationRegister_ТоварыНаСкладах/Balance": [
        { Номенклатура_Key: ITEM.Ref_Key, Склад_Key: "s1", ВНаличииBalance: 2 },
        { Номенклатура_Key: ITEM.Ref_Key, Склад_Key: "s2", ВНаличииBalance: "1" },
      ],
      "InformationRegister_ЦеныНоменклатуры/SliceLast": [
        { Номенклатура_Key: ITEM.Ref_Key, ВидЦены_Key: RETAIL, Цена: 1_250_000 },
      ],
    })

  test("товар: остаток суммируется по складам, цена — выбранного вида цен", async () => {
    const { fetcher, urls } = base()
    const products = await onecSearchProducts(CONN, CFG, "nike air", { fetcher })

    expect(products).toEqual([
      {
        name: "Кроссовки Nike Air Max",
        sku: "NK-AM-42",
        barcode: null,
        brand: null,
        unit: null,
        shops: [{ shop: "", stock: 3, price: 1_250_000, promoPrice: null, currency: null }],
      },
    ])
    // Папки справочника — не товары.
    expect(products).toHaveLength(1)
    expect(urls[0]).toContain(
      "substringof('nike', Description) and substringof('air', Description)",
    )
    expect(urls.find((u) => u.includes("/Balance"))).toContain(
      `Номенклатура_Key eq guid'${ITEM.Ref_Key}'`,
    )
    expect(urls.find((u) => u.includes("/SliceLast"))).toContain(`ВидЦены_Key eq guid'${RETAIL}'`)
  })

  test("вид цен не выбран, а цен несколько — цену не называем: назвать оптовую рознице хуже, чем промолчать", async () => {
    const { fetcher } = fakeBase({
      Catalog_Номенклатура: [ITEM],
      "AccumulationRegister_ТоварыНаСкладах/Balance": [
        { Номенклатура_Key: ITEM.Ref_Key, ВНаличииBalance: 2 },
      ],
      "InformationRegister_ЦеныНоменклатуры/SliceLast": [
        { Номенклатура_Key: ITEM.Ref_Key, ВидЦены_Key: RETAIL, Цена: 1_250_000 },
        { Номенклатура_Key: ITEM.Ref_Key, ВидЦены_Key: WHOLESALE, Цена: 900_000 },
      ],
    })
    const [p] = await onecSearchProducts(CONN, { ...CFG, priceTypeKey: null }, "nike", { fetcher })
    expect(p?.shops[0]).toMatchObject({ stock: 2, price: null })
  })

  test("вид цен не выбран, но в базе он один — цена однозначна", async () => {
    const { fetcher } = base()
    const [p] = await onecSearchProducts(CONN, { ...CFG, priceTypeKey: null }, "nike", { fetcher })
    expect(p?.shops[0]?.price).toBe(1_250_000)
  })

  test("нет регистров остатков и цен — товар находится, остаток и цена неизвестны", async () => {
    const { fetcher } = fakeBase({ Catalog_Номенклатура: [ITEM] })
    const [p] = await onecSearchProducts(
      CONN,
      { stock: null, price: null, priceTypeKey: null },
      "nike",
      { fetcher },
    )
    expect(p?.shops).toEqual([
      { shop: "", stock: null, price: null, promoPrice: null, currency: null },
    ])
  })

  test("поле количества не было известно — берётся из ответа регистра", async () => {
    const { fetcher } = base()
    const [p] = await onecSearchProducts(
      CONN,
      { ...CFG, stock: { register: "ТоварыНаСкладах", field: null } },
      "nike",
      { fetcher },
    )
    expect(p?.shops[0]?.stock).toBe(3)
  })

  const filterOf = (url: string | undefined) => url?.split("$filter=")[1] ?? ""

  test("слова ищутся по отдельности: порядок слов и запятые не мешают найти товар", async () => {
    // Модель переставляет слова: клиент спросил «шарф шёлковый», в запрос ушло
    // «шёлковый шарф» — поиск фразой целиком не находил «Шарф шёлковый».
    const { fetcher, urls } = base()
    await onecSearchProducts(CONN, CFG, "шёлковый  шарф, ", { fetcher })
    expect(filterOf(urls[0])).toBe(
      "substringof('шёлковый', Description) and substringof('шарф', Description)",
    )
  })

  test("длинный запрос: в фильтр идут первые шесть слов, повторы — один раз", async () => {
    const { fetcher, urls } = base()
    await onecSearchProducts(CONN, CFG, "a1 b2 a1 c3 d4 e5 f6 g7 h8", { fetcher })
    expect(filterOf(urls[0]).split(" and ")).toEqual(
      ["a1", "b2", "c3", "d4", "e5", "f6"].map((w) => `substringof('${w}', Description)`),
    )
  })

  test("кавычка в запросе клиента не ломает фильтр и не дописывает условий", async () => {
    const { fetcher, urls } = base()
    await onecSearchProducts(CONN, CFG, "d'or') or (1 eq 1", { fetcher })
    const filter = filterOf(urls[0])
    expect(filter).toContain("substringof('d''or', Description)")
    // Всё, что пришло от клиента, осталось внутри кавычек: если убрать строки,
    // от фильтра остаются только наши собственные условия.
    const skeleton = filter.replace(/'(?:[^']|'')*'/g, "''")
    expect(skeleton.split(" and ").every((part) => part === "substringof('', Description)")).toBe(
      true,
    )
  })

  test("в запросе одни знаки — в базу он не уходит", async () => {
    const { fetcher, urls } = base()
    expect(await onecSearchProducts(CONN, CFG, " ?! … ", { fetcher })).toEqual([])
    expect(urls).toHaveLength(0)
  })

  test("пустой запрос в базу не уходит", async () => {
    const { fetcher, urls } = base()
    expect(await onecSearchProducts(CONN, CFG, "   ", { fetcher })).toEqual([])
    expect(urls).toHaveLength(0)
  })
})
