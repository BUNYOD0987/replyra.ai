# Бан и удаление пользователей из developer-консоли — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Дать владельцу платформы возможность заблокировать любого пользователя (вход закрыт, агенты молчат) и затем удалить его — только из developer-консоли, с записью в аудит.

**Architecture:** Три колонки в таблице `user` (`banned_at`, `ban_reason`, `banned_by`) — единственный источник правды. Бан применяется в трёх уже существующих точках: хук создания сессии в better-auth (вход), гейт квоты в очереди (Telegram/IG/WA), гейт квоты в API (виджет и чат). Удаление переиспользует существующий каскад `deleteUserAccount()`.

**Tech Stack:** Bun, Elysia, better-auth 1.6.23, Drizzle + Postgres 17, Next.js 16 (App Router), next-intl, BullMQ.

**Спека:** `docs/superpowers/specs/2026-08-04-developer-ban-delete-design.md`

## Global Constraints

- Все новые маршруты — под гейтом `isDeveloperEmail(user.email)` из `apps/api/src/lib/admin.ts`. Роль `admin` (консоль поддержки) получает **403** на всех трёх.
- Новые строки интерфейса добавляются во **все три** локали (`apps/web/messages/{ru,uz,en}.json`). Паритет проверяется в CI: `bun scripts/check-i18n-parity.mjs`.
- Комментарии в коде — по-русски, как в соседних файлах этих модулей; объясняют **почему**, а не что.
- Тесты API запускаются **по одному файлу**: `cd apps/api && bun test tests/<файл>.test.ts`. Нужны запущенные `bun dev` (API + воркер).
- Тесты очереди — тоже по одному файлу: `cd apps/queue && bun test tests/<файл>.test.ts` (`mock.module` глобален).
- Перед коммитом: `bun run lint` (0 замечаний) и `bunx turbo check-types` (7/7).
- Ничего не деплоить. Прод обновляется отдельно.

---

### Task 1: Схема — колонки бана и аудит, переживающий удаление

Аудит сегодня жёстко привязан к воркспейсу: `audit_logs.workspace_id` — `notNull` с `onDelete: cascade`. Значит запись «пользователь удалён» исчезнет вместе с его воркспейсом в тот же момент, когда её создали. Делаем колонку nullable с `set null`, чтобы платформенные действия оставались в журнале.

**Files:**
- Modify: `packages/db/src/schema/auth.ts`
- Modify: `packages/db/src/schema/audit.ts`
- Create: `packages/db/drizzle/00NN_*.sql` (генерируется)
- Test: `packages/db/tests/schema-idempotency.test.ts`

**Interfaces:**
- Consumes: ничего
- Produces: `schema.user.bannedAt: timestamptz | null`, `schema.user.banReason: text | null`, `schema.user.bannedBy: text | null`; `schema.auditLogs.workspaceId` становится nullable

- [ ] **Step 1: Написать падающий тест**

Дописать в конец `packages/db/tests/schema-idempotency.test.ts`:

```typescript
import { auditLogs } from "../src/schema/audit"
import { user } from "../src/schema/auth"

test("user несёт признак бана: дата, причина, кто забанил", () => {
  const cols = getTableColumns(user)
  // bannedAt — единственный признак состояния: null = не забанен.
  expect(cols.bannedAt).toBeDefined()
  expect(cols.bannedAt.notNull).toBe(false)
  expect(cols.banReason).toBeDefined()
  expect(cols.banReason.notNull).toBe(false)
  expect(cols.bannedBy).toBeDefined()
  expect(cols.bannedBy.notNull).toBe(false)
})

test("audit_logs.workspace_id nullable — запись переживает удаление воркспейса", () => {
  const cols = getTableColumns(auditLogs)
  expect(cols.workspaceId.notNull).toBe(false)
})
```

- [ ] **Step 2: Запустить тест, убедиться что падает**

Run: `cd packages/db && bun test tests/schema-idempotency.test.ts`
Expected: FAIL — `expect(cols.bannedAt).toBeDefined()` получает `undefined`.

- [ ] **Step 3: Добавить колонки в схему**

В `packages/db/src/schema/auth.ts`, внутрь `pgTable("user", {...})`, после `updatedAt`:

```typescript
  /**
   * Бан платформой. `bannedAt !== null` — единственный признак состояния;
   * отдельного булева флага нет, чтобы не было двух источников правды.
   *
   * Причину показываем самому забаненному на входе, поэтому она хранится
   * текстом как есть и никуда не переводится: её пишет владелец платформы.
   *
   * bannedBy без внешнего ключа осознанно: developer может исчезнуть из базы,
   * а запись о том, кто забанил, должна это пережить.
   */
  bannedAt: timestamp("banned_at", { withTimezone: true }),
  banReason: text("ban_reason"),
  bannedBy: text("banned_by"),
```

В `packages/db/src/schema/audit.ts` заменить объявление `workspaceId`:

```typescript
    // Nullable: платформенные действия (бан, удаление пользователя) не
    // принадлежат воркспейсу и обязаны пережить его удаление. С notNull +
    // cascade запись об удалении стиралась тем же каскадом, который её и
    // породил, — журнал терял ровно самое важное событие.
    workspaceId: text("workspace_id").references(() => workspaces.id, {
      onDelete: "set null",
    }),
```

- [ ] **Step 4: Сгенерировать и применить миграцию**

```bash
bun db:generate
bun db:migrate
```

Проверить глазами получившийся `packages/db/drizzle/00NN_*.sql`: должны быть три `ALTER TABLE "user" ADD COLUMN`, снятие `NOT NULL` с `audit_logs.workspace_id` и смена правила внешнего ключа на `ON DELETE SET NULL`.

- [ ] **Step 5: Запустить тест, убедиться что проходит**

Run: `cd packages/db && bun test tests/schema-idempotency.test.ts`
Expected: PASS, 5 тестов.

- [ ] **Step 6: Проверить типы и закоммитить**

```bash
bunx turbo check-types
bun run lint
git add packages/db
git commit -m "feat(db): признак бана у пользователя, аудит переживает удаление"
```

