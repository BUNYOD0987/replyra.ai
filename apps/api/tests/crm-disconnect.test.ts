import { db, schema } from "@replyra/db"
import { and, eq, like } from "drizzle-orm"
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
 * Отключение CRM пишет в журнал только то, что случилось. Раньше запрос с
 * чужим или выдуманным id подключения отвечал 204 и оставлял в журнале
 * «отключил Bitrix24», хотя удалять было нечего.
 */

let email: string
let cookie: string
let wsId: string

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  const [ws] = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, u.id))
  wsId = ws.id
})

afterAll(async () => {
  await cleanupByEmail(email)
})

async function crmAudit() {
  return db
    .select({ action: schema.auditLogs.action })
    .from(schema.auditLogs)
    .where(and(eq(schema.auditLogs.workspaceId, wsId), like(schema.auditLogs.action, "crm.%")))
}

test("Bitrix24: чужой или несуществующий id → 404 и ни строчки в журнале", async () => {
  const res = await fetch(`${API_URL}/bitrix24/connection/${crypto.randomUUID()}`, {
    method: "DELETE",
    headers: { cookie },
  })
  expect(res.status).toBe(404)
  expect(await crmAudit()).toHaveLength(0)
})

test("amoCRM: отключать нечего → 204 (повтор не ошибка), но без записи в журнале", async () => {
  const res = await fetch(`${API_URL}/amocrm/connection`, {
    method: "DELETE",
    headers: { cookie },
  })
  expect(res.status).toBe(204)
  expect(await crmAudit()).toHaveLength(0)
})
