# Двухуровневый доступ: Developer + Admin (поддержка)

Дата: 2026-07-23 · Статус: дизайн утверждён, ждёт плана реализации

## 1. Контекст и проблема

Сейчас в платформе один уровень привилегий: email в env-переменной `ADMIN_EMAILS`
→ полный доступ к **Developer-консоли** (`/app/developer`, компонент `AdminPanel`):
обзор+MRR, все воркспейсы, платежи, аудит-лог, CRM, обращения, ошибки, смена
тарифов, Bull Board. Роли в БД у пользователя нет — доступ решается только
членством email в `ADMIN_EMAILS` (`apps/api/src/lib/admin.ts`).

Нужен **второй, урезанный уровень** — сотрудник поддержки, который помогает
пользователям: видит и отвечает на обращения, видит список пользователей/
воркспейсов только на чтение. Ему НЕ должны быть доступны деньги, аудит, смена
тарифов и очереди — это остаётся только у владельца (developer).

## 2. Уровни доступа (термины)

| Уровень | Кто | Как задаётся | Что видит |
|---|---|---|---|
| **developer** | владелец (я) | email в `ADMIN_EMAILS` (env) | всё; единственный, кто управляет админами |
| **admin** | поддержка | запись в БД, выдаёт developer из консоли | обращения (читать+отвечать) + пользователи/воркспейсы (только чтение) |

Иерархия: **developer ⊇ admin** (developer может всё, что может admin).
Обычный пользователь — ни того, ни другого.

## 3. Модель данных

Новая таблица `platform_admins` (email-based, чтобы можно было выдать доступ до
регистрации человека — как сейчас работает `ADMIN_EMAILS`). Отдельный файл
`packages/db/src/schema/admins.ts`, экспорт добавить в barrel `schema/index.ts`.

```ts
export const platformAdmins = pgTable("platform_admins", {
  email: text("email").primaryKey(),        // всегда в нижнем регистре
  grantedBy: text("granted_by").notNull(),  // email developer'а, кто выдал
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})
export type PlatformAdmin = typeof platformAdmins.$inferSelect
```

Миграция: `bun run generate` в `packages/db` → новый файл `drizzle/0018_*.sql`
(текущая последняя — 0017) → применить `bun run migrate` в проде.

## 4. API (`apps/api`)

### 4.1 Авторизация — `src/lib/admin.ts`

Переименовать существующий `isAdminEmail` → `isDeveloperEmail` (смысл не меняется:
env `ADMIN_EMAILS` = developer, полный доступ) и добавить проверку поддержки:

```ts
export function isDeveloperEmail(email?: string | null): boolean { /* как isAdminEmail сейчас */ }

export async function isSupportAdmin(email?: string | null): Promise<boolean> {
  if (!email) return false
  const [row] = await db.select({ email: schema.platformAdmins.email })
    .from(schema.platformAdmins)
    .where(eq(schema.platformAdmins.email, email.toLowerCase()))
    .limit(1)
  return Boolean(row)
}

// developer ⊇ admin
export async function canHelpUsers(email?: string | null): Promise<boolean> {
  return isDeveloperEmail(email) || (await isSupportAdmin(email))
}
```

Обновить всех вызывающих `isAdminEmail` → `isDeveloperEmail`
(`apps/api/src/index.ts` Bull Board-гард, `modules/admin/index.ts`, `modules/admin-data/index.ts`).

### 4.2 Гейты маршрутов `modules/admin-data/index.ts`

| Маршрут | Кто | Изменение |
|---|---|---|
| `GET /admin/me` | любой залогиненный | **возвращает роль**: `{ role: "developer" \| "admin" \| null }` |
| `GET /admin/support` | `canHelpUsers` | было developer-only |
| `POST /admin/support/:id/read` | `canHelpUsers` | было developer-only |
| `POST /admin/support/:id/reply` | `canHelpUsers` | было developer-only |
| `GET /admin/workspaces` | `canHelpUsers` | было developer-only (read-only список пользователей) |
| `GET /admin/overview` | `isDeveloperEmail` | содержит MRR — остаётся у developer |
| `GET /admin/payments` | `isDeveloperEmail` | без изменений |
| `GET /admin/audit` | `isDeveloperEmail` | без изменений |
| `GET /admin/crm` | `isDeveloperEmail` | без изменений |
| `GET /admin/errors` | `isDeveloperEmail` | без изменений |
| `PATCH /admin/workspaces/:id/plan` | `isDeveloperEmail` | без изменений |

`/me` новая логика:
```ts
const role = isDeveloperEmail(user.email) ? "developer"
           : (await isSupportAdmin(user.email)) ? "admin" : null
return { role }
```

### 4.3 Управление админами (developer-only) — новый модуль `modules/admins/index.ts`, prefix `/admin/admins`