---

### Task 2: Вход забаненного отклоняется, сессии умирают

Блокировка стоит в `databaseHooks.session.create.before` — то есть **после** проверки пароля. Это не деталь реализации, а требование приватности: посторонний, знающий чужой email, получает обычное «неверный email или пароль» и не узнаёт ни о бане, ни о причине.

**Files:**
- Modify: `apps/api/src/lib/auth.ts`
- Create: `apps/api/src/services/ban.ts`
- Test: `apps/api/tests/ban-login.test.ts`

**Interfaces:**
- Consumes: `schema.user.bannedAt`, `schema.user.banReason` (Task 1)
- Produces:
  - `banUser(targetId: string, actorId: string, reason: string): Promise<void>` — ставит бан и удаляет все сессии пользователя
  - `unbanUser(targetId: string): Promise<void>`
  - `getBan(userId: string): Promise<{ reason: string } | null>`

- [ ] **Step 1: Написать падающий тест**

Создать `apps/api/tests/ban-login.test.ts`:

```typescript
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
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

let email: string
let cookie: string
let userId: string

beforeAll(async () => {
  email = testEmail()
  const res = await register(email)
  cookie = cookieValue(res.cookie)
  const [row] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  userId = row.id
})

afterAll(async () => {
  await cleanupByEmail(email)
})

async function signIn() {
  return fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email, password: "Test1234!" }),
  })
}

test("до бана вход работает", async () => {
  expect((await signIn()).status).toBe(200)
})

test("забаненный не входит и получает причину", async () => {
  const { banUser } = await import("../src/services/ban")
  await banUser(userId, userId, "Рассылка спама через агента")

  const res = await signIn()
  expect(res.status).toBe(403)
  const body = await res.json()
  expect(body.code).toBe("USER_BANNED")
  expect(body.message).toContain("Рассылка спама")
})

test("бан убил активные сессии — старая кука больше не работает", async () => {
  const res = await fetch(`${API_URL}/agents`, { headers: { cookie } })
  expect(res.status).toBe(401)
})

test("разбан возвращает вход", async () => {
  const { unbanUser } = await import("../src/services/ban")
  await unbanUser(userId)
  expect((await signIn()).status).toBe(200)
})
```

- [ ] **Step 2: Запустить тест, убедиться что падает**

Run: `cd apps/api && bun test tests/ban-login.test.ts`
Expected: FAIL — `Cannot find module '../src/services/ban'`.

- [ ] **Step 3: Написать сервис бана**

Создать `apps/api/src/services/ban.ts`:

```typescript
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"

/**
 * Бан пользователя платформой.
 *
 * Сессии удаляем в той же операции: без этого уже вошедший владелец продолжал
 * бы пользоваться кабинетом до истечения куки (30 дней), и бан не означал бы
 * ничего для того, кто уже внутри.
 */
export async function banUser(
  targetId: string,
  actorId: string,
  reason: string,
): Promise<void> {
  await db
    .update(schema.user)
    .set({ bannedAt: new Date(), banReason: reason, bannedBy: actorId })
    .where(eq(schema.user.id, targetId))
  await db.delete(schema.session).where(eq(schema.session.userId, targetId))
}

/** Снять бан. Все три поля гасим вместе — иначе останется мусорная причина. */
export async function unbanUser(targetId: string): Promise<void> {
  await db
    .update(schema.user)
    .set({ bannedAt: null, banReason: null, bannedBy: null })
    .where(eq(schema.user.id, targetId))
}

/** Причина бана или null. Используется хуком входа. */
export async function getBan(userId: string): Promise<{ reason: string } | null> {
  const [row] = await db
    .select({ bannedAt: schema.user.bannedAt, banReason: schema.user.banReason })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1)
  if (!row?.bannedAt) return null
  return { reason: row.banReason ?? "" }
}
```

- [ ] **Step 4: Повесить хук на создание сессии**

В `apps/api/src/lib/auth.ts` добавить импорты сверху:

```typescript
import { APIError } from "better-auth/api"
import { getBan } from "../services/ban"
```

В объект `databaseHooks` (там уже есть `user`) добавить рядом с ним:

```typescript
    /**
     * Гейт бана. Стоит на СОЗДАНИИ СЕССИИ, а не на входе по email, и это
     * принципиально: хук срабатывает уже после проверки пароля. Посторонний,
     * знающий чужой email, получит обычное «неверный email или пароль» и не
     * узнает ни о бане, ни о причине. Причину видит только тот, кто ввёл
     * верный пароль, то есть сам владелец.
     */
    session: {
      create: {
        before: async (session: { userId: string }) => {
          const ban = await getBan(session.userId)
          if (ban) {
            throw new APIError("FORBIDDEN", {
              code: "USER_BANNED",
              message: ban.reason,
            })
          }
          return session
        },
      },
    },
```

- [ ] **Step 5: Запустить тест, убедиться что проходит**

Run: `cd apps/api && bun test tests/ban-login.test.ts`
Expected: PASS, 4 теста.

- [ ] **Step 6: Убедиться, что вход обычных пользователей не сломан**

Run: `cd apps/api && bun test tests/auth.test.ts` и `bun test tests/login-throttle.test.ts`
Expected: PASS (6 и 11 тестов).

- [ ] **Step 7: Закоммитить**

```bash
bun run lint && bunx turbo check-types
git add apps/api/src/lib/auth.ts apps/api/src/services/ban.ts apps/api/tests/ban-login.test.ts
git commit -m "feat(admin): забаненный не входит, его сессии умирают сразу"
```

---

### Task 3: Агент забаненного молчит в виджете и чате на сайте

**Files:**
- Create: `apps/api/src/services/workspace-ban.ts`
- Modify: `apps/api/src/modules/widget/index.ts`
- Modify: `apps/api/src/modules/chat/index.ts`
- Test: `apps/api/tests/ban-silence-widget.test.ts`

