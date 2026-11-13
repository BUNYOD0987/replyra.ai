import { db, schema } from "@replyra/db"
import { OnecError, decryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { connectOnec } from "../src/services/onec"
import {
  API_URL,
  afterAll,
  beforeAll,
  cleanupByEmail,
  cookieValue,
  expect,
  register,
  test,
  testEmail,
} from "./helpers"

/**
 * Подключение базы 1С: адрес, логин и пароль пользователя 1С с правом чтения.
 * К чужим серверам тесты не обращаются: пробы базы подменены, а по HTTP
 * гоняются только пути, которые до сети не доходят.
 */
let email: string
let cookie: string
let workspaceId: string
let strangerEmail: string
let strangerCookie: string

const RETAIL = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
const WHOLESALE = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
const ACCESS = { baseUrl: "https://1c.shop.uz/trade/", login: "Робот", password: "p@ss-1c" }
const found = (priceTypes: Array<{ key: string; name: string }>) => async () => ({
  stock: { register: "ТоварыНаСкладах", field: "ВНаличииBalance" },
  price: { register: "ЦеныНоменклатуры" },
  priceTypes,
})

type Status = {
  connected: boolean
  status?: string
  baseUrl?: string
  login?: string
  hasStock?: boolean
  hasPrice?: boolean
  priceTypes?: Array<{ key: string; name: string }>
  priceTypeKey?: string | null
}
const status = async (c: string) =>
  (await (await fetch(`${API_URL}/onec`, { headers: { cookie: c } })).json()) as Status
const row = async () =>
  (
    await db
      .select()
      .from(schema.onecConnections)
      .where(eq(schema.onecConnections.workspaceId, workspaceId))
  )[0]
const patch = (c: string, body: unknown) =>
  fetch(`${API_URL}/onec`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie: c },
    body: JSON.stringify(body),
  })

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  strangerEmail = testEmail()
  strangerCookie = cookieValue((await register(strangerEmail)).cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "1C Agent", language: "ru" }),
  })
  workspaceId = ((await res.json()) as { workspaceId: string }).workspaceId
})

afterAll(async () => {
  await db.delete(schema.onecConnections).where(eq(schema.onecConnections.workspaceId, workspaceId))
  await cleanupByEmail(email)
  await cleanupByEmail(strangerEmail)
})

test("пока база не подключена — так и сказано", async () => {
  expect(await status(cookie)).toEqual({ connected: false })
})

test("адрес без https отклоняется ещё до обращения к базе", async () => {
  let probed = false
  const res = await connectOnec(
    workspaceId,
    { ...ACCESS, baseUrl: "http://1c.shop.uz/trade" },
    {
      detect: async () => {
        probed = true
        return found([])()
      },
    },
  )
  expect(res).toEqual({ ok: false, error: "bad_address" })
  expect(probed).toBe(false)
})

test("неверный логин или пароль — ничего не сохраняется", async () => {
  const res = await connectOnec(workspaceId, ACCESS, {
    detect: async () => {
      throw new OnecError("invalid_key", 401)
    },
  })
  expect(res).toEqual({ ok: false, error: "invalid_key" })
  expect(await row()).toBeUndefined()
})

test("база принята: пароль зашифрован, адрес приведён к общему виду, найденное запомнено", async () => {
  const res = await connectOnec(workspaceId, ACCESS, {
    detect: found([
      { key: RETAIL, name: "Розничная" },
      { key: WHOLESALE, name: "Оптовая" },
    ]),
  })
  expect(res).toEqual({ ok: true })

  const saved = await row()
  expect(saved?.baseUrl).toBe("https://1c.shop.uz/trade")
  expect(saved?.passwordEncrypted).not.toContain("p@ss-1c")
  expect(decryptSecret(saved?.passwordEncrypted ?? "")).toBe("p@ss-1c")
  expect(JSON.parse(saved?.configJson ?? "{}").stock.register).toBe("ТоварыНаСкладах")
  // Розничный вид цен угадывается по названию — владелец может поменять.
  expect(saved?.priceTypeKey).toBe(RETAIL)
})

test("кабинет видит, что нашлось в базе, но пароль наружу не отдаётся", async () => {
  const text = await (await fetch(`${API_URL}/onec`, { headers: { cookie } })).text()
  expect(JSON.parse(text)).toMatchObject({
    connected: true,
    status: "active",
    baseUrl: "https://1c.shop.uz/trade",
    login: "Робот",
    hasStock: true,
    hasPrice: true,
    priceTypeKey: RETAIL,
  })
  expect(text).not.toContain("p@ss-1c")
  expect(text).not.toContain("Encrypted")
})

test("владелец выбирает вид цен — только из тех, что есть в его базе", async () => {
  expect((await patch(cookie, { priceTypeKey: WHOLESALE })).status).toBe(200)
  expect((await status(cookie)).priceTypeKey).toBe(WHOLESALE)

  expect(
    (await patch(cookie, { priceTypeKey: "cccccccc-cccc-cccc-cccc-cccccccccccc" })).status,
  ).toBe(400)
  expect((await status(cookie)).priceTypeKey).toBe(WHOLESALE)

  // «Не называть цену» — тоже выбор.
  expect((await patch(cookie, { priceTypeKey: null })).status).toBe(200)
  expect((await status(cookie)).priceTypeKey).toBeNull()
})

test("несколько видов цен без «розничной» — вид цен не угадываем", async () => {
  await connectOnec(workspaceId, ACCESS, {
    detect: found([
      { key: RETAIL, name: "Цена 1" },
      { key: WHOLESALE, name: "Цена 2" },
    ]),
  })
  expect((await row())?.priceTypeKey).toBeNull()
})

test("чужой воркспейс подключения не видит и не меняет", async () => {
  expect(await status(strangerCookie)).toEqual({ connected: false })
  expect((await patch(strangerCookie, { priceTypeKey: RETAIL })).status).toBe(404)
})

test("отключение удаляет пароль; повторное — не ошибка", async () => {
  const del = () => fetch(`${API_URL}/onec`, { method: "DELETE", headers: { cookie } })
  expect((await del()).status).toBe(204)
  expect(await row()).toBeUndefined()
  expect((await del()).status).toBe(204)
})

test("без входа и с негодным адресом до чужого сервера дело не доходит", async () => {
  expect((await fetch(`${API_URL}/onec`)).status).toBe(401)
  const post = (body: unknown, c?: string) =>
    fetch(`${API_URL}/onec`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(c ? { cookie: c } : {}) },
      body: JSON.stringify(body),
    })
  expect((await post(ACCESS)).status).toBe(401)
  expect((await post({ baseUrl: "https://1c.shop.uz/trade" }, cookie)).status).toBe(422)
  const http = await post({ ...ACCESS, baseUrl: "http://1c.shop.uz/trade" }, cookie)
  expect(http.status).toBe(400)
  expect(((await http.json()) as { error: string }).error).toBe("bad_address")
})