- `GET /admin/admins` → список `platform_admins` (email, grantedBy, createdAt).
- `POST /admin/admins` `{ email }` → валидировать формат, вставить `email.toLowerCase()`,
  `grantedBy = user.email`. Идемпотентно (on conflict do nothing).
- `DELETE /admin/admins/:email` → удалить по email (lowercased).

Все три — гейт `isDeveloperEmail`, 403 иначе.

## 5. Web (`apps/web`)

### 5.1 Роль вместо булева флага

- `src/lib/auth-server.ts`: `isAdminServer()` → `getPlatformRole(): Promise<"developer"|"admin"|null>`
  (читает `role` из `/admin/me`).
- `layout.tsx`: получает `role`, передаёт в `AppShell` → `AppSidebar` (заменить проп
  `isAdmin: boolean` на `role`).

### 5.2 Маршруты консолей

- `/app/developer` — гейт `role === "developer"`, иначе `notFound()`. Рендерит полный
  `AdminPanel` + новую карточку «Админы поддержки» (§6).
- **Новый** `/app/admin` — гейт `role === "developer" || role === "admin"`, иначе
  `notFound()`. Рендерит урезанную панель: **Обращения + Пользователи (чтение)**.

### 5.3 Компоненты (переиспользование, развилка A)

`AdminPanel` сейчас — один компонент, тянет всё одним `Promise.all`. Выносим две
секции в переиспользуемые под-компоненты:

- `SupportTab` — список обращений + ответ (из `AdminPanel`, тянет `/admin/support`).
- `WorkspacesTab` — список воркспейсов/пользователей (тянет `/admin/workspaces`).
  Проп `canEditPlan: boolean`: у developer показывает выпадашку смены тарифа
  (`PATCH /admin/workspaces/:id/plan`), у admin — **скрыта** (чистое чтение).
  Без пропа API всё равно вернёт 403 админу, но UI не должен показывать
  недоступное действие.

Тогда:
- `AdminPanel` (developer) собирает все вкладки, включая `SupportTab` и `WorkspacesTab`.
- **Новый** `AdminSupportPanel` (admin) собирает только `SupportTab` + `WorkspacesTab`
  и ничего больше не запрашивает (developer-данные физически не грузятся).

### 5.4 i18n (`messages/{ru,uz,en}.json`)

- Добавить подписи «Админ-консоль» для нового раздела и группы сайдбара.
- Существующие `sidebar.groupAdmin: "Developer"` / `sidebar.admin: "Developer-консоль"`
  остаются за developer.
- Сайдбар: `role === "developer"` → пункт «Developer-консоль» → `/app/developer`;
  `role === "admin"` → пункт «Админ-консоль» → `/app/admin`.

## 6. Управление админами — UI (developer-only)

В `/app/developer` карточка **«Админы поддержки»**:
- поле email + кнопка «Добавить» → `POST /admin/admins`.
- список текущих админов (email, кем/когда выдан) + «Убрать» → `DELETE /admin/admins/:email`.

## 7. Миграция прод-доступа (partner@replyra.ai)

Сейчас `partner@replyra.ai` сидит в `ADMIN_EMAILS` (`.env.deploy:5`) → это **полный
developer**. По решению — сделать его **поддержкой**:
1. Убрать `partner@replyra.ai` из `ADMIN_EMAILS` в проде (хостинг env).
2. Добавить его в `platform_admins` (через UI после деплоя, либо разовым SQL/POST).

После этого `flex27853@gmail.com` (или мой основной email) остаётся developer,
`partner@replyra.ai` — admin.

## 8. Тестирование

**API (основной фокус — там тесты чище):**
- unit: `isDeveloperEmail` (env), `isSupportAdmin` (БД), `canHelpUsers` (комбинации).
- integration (Elysia + тест-БД):
  - developer → 200 на всех маршрутах, включая `/admin/admins*`.
  - admin → 200 на `/admin/support*`, `GET /admin/workspaces`; **403** на
    `/overview`, `/payments`, `/audit`, `/crm`, `/errors`, `PATCH .../plan`, `/admin/admins*`.
  - обычный юзер → `/me` возвращает `role: null`, 403 на данных.

**Web:** проверка гейтинга по роли — developer видит полную консоль + карточку админов;
admin видит только Обращения+Пользователи; обычный юзер получает `notFound()` на обоих
маршрутах. (Учитывая известные Eden TS-ошибки в web — минимальные smoke-проверки гейтов.)

## 9. Вне scope (отдельно)

- Фикс сообщений входа «не заходит» (сейчас любая ошибка = один generic-текст;
  `night-auth-runtime.ts:246` игнорирует `error.code`). Оформить отдельным спеком.
- Перевод самого developer-уровня в БД (пока остаётся env `ADMIN_EMAILS`).