**Interfaces:**
- Consumes: `schema.user.bannedAt` (Task 1), `banUser`/`unbanUser` (Task 2)
- Produces: `isOwnerBanned(workspaceId: string): Promise<boolean>`

- [ ] **Step 1: Написать падающий тест**

Создать `apps/api/tests/ban-silence-widget.test.ts`:

```typescript
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import {
  afterAll,
  beforeAll,
  cleanupByEmail,
  expect,
  register,
  test,
  testEmail,
} from "./helpers"

let email: string
let userId: string
let workspaceId: string

beforeAll(async () => {
  email = testEmail()
  await register(email)
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  userId = u.id
  const [ws] = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, userId))
  workspaceId = ws.id
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("у незабаненного владельца воркспейс отвечает", async () => {
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  expect(await isOwnerBanned(workspaceId)).toBe(false)
})

test("бан владельца замораживает его воркспейс", async () => {
  const { banUser } = await import("../src/services/ban")
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  await banUser(userId, userId, "Нарушение оферты")
  expect(await isOwnerBanned(workspaceId)).toBe(true)
})

test("разбан размораживает", async () => {
  const { unbanUser } = await import("../src/services/ban")
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  await unbanUser(userId)
  expect(await isOwnerBanned(workspaceId)).toBe(false)
})

test("несуществующий воркспейс не считается забаненным", async () => {
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  expect(await isOwnerBanned("00000000-0000-0000-0000-000000000000")).toBe(false)
})
```

- [ ] **Step 2: Запустить тест, убедиться что падает**

Run: `cd apps/api && bun test tests/ban-silence-widget.test.ts`
Expected: FAIL — `Cannot find module '../src/services/workspace-ban'`.

- [ ] **Step 3: Написать проверку**

Создать `apps/api/src/services/workspace-ban.ts`:

```typescript
import { db, schema } from "@replyra/db"
import { and, eq, isNotNull } from "drizzle-orm"

/**
 * Заморожен ли воркспейс баном владельца.
 *
 * Отдельно от квоты, хотя вызывается рядом с ней. У квоты есть свой вежливый
 * ответ покупателю («оставьте сообщение, ответит менеджер»), а при бане
 * покупатель должен видеть молчание: решение владельца платформы не выносится
 * наружу. Смешать две проверки — значит однажды отдать не тот текст.
 *
 * Кеша нет намеренно: бан обязан срабатывать мгновенно, ради этого он и нужен.
 * Соседняя проверка квоты на том же шаге всё равно ходит в базу.
 *
 * Близнец живёт в apps/queue/src/services/workspace-ban.ts — так же, как
 * дублируется quota.ts. Меняешь здесь — меняй там.
 */
export async function isOwnerBanned(workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .innerJoin(schema.user, eq(schema.workspaces.ownerId, schema.user.id))
    .where(and(eq(schema.workspaces.id, workspaceId), isNotNull(schema.user.bannedAt)))
    .limit(1)
  return Boolean(row)
}
```

- [ ] **Step 4: Запустить тест, убедиться что проходит**

Run: `cd apps/api && bun test tests/ban-silence-widget.test.ts`
Expected: PASS, 4 теста.

- [ ] **Step 5: Встроить в виджет**

В `apps/api/src/modules/widget/index.ts` найти место, где вызывается `checkQuota(...)`, и вставить **перед** ним:

```typescript
      // Бан — раньше квоты: у квоты есть свой ответ покупателю, а забаненный
      // воркспейс обязан молчать. 204 без тела: виджет ничего не показывает.
      if (await isOwnerBanned(ws.id)) {
        set.status = 204
        return
      }
```

и импорт сверху файла:

```typescript
import { isOwnerBanned } from "../../services/workspace-ban"
```

- [ ] **Step 6: Встроить в чат на сайте**

В `apps/api/src/modules/chat/index.ts` — то же самое перед `const quota = await checkQuota(ws.id)`:

```typescript
    // См. комментарий в modules/widget: забаненный воркспейс молчит.
    if (await isOwnerBanned(ws.id)) {
      set.status = 204
      return
    }
```

и импорт:

```typescript
import { isOwnerBanned } from "../../services/workspace-ban"
```

- [ ] **Step 7: Проверить, что виджет не сломан**

Run: `cd apps/api && bun test tests/widget-config.test.ts` затем `bun test tests/widget-origin.test.ts` затем `bun test tests/chat.test.ts`
Expected: PASS (2, 11 и 4 теста).

- [ ] **Step 8: Закоммитить**

```bash
bun run lint && bunx turbo check-types
git add apps/api/src/services/workspace-ban.ts apps/api/src/modules/widget/index.ts apps/api/src/modules/chat/index.ts apps/api/tests/ban-silence-widget.test.ts
git commit -m "feat(admin): агент забаненного молчит в виджете и чате"
```

---

### Task 4: Агент забаненного молчит в Telegram, Instagram и WhatsApp

**Files:**
- Create: `apps/queue/src/services/workspace-ban.ts`
- Modify: `apps/queue/src/workers/telegram-inbound.worker.ts`
- Modify: `apps/queue/src/workers/instagram-inbound.worker.ts`
- Modify: `apps/queue/src/workers/whatsapp-inbound.worker.ts`
- Test: `apps/queue/tests/ban-silence.test.ts`

**Interfaces:**
- Consumes: `schema.user.bannedAt` (Task 1)
- Produces: `isOwnerBanned(workspaceId: string): Promise<boolean>` (копия для воркера)

- [ ] **Step 1: Написать падающий тест**

Создать `apps/queue/tests/ban-silence.test.ts`:

```typescript
import { expect, mock, test } from "bun:test"
import * as schema from "@replyra/db/schema"

// Одна строка в ответе = владелец забанен, пустой массив = не забанен.
let joinRows: unknown[] = []

mock.module("@replyra/db", () => ({
  db: {
    select: (_sel?: unknown) => ({
      from: (_t: unknown) => ({
        innerJoin: (_t2: unknown, _on: unknown) => ({
          where: (_w: unknown) => ({
            limit: async (_n: number) => joinRows,
          }),
        }),
      }),
    }),
  },
  schema,
}))

test("владелец не забанен — воркспейс отвечает", async () => {
  joinRows = []
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  expect(await isOwnerBanned("ws1")).toBe(false)
})

test("владелец забанен — воркспейс молчит", async () => {
  joinRows = [{ id: "ws1" }]
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  expect(await isOwnerBanned("ws1")).toBe(true)
})
```

- [ ] **Step 2: Запустить тест, убедиться что падает**

Run: `cd apps/queue && bun test tests/ban-silence.test.ts`
Expected: FAIL — `Cannot find module '../src/services/workspace-ban'`.

- [ ] **Step 3: Написать проверку**

Создать `apps/queue/src/services/workspace-ban.ts` — тот же код, что в Task 3, с той же шапкой-комментарием, но со ссылкой на близнеца в обратную сторону:

```typescript
import { db, schema } from "@replyra/db"
import { and, eq, isNotNull } from "drizzle-orm"

/**
 * Заморожен ли воркспейс баном владельца.
 *
 * Отдельно от квоты, хотя вызывается рядом: у квоты есть свой вежливый ответ
 * покупателю, а при бане покупатель должен видеть молчание.
 *
 * Кеша нет намеренно: бан обязан срабатывать мгновенно.
 *
 * Близнец живёт в apps/api/src/services/workspace-ban.ts — так же, как
 * дублируется quota.ts. Меняешь здесь — меняй там.
 */
export async function isOwnerBanned(workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .innerJoin(schema.user, eq(schema.workspaces.ownerId, schema.user.id))
    .where(and(eq(schema.workspaces.id, workspaceId), isNotNull(schema.user.bannedAt)))
    .limit(1)
  return Boolean(row)
}
```

- [ ] **Step 4: Запустить тест, убедиться что проходит**

Run: `cd apps/queue && bun test tests/ban-silence.test.ts`
Expected: PASS, 2 теста.

- [ ] **Step 5: Встроить в три входящих воркера**

В каждом из `telegram-inbound.worker.ts`, `instagram-inbound.worker.ts`, `whatsapp-inbound.worker.ts` найти строку с `isWithinQuota(` и вставить **перед** блоком проверки квоты:

```typescript
    // Бан владельца — раньше квоты. У квоты есть свой ответ покупателю
    // («лимит исчерпан, ответит менеджер»), а забаненный воркспейс обязан
    // молчать: решение владельца платформы не выносится наружу. Выходим
    // без ответа и без постановки исходящей задачи.
    if (await isOwnerBanned(d.workspaceId)) {
      console.log(`[queue] владелец забанен — ответа нет. workspace=${d.workspaceId}`)
      return
    }
```

и импорт в каждом файле:

```typescript
import { isOwnerBanned } from "../services/workspace-ban"
```

Во всех трёх воркерах воркспейс доступен как `d.workspaceId` — проверено:
`isWithinQuota(d.workspaceId)` в каждом из них.

- [ ] **Step 6: Проверить, что воркеры не сломаны**

Run по одному файлу:
```bash
cd apps/queue
bun test tests/telegram-inbound.test.ts
bun test tests/telegram-conversation.test.ts
bun test tests/workflow.worker.test.ts
```
Expected: PASS (7, 4 и 11 тестов).

- [ ] **Step 7: Закоммитить**

```bash
bun run lint && bunx turbo check-types
git add apps/queue/src/services/workspace-ban.ts apps/queue/src/workers apps/queue/tests/ban-silence.test.ts
git commit -m "feat(admin): агент забаненного молчит в Telegram, Instagram и WhatsApp"
```

---

### Task 5: Маршруты бана, разбана и удаления

**Files:**
- Modify: `apps/api/src/modules/admin-data/index.ts`
- Modify: `apps/api/src/services/ban.ts` (запись в аудит + правило защищённой цели)
- Test: `apps/api/tests/ban-routes.test.ts`
- Test: `apps/api/tests/ban-protected.test.ts`

**Interfaces:**
- Consumes: `banUser`, `unbanUser` (Task 2), `deleteUserAccount` из `../../services/account`, `isDeveloperEmail` из `../../lib/admin`
- Produces: `POST /admin/users/:id/ban`, `POST /admin/users/:id/unban`, `DELETE /admin/users/:id`

- [ ] **Step 1: Написать падающий тест**

Создать `apps/api/tests/ban-routes.test.ts`:

```typescript
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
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

// ADMIN_EMAILS должен содержать этот адрес, иначе гейт вернёт 403.
const DEV_EMAIL = process.env.ADMIN_EMAILS?.split(",")[0]?.trim() ?? ""

let victimEmail: string
let victimId: string
let devCookie: string
let plainEmail: string
let plainCookie: string

beforeAll(async () => {
  victimEmail = testEmail()
  await register(victimEmail)
  const [v] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, victimEmail))
  victimId = v.id

  // Обычный пользователь — проверяем, что гейт его не пускает.
  plainEmail = testEmail()
  plainCookie = cookieValue((await register(plainEmail)).cookie)

  // developer: регистрируем аккаунт с email из ADMIN_EMAILS, если его ещё нет.
  const existing = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, DEV_EMAIL))
  if (existing.length === 0) {
    devCookie = cookieValue((await register(DEV_EMAIL)).cookie)
  } else {
    const res = await fetch(`${API_URL}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: DEV_EMAIL, password: "Test1234!" }),
    })
    devCookie = cookieValue(res.headers.get("set-cookie") ?? "")
  }
})

afterAll(async () => {
  await cleanupByEmail(victimEmail)
  await cleanupByEmail(plainEmail)
})

test("роль admin (консоль поддержки) получает 403 — она только смотрит", async () => {
  // Делаем обычного пользователя support-админом: гейт маршрутов —
  // isDeveloperEmail, а не canHelpUsers, поэтому доступа быть не должно.
  // grantedBy — notNull: кто выдал доступ. Здесь это сам developer.
  await db
    .insert(schema.platformAdmins)
    .values({ email: plainEmail.toLowerCase(), grantedBy: DEV_EMAIL })
    .onConflictDoNothing()

  const me = await fetch(`${API_URL}/admin/me`, { headers: { cookie: plainCookie } })
  expect((await me.json()).role).toBe("admin")

  const res = await fetch(`${API_URL}/admin/users/${victimId}/ban`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: plainCookie },
    body: JSON.stringify({ reason: "нельзя" }),
  })
  expect(res.status).toBe(403)

  await db.delete(schema.platformAdmins).where(eq(schema.platformAdmins.email, plainEmail.toLowerCase()))
})

test("обычный пользователь получает 403 на всех трёх маршрутах", async () => {
  const ban = await fetch(`${API_URL}/admin/users/${victimId}/ban`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: plainCookie },
    body: JSON.stringify({ reason: "нельзя" }),
  })
  expect(ban.status).toBe(403)

  const unban = await fetch(`${API_URL}/admin/users/${victimId}/unban`, {
    method: "POST",
    headers: { cookie: plainCookie },
  })
  expect(unban.status).toBe(403)

  const del = await fetch(`${API_URL}/admin/users/${victimId}`, {
    method: "DELETE",
    headers: { cookie: plainCookie },
  })
  expect(del.status).toBe(403)
})

test("удаление незабаненного отклоняется с 409", async () => {
  const res = await fetch(`${API_URL}/admin/users/${victimId}`, {
    method: "DELETE",
    headers: { cookie: devCookie },
  })
  expect(res.status).toBe(409)
})

test("пустая причина отклоняется", async () => {
  const res = await fetch(`${API_URL}/admin/users/${victimId}/ban`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: devCookie },
    body: JSON.stringify({ reason: "   " }),
  })
  expect(res.status).toBe(422)
})

test("developer банит и это попадает в аудит", async () => {
  const res = await fetch(`${API_URL}/admin/users/${victimId}/ban`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: devCookie },
    body: JSON.stringify({ reason: "Спам через агента" }),
  })
  expect(res.status).toBe(204)

  const [row] = await db
    .select({ bannedAt: schema.user.bannedAt, banReason: schema.user.banReason })
    .from(schema.user)
    .where(eq(schema.user.id, victimId))
  expect(row.bannedAt).not.toBeNull()
  expect(row.banReason).toBe("Спам через агента")

  const audit = await db
    .select({ action: schema.auditLogs.action })
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.action, "user.ban"))
  expect(audit.length).toBeGreaterThan(0)
})

test("разбан через маршрут снимает бан и пишет в аудит", async () => {
  const res = await fetch(`${API_URL}/admin/users/${victimId}/unban`, {
    method: "POST",
    headers: { cookie: devCookie },
  })
  expect(res.status).toBe(204)

  const [row] = await db
    .select({ bannedAt: schema.user.bannedAt, banReason: schema.user.banReason })
    .from(schema.user)
    .where(eq(schema.user.id, victimId))
  expect(row.bannedAt).toBeNull()
  // Причину гасим вместе с датой, иначе останется висеть мусорный текст.
  expect(row.banReason).toBeNull()

  const audit = await db
    .select({ action: schema.auditLogs.action })
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.action, "user.unban"))
  expect(audit.length).toBeGreaterThan(0)

  // Возвращаем бан: следующие тесты удаляют, а удалить можно только забаненного.
  await fetch(`${API_URL}/admin/users/${victimId}/ban`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: devCookie },
    body: JSON.stringify({ reason: "Спам через агента" }),
  })
})

test("себя забанить нельзя", async () => {
  const [dev] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, DEV_EMAIL))
  const res = await fetch(`${API_URL}/admin/users/${dev.id}/ban`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: devCookie },
    body: JSON.stringify({ reason: "проверка" }),
  })
  expect(res.status).toBe(409)
})

test("забаненного можно удалить, запись об этом остаётся в аудите", async () => {
  const res = await fetch(`${API_URL}/admin/users/${victimId}`, {
    method: "DELETE",
    headers: { cookie: devCookie },
  })
  expect(res.status).toBe(204)

  const rows = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, victimId))
  expect(rows.length).toBe(0)

  // Ради этого и снимали notNull с audit_logs.workspace_id: раньше запись
  // уносил тот же каскад, который её породил.
  const audit = await db
    .select({ payloadJson: schema.auditLogs.payloadJson })
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.action, "user.delete"))
  expect(audit.some((r) => (r.payloadJson ?? "").includes(victimEmail))).toBe(true)
})
```

Создать `apps/api/tests/ban-protected.test.ts` — чистый юнит-тест правила защищённой цели. Через HTTP ветку «другой developer» не проверить: в `ADMIN_EMAILS` на стенде обычно один адрес.

```typescript
import { expect, test } from "bun:test"
import { isProtectedTarget } from "../src/services/ban"

const SAVED = process.env.ADMIN_EMAILS

test("себя тронуть нельзя", () => {
  process.env.ADMIN_EMAILS = "owner@replyra.ai"
  expect(isProtectedTarget({ id: "u1", email: "someone@example.com" }, "u1")).toBe(true)
})

test("другого developer тронуть нельзя", () => {
  process.env.ADMIN_EMAILS = "owner@replyra.ai,second@replyra.ai"
  expect(isProtectedTarget({ id: "u2", email: "second@replyra.ai" }, "u1")).toBe(true)
})

test("регистр email не спасает от защиты", () => {
  process.env.ADMIN_EMAILS = "owner@replyra.ai"
  expect(isProtectedTarget({ id: "u2", email: "Owner@Replyra.AI" }, "u1")).toBe(true)
})

test("обычного пользователя тронуть можно", () => {
  process.env.ADMIN_EMAILS = "owner@replyra.ai"
  expect(isProtectedTarget({ id: "u2", email: "client@example.com" }, "u1")).toBe(false)
  process.env.ADMIN_EMAILS = SAVED
})
```

- [ ] **Step 2: Запустить тест, убедиться что падает**

Run: `cd apps/api && bun test tests/ban-routes.test.ts`
Expected: FAIL — маршрутов нет, приходит 404 вместо 403/409/204.

- [ ] **Step 3: Добавить правило защищённой цели и запись в аудит**

В `apps/api/src/services/ban.ts` дописать импорт `import { isDeveloperEmail } from "../lib/admin"` и две функции:

```typescript
/**
 * Кого трогать нельзя: себя и любого другого developer'а.
 *
 * Без второй половины двое владельцев платформы могут заблокировать друг
 * друга и остаться без доступа: ADMIN_EMAILS правится только на сервере, а
 * забаненный туда не попадёт.
 *
 * Вынесено из маршрута отдельной функцией, чтобы ветку «другой developer»
 * можно было проверить тестом: через HTTP её не достать — в ADMIN_EMAILS на
 * стенде обычно один адрес.
 */
export function isProtectedTarget(
  target: { id: string; email: string },
  actorId: string,
): boolean {
  return target.id === actorId || isDeveloperEmail(target.email)
}
```

Затем дописать:

```typescript
/**
 * Платформенное действие в журнал. workspaceId намеренно null: бан и удаление
 * относятся к человеку, а не к воркспейсу, и запись обязана пережить удаление
 * воркспейса (см. миграцию, снявшую notNull с audit_logs.workspace_id).
 */
export async function recordPlatformAction(
  actorId: string,
  action: "user.ban" | "user.unban" | "user.delete",
  payload: Record<string, unknown>,
): Promise<void> {
  await db.insert(schema.auditLogs).values({
    workspaceId: null,
    actorId,
    action,
    payloadJson: JSON.stringify(payload),
  })
}
```

- [ ] **Step 4: Добавить три маршрута**

В `apps/api/src/modules/admin-data/index.ts` — импорты сверху:

```typescript
import { deleteUserAccount } from "../../services/account"
import { banUser, isProtectedTarget, recordPlatformAction, unbanUser } from "../../services/ban"
```

И три маршрута в конце цепочки, до закрывающей скобки модуля:

```typescript
  /**
   * Бан пользователя. Только developer: консоль поддержки (роль admin) видит
   * состояние, но ничего не меняет.
   */
  .post(
    "/users/:id/ban",
    async ({ user, params, body, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const reason = body.reason.trim()
      if (!reason) {
        set.status = 422
        return { error: "reason_required" }
      }
      const [target] = await db
        .select({ id: schema.user.id, email: schema.user.email, bannedAt: schema.user.bannedAt })
        .from(schema.user)
        .where(eq(schema.user.id, params.id))
        .limit(1)
      if (!target) {
        set.status = 404
        return { error: "not_found" }
      }
      if (isProtectedTarget(target, user.id)) {
        set.status = 409
        return { error: "protected_user" }
      }
      if (target.bannedAt) {
        set.status = 409
        return { error: "already_banned" }
      }
      await banUser(target.id, user.id, reason)
      await recordPlatformAction(user.id, "user.ban", { email: target.email, reason })
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }), body: t.Object({ reason: t.String() }) },
  )
  .post(
    "/users/:id/unban",
    async ({ user, params, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const [target] = await db
        .select({ id: schema.user.id, email: schema.user.email, bannedAt: schema.user.bannedAt })
        .from(schema.user)
        .where(eq(schema.user.id, params.id))
        .limit(1)
      if (!target) {
        set.status = 404
        return { error: "not_found" }
      }
      if (!target.bannedAt) {
        set.status = 409
        return { error: "not_banned" }
      }
      await unbanUser(target.id)
      await recordPlatformAction(user.id, "user.unban", { email: target.email })
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  /**
   * Удаление пользователя со всеми данными. Только уже забаненного: бан
   * мгновенно останавливает вред и обратим, удаление — второй осознанный шаг.
   * Снести живого клиента одним кликом нельзя.
   */
  .delete(
    "/users/:id",
    async ({ user, params, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const [target] = await db
        .select({ id: schema.user.id, email: schema.user.email, bannedAt: schema.user.bannedAt })
        .from(schema.user)
        .where(eq(schema.user.id, params.id))
        .limit(1)
      if (!target) {
        set.status = 404
        return { error: "not_found" }
      }
      if (isProtectedTarget(target, user.id)) {
        set.status = 409
        return { error: "protected_user" }
      }
      if (!target.bannedAt) {
        set.status = 409
        return { error: "must_ban_first" }
      }
      // Запись в аудит ДО удаления: после него actorId ещё жив, а вот
      // воркспейс цели исчезнет, и запись должна уже лежать в журнале.
      await recordPlatformAction(user.id, "user.delete", { email: target.email })
      await deleteUserAccount(target.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
```

- [ ] **Step 5: Запустить тест, убедиться что проходит**

Run: `cd apps/api && bun test tests/ban-routes.test.ts`
Expected: PASS, 6 тестов.

- [ ] **Step 6: Проверить, что соседние админские тесты целы**

Run: `cd apps/api && bun test tests/admin-auth.test.ts` затем `bun test tests/admin-support-tier.test.ts`
Expected: PASS (4 и 8 тестов).

- [ ] **Step 7: Закоммитить**

```bash
bun run lint && bunx turbo check-types
git add apps/api/src/modules/admin-data/index.ts apps/api/src/services/ban.ts apps/api/tests/ban-routes.test.ts
git commit -m "feat(admin): маршруты бана, разбана и удаления пользователя"
```

---

### Task 6: Кнопки в карточке пользователя

**Files:**
- Modify: `apps/web/src/components/app/admin/UserDetailDialog.tsx`
- Modify: `apps/web/src/components/app/admin/admin-types.ts`
- Modify: `apps/web/messages/ru.json`, `uz.json`, `en.json`
- Modify: `apps/api/src/modules/admin-data/index.ts` (отдать состояние бана в `/workspaces/:id/detail`)

**Interfaces:**
- Consumes: маршруты из Task 5, `role` из `/admin/me`
- Produces: поля `ownerId: string | null` и `ban: { reason: string; at: string } | null` в ответе `/admin/workspaces/:id/detail`

- [ ] **Step 1: Отдать id владельца и состояние бана**

Поля в `WorkspaceDetail` **плоские** (`ownerEmail`, `ownerName`), вложенного `owner` нет, и `ownerId` сейчас не отдаётся вовсе — а он нужен, чтобы дёргать `/admin/users/:id/*`. Добавляем оба поля.

В `apps/api/src/modules/admin-data/index.ts`, в обработчике `/workspaces/:id/detail`, в `.select({...})` рядом с `ownerEmail: schema.user.email` дописать:

```typescript
          ownerId: schema.workspaces.ownerId,
          ownerBannedAt: schema.user.bannedAt,
          ownerBanReason: schema.user.banReason,
```

и в возвращаемый объект добавить:

```typescript
        ownerId: ws.ownerId,
        // Плоско, как остальные поля владельца в этом ответе.
        ban: ws.ownerBannedAt
          ? { reason: ws.ownerBanReason ?? "", at: ws.ownerBannedAt.toISOString() }
          : null,
```

В `apps/web/src/components/app/admin/admin-types.ts` дописать в тип `WorkspaceDetail` рядом с `ownerEmail`:

```typescript
  ownerId: string | null
  /** Состояние бана владельца. null — не забанен. */
  ban: { reason: string; at: string } | null
```

- [ ] **Step 2: Добавить строки во все три локали**

В `apps/web/messages/ru.json`, в объект `adminB`:

```json
    "banTitle": "Заблокировать пользователя",
    "banReason": "Причина",
    "banReasonHint": "Её увидит владелец при попытке войти",
    "banSubmit": "Заблокировать",
    "banned": "Заблокирован {date}",
    "unban": "Разблокировать",
    "deleteTitle": "Удалить безвозвратно",
    "deleteHint": "Аккаунт, воркспейс, агенты, база знаний и диалоги будут удалены. Каналы отключатся автоматически.",
    "deleteConfirm": "Введите {email} для подтверждения",
    "deleteSubmit": "Удалить",
    "deleteBlocked": "Сначала заблокируйте пользователя"
```

В `uz.json` (тот же объект `adminB`):

```json
    "banTitle": "Foydalanuvchini bloklash",
    "banReason": "Sabab",
    "banReasonHint": "Egasi kirishga uringanda buni ko'radi",
    "banSubmit": "Bloklash",
    "banned": "{date} da bloklangan",
    "unban": "Blokdan chiqarish",
    "deleteTitle": "Butunlay o'chirish",
    "deleteHint": "Hisob, ish maydoni, agentlar, bilimlar bazasi va suhbatlar o'chiriladi. Kanallar avtomatik uziladi.",
    "deleteConfirm": "Tasdiqlash uchun {email} ni kiriting",
    "deleteSubmit": "O'chirish",
    "deleteBlocked": "Avval foydalanuvchini bloklang"
```

В `en.json`:

```json
    "banTitle": "Ban this user",
    "banReason": "Reason",
    "banReasonHint": "The owner sees this when trying to sign in",
    "banSubmit": "Ban",
    "banned": "Banned on {date}",
    "unban": "Unban",
    "deleteTitle": "Delete permanently",
    "deleteHint": "The account, workspace, agents, knowledge base and conversations will be deleted. Channels detach automatically.",
    "deleteConfirm": "Type {email} to confirm",
    "deleteSubmit": "Delete",
    "deleteBlocked": "Ban the user first"
```

- [ ] **Step 3: Проверить паритет локалей**

Run: `bun scripts/check-i18n-parity.mjs`
Expected: `✓ Паритет локалей ok: ru = uz = en` с числом ключей на 12 больше прежнего.

- [ ] **Step 4: Добавить блок действий в карточку**

В `apps/web/src/components/app/admin/UserDetailDialog.tsx`:

принять новый проп роли и добавить блок в конец диалога:

```tsx
{/* Плашка видна всем, кто открыл карточку. Кнопки — только developer:
    консоль поддержки смотрит, но не меняет. */}
{detail.ban && (
  <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
    <p className="font-medium text-destructive">
      {t("banned", { date: fmtDate(detail.ban.at) })}
    </p>
    <p className="text-muted-foreground">{detail.ban.reason}</p>
  </div>
)}

{role === "developer" && (
  <div className="mt-4 space-y-3 border-t border-border pt-4">
    {!detail.ban ? (
      <form onSubmit={onBan} className="space-y-2">
        <label className="block text-xs text-muted-foreground" htmlFor="ban-reason">
          {t("banReason")}
        </label>
        <input
          id="ban-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          required
        />
        <p className="text-[11px] text-muted-foreground">{t("banReasonHint")}</p>
        <button
          type="submit"
          disabled={busy || !reason.trim()}
          className="rounded-lg bg-destructive px-3 py-2 text-sm text-destructive-foreground disabled:opacity-50"
        >
          {t("banSubmit")}
        </button>
      </form>
    ) : (
      <>
        <button
          type="button"
          onClick={onUnban}
          disabled={busy}
          className="rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50"
        >
          {t("unban")}
        </button>
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{t("deleteHint")}</p>
          <input
            value={confirmEmail}
            onChange={(e) => setConfirmEmail(e.target.value)}
            placeholder={t("deleteConfirm", { email: detail.ownerEmail })}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={onDelete}
            disabled={busy || confirmEmail.trim() !== detail.ownerEmail}
            className="rounded-lg bg-destructive px-3 py-2 text-sm text-destructive-foreground disabled:opacity-50"
          >
            {t("deleteSubmit")}
          </button>
        </div>
      </>
    )}
  </div>
)}
```

Обработчики (в теле компонента):

```tsx
const [reason, setReason] = useState("")
const [confirmEmail, setConfirmEmail] = useState("")
const [busy, setBusy] = useState(false)

async function call(path: string, method: string, body?: unknown) {
  setBusy(true)
  try {
    const res = await fetch(`${API}${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    if (res.ok) onClose()
  } finally {
    setBusy(false)
  }
}

const onBan = (e: React.FormEvent) => {
  e.preventDefault()
  call(`/admin/users/${detail.ownerId}/ban`, "POST", { reason: reason.trim() })
}
const onUnban = () => call(`/admin/users/${detail.ownerId}/unban`, "POST")
const onDelete = () => call(`/admin/users/${detail.ownerId}`, "DELETE")
```

Если в `WorkspaceDetail` у владельца ещё нет `id`, добавить его в выборку на API так же, как в Step 1.

- [ ] **Step 5: Проверить в браузере**

Поднять стенд `bun dev`. Зайти под аккаунтом из `ADMIN_EMAILS`, открыть `/ru/app/admin`, открыть карточку пользователя.

Проверить: кнопка «Заблокировать» неактивна с пустой причиной; после бана появляется плашка с причиной и датой; кнопка «Удалить» неактивна, пока email не введён точно; под аккаунтом роли `admin` кнопок нет, плашка есть.

- [ ] **Step 6: Закоммитить**

```bash
bun run lint && bunx turbo check-types && bun scripts/check-i18n-parity.mjs
git add apps/web/src/components/app/admin apps/web/messages apps/api/src/modules/admin-data/index.ts
git commit -m "feat(admin): кнопки бана и удаления в карточке пользователя"
```

---

### Task 7: Причина бана на странице входа

Сегодня форма входа умеет показывать только фиксированные сообщения из словаря `ERRMSG`, которые переводятся функцией `t()`. Причина бана — свободный текст, написанный владельцем платформы, и переводу не подлежит. Расширяем контракт: рядом с переведённым заголовком показываем причину как есть.

**Files:**
- Modify: `apps/web/src/components/auth/night/NightAuth.tsx`
- Modify: `apps/web/src/components/auth/night/night-auth-runtime.ts`
- Modify: `apps/web/src/components/auth/night/night-auth-i18n.ts`

**Interfaces:**
- Consumes: ошибка `USER_BANNED` с текстом причины в `message` (Task 2)
- Produces: контракт `submit` возвращает `string | { key: "banned"; detail: string } | null`

- [ ] **Step 1: Прокинуть причину из ответа API**

В `apps/web/src/components/auth/night/NightAuth.tsx`, внутри `if (error) {`, **до** проверки на 429:

```typescript
            // Бан приходит после проверки пароля, поэтому причину видит только
            // тот, кто ввёл верный пароль, — сам владелец. Текст причины
            // написан человеком и не переводится: показываем как есть.
            if ((error.code ?? "").toUpperCase() === "USER_BANNED") {
              return { key: "banned" as const, detail: error.message ?? "" }
            }
```

- [ ] **Step 2: Научить рантайм показывать заголовок + непереводимый хвост**

В `apps/web/src/components/auth/night/night-auth-runtime.ts` в объект `ERRMSG` добавить:

```javascript
    banned: "Аккаунт заблокирован.",
```

Заменить блок обработки ошибки (около строки 224):

```javascript
      if (err) {
        var isBan = typeof err === "object" && err !== null;
        errBox.__ru = isBan ? ERRMSG.banned : (ERRMSG[err] || ERRMSG.generic);
        // Причина написана владельцем платформы и переводу не подлежит —
        // храним отдельно, чтобы смена языка её не затирала.
        errBox.__detail = isBan ? err.detail : null;
        errBox.textContent = t(errBox.__ru) + (errBox.__detail ? " " + errBox.__detail : "");
        errBox.hidden = false;
      }
```

И строку 80 (перерисовка при смене языка):

```javascript
    if (!errBox.hidden)
      errBox.textContent =
        t(errBox.__ru || "Неверные данные. Проверьте и попробуйте снова.") +
        (errBox.__detail ? " " + errBox.__detail : "");
```

- [ ] **Step 3: Добавить перевод заголовка**

В `apps/web/src/components/auth/night/night-auth-i18n.ts`, в узбекский и английский словари (ключ — русская строка):

```typescript
    "Аккаунт заблокирован.": "Hisob bloklangan.",
```

```typescript
    "Аккаунт заблокирован.": "This account is banned.",
```

- [ ] **Step 4: Проверить в браузере**

Поднять стенд. Забанить тестовый аккаунт через карточку (Task 6) с причиной «Рассылка спама». Выйти, попробовать войти этим аккаунтом с **верным** паролем.

Ожидаемо: «Аккаунт заблокирован. Рассылка спама». Переключить язык на UZ — заголовок переводится, причина остаётся как есть.

Затем попробовать войти этим же email с **неверным** паролем: должно быть обычное «Неверный email или пароль», без упоминания бана.

- [ ] **Step 5: Закоммитить**

```bash
bun run lint && bunx turbo check-types
git add apps/web/src/components/auth/night
git commit -m "feat(auth): забаненный видит причину на странице входа"
```

---

## Финальная проверка

- [ ] **Полный прогон**

```bash
bun run lint
bunx turbo check-types
bun scripts/check-i18n-parity.mjs
cd packages/shared && bun test && cd ../ai && bun test && cd ../db && bun test && cd ../queues && bun test
cd ../../apps/web && bun test
```

- [ ] **Тесты API и очереди — по одному файлу**

```bash
cd apps/api && for f in tests/*.test.ts; do echo "$f"; bun test "$f"; done
cd ../queue && for f in tests/*.test.ts; do echo "$f"; bun test "$f"; done
```

Expected: 0 fail. Новых тестов: 2 (схема) + 4 (ban-login) + 4 (ban-silence-widget) + 2 (ban-silence, очередь) + 8 (ban-routes) + 4 (ban-protected) = **24**. Итог по репозиторию: 338 + 24 = **362**.

- [ ] **Сквозная проверка в браузере**

1. Забанить тестовый аккаунт → он не входит, видит причину.
2. Написать его агенту в виджет → ответа нет.
3. Разбанить → вход и ответы вернулись.
4. Забанить снова, удалить → аккаунта нет, на вкладке аудита три записи: `user.ban`, `user.unban`, `user.delete`.
