# Support-Admin Role Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a second, limited platform tier — `admin` (support staff who help users) — beneath the existing `developer` tier, managed by developers from the console and stored in the DB.

**Architecture:** `developer` stays an env-list (`ADMIN_EMAILS`) with full access. A new DB table `platform_admins` (keyed by email) defines `admin`. API authorization gains `isSupportAdmin`/`canHelpUsers`/`platformRole`; support + read-only workspaces open to `canHelpUsers`, everything financial/destructive stays developer-only. Web adds a `/app/admin` console (support tabs only) and role-based sidebar. `developer ⊇ admin`.

**Tech Stack:** Bun, Elysia (API), Drizzle ORM + Postgres, better-auth (sessions), Next.js App Router + next-intl (web).

## Global Constraints

- Runtime is **Bun**; API tests run with `bun test` against a **running API** (`API_URL`, default `http://localhost:3002`) sharing the **same `DATABASE_URL`** as the test process. Run test files individually: `bun test apps/api/tests/<file>.test.ts`.
- Emails are **always stored and compared lowercased**.
- `developer ⊇ admin`: a developer passes every `admin` check.
- `ADMIN_EMAILS` (env) = developer tier; read at call time by `isDeveloperEmail`.
- **Web has no test runner** (no `test` script in `apps/web`). Web tasks are verified by `bun run check-types` (do not increase the error count on touched files — the repo has known preexisting Eden TS errors) plus `next dev` manual click-through. No web unit tests.
- i18n changes must be applied to **all three** locale files: `apps/web/messages/{ru,uz,en}.json`.
- Never import from `apps/web/src/lib/auth-server.ts` (server-only, imports `next/headers`) into a `"use client"` component — even a type import pulls the module. Shared role type lives in a client-safe file.

---

### Task 1: DB — `platform_admins` table + migration

**Files:**
- Create: `packages/db/src/schema/admins.ts`
- Modify: `packages/db/src/schema/index.ts` (add barrel export)
- Generate: `packages/db/drizzle/0018_*.sql` (via drizzle-kit)

**Interfaces:**
- Produces: `schema.platformAdmins` table with columns `email` (PK, text, lowercased), `grantedBy` (text, not null), `createdAt` (timestamptz, default now). Type `PlatformAdmin`.

- [ ] **Step 1: Create the schema file**

`packages/db/src/schema/admins.ts`:
```ts
import { pgTable, text, timestamp } from "drizzle-orm/pg-core"

/* ── Ops: платформенные админы поддержки (уровень ниже developer) ──
 * Кто в этой таблице — видит обращения и пользователей (чтение), но не
 * деньги/аудит/тарифы/очереди. Developer (ADMIN_EMAILS) управляет списком. */
export const platformAdmins = pgTable("platform_admins", {
  // email в нижнем регистре — как ключ доступа, ровно как ADMIN_EMAILS.
  email: text("email").primaryKey(),
  grantedBy: text("granted_by").notNull(), // email developer'а, кто выдал
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})

export type PlatformAdmin = typeof platformAdmins.$inferSelect
```

- [ ] **Step 2: Add the barrel export**

In `packages/db/src/schema/index.ts`, add after the `export * from "./audit"` line:
```ts
export * from "./admins"
```

- [ ] **Step 3: Generate the migration**

Run: `cd packages/db && bun run generate`
Expected: a new file `packages/db/drizzle/0018_*.sql` is created containing `CREATE TABLE "platform_admins"`, and `drizzle/meta/_journal.json` gains a `0018` entry.

- [ ] **Step 4: Apply the migration to the local DB**

Run: `cd packages/db && bun run migrate`
Expected: exits 0; the `platform_admins` table now exists. Verify: `bun run studio` (optional) or a quick `psql`/query shows the table.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/schema/admins.ts packages/db/src/schema/index.ts packages/db/drizzle/
git commit -m "feat(db): platform_admins table — support-admin tier"
```

---

### Task 2: API — authorization helpers (`isDeveloperEmail`, `isSupportAdmin`, `canHelpUsers`, `platformRole`)

**Files:**
- Modify: `apps/api/src/lib/admin.ts`
- Modify: `apps/api/src/index.ts:138` (rename `isAdminEmail` → `isDeveloperEmail` in the Bull Board guard)
- Modify: `apps/api/src/modules/admin-data/index.ts` (rename the import + all `isAdminEmail(` call sites → `isDeveloperEmail(`, mechanical — gate *changes* come in Task 3)
- Create: `apps/api/tests/admin-auth.test.ts`

**Interfaces:**
- Produces:
  - `isDeveloperEmail(email?: string | null): boolean`
  - `isSupportAdmin(email?: string | null): Promise<boolean>`
  - `canHelpUsers(email?: string | null): Promise<boolean>`
  - `type PlatformRole = "developer" | "admin" | null`
  - `platformRole(email?: string | null): Promise<PlatformRole>`

- [ ] **Step 1: Write the failing tests**

`apps/api/tests/admin-auth.test.ts`:
```ts
import { afterAll, expect, test } from "bun:test"
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { canHelpUsers, isDeveloperEmail, isSupportAdmin, platformRole } from "../src/lib/admin"

const saEmail = `sa-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`

afterAll(async () => {
  await db.delete(schema.platformAdmins).where(eq(schema.platformAdmins.email, saEmail))
})

test("isDeveloperEmail: matches ADMIN_EMAILS case-insensitively", () => {
  process.env.ADMIN_EMAILS = "Boss@Replyra.ai, other@x.com"
  expect(isDeveloperEmail("boss@replyra.ai")).toBe(true)
  expect(isDeveloperEmail("BOSS@replyra.ai")).toBe(true)
  expect(isDeveloperEmail("nope@x.com")).toBe(false)
  expect(isDeveloperEmail(null)).toBe(false)
})

test("isSupportAdmin: true only when a row exists (lowercased)", async () => {
  expect(await isSupportAdmin(saEmail)).toBe(false)
  await db.insert(schema.platformAdmins).values({ email: saEmail, grantedBy: "boss@replyra.ai" })
  expect(await isSupportAdmin(saEmail.toUpperCase())).toBe(true)
})

test("canHelpUsers: developer OR support-admin", async () => {
  process.env.ADMIN_EMAILS = "boss@replyra.ai"
  expect(await canHelpUsers("boss@replyra.ai")).toBe(true) // developer
  expect(await canHelpUsers(saEmail)).toBe(true) // support-admin
  expect(await canHelpUsers("random@x.com")).toBe(false)
})

test("platformRole: developer wins over admin, else null", async () => {
  process.env.ADMIN_EMAILS = saEmail // same email is both dev(env) and in table
  expect(await platformRole(saEmail)).toBe("developer")
  process.env.ADMIN_EMAILS = "boss@replyra.ai"
  expect(await platformRole(saEmail)).toBe("admin")
  expect(await platformRole("random@x.com")).toBe(null)
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun test apps/api/tests/admin-auth.test.ts`
Expected: FAIL — `isDeveloperEmail`/`isSupportAdmin`/`canHelpUsers`/`platformRole` are not exported.

- [ ] **Step 3: Rewrite `apps/api/src/lib/admin.ts`**

```ts
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"

/**
 * Двухуровневый гейт платформы.
 *
 * developer — email в ADMIN_EMAILS (env). Полный доступ; единственный, кто
 * управляет админами. admin — запись в platform_admins (БД). developer ⊇ admin.
 */
export function isDeveloperEmail(email: string | undefined | null): boolean {
  if (!email) return false
  const devs = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return devs.includes(email.toLowerCase())
}

export async function isSupportAdmin(email: string | undefined | null): Promise<boolean> {
  if (!email) return false
  const [row] = await db
    .select({ email: schema.platformAdmins.email })
    .from(schema.platformAdmins)
    .where(eq(schema.platformAdmins.email, email.toLowerCase()))
    .limit(1)
  return Boolean(row)
}

/** Может помогать пользователям: developer ИЛИ admin. */
export async function canHelpUsers(email: string | undefined | null): Promise<boolean> {
  return isDeveloperEmail(email) || (await isSupportAdmin(email))
}

export type PlatformRole = "developer" | "admin" | null

export async function platformRole(email: string | undefined | null): Promise<PlatformRole> {
  if (isDeveloperEmail(email)) return "developer"
  if (await isSupportAdmin(email)) return "admin"
  return null
}
```

- [ ] **Step 4: Rename callers so the build stays green**

In `apps/api/src/index.ts`: change the import `import { isAdminEmail } from "./lib/admin"` → `import { isDeveloperEmail } from "./lib/admin"`, and line ~138 `if (!isAdminEmail(session.user.email))` → `if (!isDeveloperEmail(session.user.email))`.

In `apps/api/src/modules/admin-data/index.ts`: change the import `import { isAdminEmail } from "../../lib/admin"` → `import { isDeveloperEmail } from "../../lib/admin"`, and replace **every** `isAdminEmail(` with `isDeveloperEmail(` (mechanical; `/me` and all gates — the semantic gate changes happen in Task 3).

- [ ] **Step 5: Run tests + type-check**

Run: `bun test apps/api/tests/admin-auth.test.ts`
Expected: PASS (4 tests).
Run: `cd apps/api && bun run check-types`
Expected: no `isAdminEmail`-related errors.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/lib/admin.ts apps/api/src/index.ts apps/api/src/modules/admin-data/index.ts apps/api/tests/admin-auth.test.ts
git commit -m "feat(api): two-tier auth helpers — isDeveloperEmail/isSupportAdmin/canHelpUsers"
```

---

### Task 3: API — `/admin/me` returns role; open support + workspaces to `canHelpUsers`

**Files:**
- Modify: `apps/api/src/modules/admin-data/index.ts`
- Create: `apps/api/tests/admin-support-tier.test.ts`

**Interfaces:**
- Consumes: `canHelpUsers`, `platformRole` (Task 2); `schema.platformAdmins` (Task 1).
- Produces: `GET /admin/me` → `{ role: "developer" | "admin" | null }`. `/admin/support`, `/admin/support/:id/read`, `/admin/support/:id/reply`, `GET /admin/workspaces` gated by `canHelpUsers`. All others stay `isDeveloperEmail`.

- [ ] **Step 1: Write the failing HTTP tests**

`apps/api/tests/admin-support-tier.test.ts`:
```ts
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import {
  API_URL, afterAll, beforeAll, cleanupByEmail, cookieValue, expect, register, test, testEmail,
} from "./helpers"

let adminEmail: string
let adminCookie: string
let userEmail: string
let userCookie: string

beforeAll(async () => {
  adminEmail = testEmail()
  adminCookie = cookieValue((await register(adminEmail)).cookie)
  await db.insert(schema.platformAdmins).values({
    email: adminEmail.toLowerCase(),
    grantedBy: "boss@replyra.ai",
  })
  userEmail = testEmail()
  userCookie = cookieValue((await register(userEmail)).cookie)
})

afterAll(async () => {
  await db.delete(schema.platformAdmins).where(eq(schema.platformAdmins.email, adminEmail.toLowerCase()))
  await cleanupByEmail(adminEmail)
  await cleanupByEmail(userEmail)
})

test("/admin/me → role 'admin' for a support-admin", async () => {
  const res = await fetch(`${API_URL}/admin/me`, { headers: { cookie: adminCookie } })
  expect(res.status).toBe(200)
  expect((await res.json()).role).toBe("admin")
})

test("/admin/me → role null for a plain user", async () => {
  const res = await fetch(`${API_URL}/admin/me`, { headers: { cookie: userCookie } })
  expect((await res.json()).role).toBe(null)
})

test("support-admin CAN read support and workspaces", async () => {
  for (const path of ["/admin/support", "/admin/workspaces"]) {
    const res = await fetch(`${API_URL}${path}`, { headers: { cookie: adminCookie } })
    expect(res.status).toBe(200)
  }
})

test("support-admin is 403 on developer-only data", async () => {
  for (const path of ["/admin/overview", "/admin/payments", "/admin/audit", "/admin/crm", "/admin/errors"]) {
    const res = await fetch(`${API_URL}${path}`, { headers: { cookie: adminCookie } })
    expect(res.status).toBe(403)
  }
})

test("plain user is 403 on support", async () => {
  const res = await fetch(`${API_URL}/admin/support`, { headers: { cookie: userCookie } })
  expect(res.status).toBe(403)
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun test apps/api/tests/admin-support-tier.test.ts` (with the API server running)
Expected: FAIL — `/admin/me` returns `{ isAdmin: ... }` not `{ role }`; support/workspaces still 403 for the admin.

- [ ] **Step 3: Update `/admin/me` and the two gates**

In `apps/api/src/modules/admin-data/index.ts`:

1. Add to the imports from `../../lib/admin`: `canHelpUsers`, `platformRole` (keep `isDeveloperEmail`):
```ts
import { canHelpUsers, isDeveloperEmail, platformRole } from "../../lib/admin"
```

2. Replace the `/me` route (currently returns `{ isAdmin }`):
```ts
  /** Any signed-in user: their platform role. Drives the UI gate. */
  .get("/me", async ({ user }) => ({ role: await platformRole(user.email) }), { auth: true })
```

3. In `GET /workspaces`, `GET /support`, `POST /support/:id/read`, `POST /support/:id/reply`, change the guard from `if (!isDeveloperEmail(user.email))` to the async support gate:
```ts
      if (!(await canHelpUsers(user.email))) {
        set.status = 403
        return { error: "forbidden" }
      }
```
Leave `/overview`, `/payments`, `/audit`, `/crm`, `/errors`, `PATCH /workspaces/:id/plan` on `isDeveloperEmail` unchanged.

- [ ] **Step 4: Run tests + type-check**

Run: `bun test apps/api/tests/admin-support-tier.test.ts`
Expected: PASS (5 tests).
Run: `cd apps/api && bun run check-types` → clean.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/admin-data/index.ts apps/api/tests/admin-support-tier.test.ts
git commit -m "feat(api): /admin/me returns role; support+workspaces open to support-admins"
```

---

### Task 4: API — admin-management routes (`/admin/admins`), developer-only

**Files:**
- Create: `apps/api/src/modules/admins/index.ts`
- Modify: `apps/api/src/index.ts` (import + `.use(adminsModule)` next to `adminDataModule`)
- Create: `apps/api/tests/admins-manage.test.ts`

**Interfaces:**
- Consumes: `isDeveloperEmail` (Task 2), `schema.platformAdmins` (Task 1), `authPlugin`.
- Produces: `GET /admin/admins` (list), `POST /admin/admins {email}` (add), `DELETE /admin/admins/:email` (remove) — all developer-only.

- [ ] **Step 1: Write the failing tests**

`apps/api/tests/admins-manage.test.ts`:
```ts
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import {
  API_URL, afterAll, beforeAll, cleanupByEmail, cookieValue, expect, register, test, testEmail,
} from "./helpers"

// Non-developer (a support-admin) must NOT manage admins.
let saEmail: string
let saCookie: string
const target = `target-${Date.now()}@example.test`

beforeAll(async () => {
  saEmail = testEmail()
  saCookie = cookieValue((await register(saEmail)).cookie)
  await db.insert(schema.platformAdmins).values({ email: saEmail.toLowerCase(), grantedBy: "boss@replyra.ai" })
})

afterAll(async () => {
  await db.delete(schema.platformAdmins).where(eq(schema.platformAdmins.email, saEmail.toLowerCase()))
  await db.delete(schema.platformAdmins).where(eq(schema.platformAdmins.email, target))
  await cleanupByEmail(saEmail)
})

test("support-admin is 403 on GET/POST/DELETE /admin/admins", async () => {
  const get = await fetch(`${API_URL}/admin/admins`, { headers: { cookie: saCookie } })
  expect(get.status).toBe(403)
  const post = await fetch(`${API_URL}/admin/admins`, {
    method: "POST",
    headers: { cookie: saCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ email: target }),
  })
  expect(post.status).toBe(403)
  const del = await fetch(`${API_URL}/admin/admins/${target}`, { method: "DELETE", headers: { cookie: saCookie } })
  expect(del.status).toBe(403)
})

// Developer happy-path — requires the API server to run with ADMIN_EMAILS
// containing this fixture email. Skips (with a warning) otherwise, so the
// suite stays green in envs that don't set it.
const DEV = "dev-fixture@replyra.test"
test("developer can add, list, and remove an admin", async () => {
  const devCookie = cookieValue((await register(DEV)).cookie)
  const me = await fetch(`${API_URL}/admin/me`, { headers: { cookie: devCookie } })
  const role = (await me.json()).role
  if (role !== "developer") {
    console.warn(`[skip] set ADMIN_EMAILS to include ${DEV} to exercise the developer path`)
    await cleanupByEmail(DEV)
    return
  }
  const add = await fetch(`${API_URL}/admin/admins`, {
    method: "POST",
    headers: { cookie: devCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ email: target.toUpperCase() }),
  })
  expect(add.status).toBe(200)
  const list = await (await fetch(`${API_URL}/admin/admins`, { headers: { cookie: devCookie } })).json()
  expect(list.some((r: { email: string }) => r.email === target)).toBe(true) // stored lowercased
  const del = await fetch(`${API_URL}/admin/admins/${target}`, { method: "DELETE", headers: { cookie: devCookie } })
  expect(del.status).toBe(200)
  await cleanupByEmail(DEV)
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun test apps/api/tests/admins-manage.test.ts`
Expected: FAIL — routes 404 (module not registered).

- [ ] **Step 3: Create the module**

`apps/api/src/modules/admins/index.ts`:
```ts
import { db, schema } from "@replyra/db"
import { desc, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { isDeveloperEmail } from "../../lib/admin"
import { authPlugin } from "../auth/plugin"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** Управление support-админами. Только developer (ADMIN_EMAILS). */
export const adminsModule = new Elysia({ prefix: "/admin", tags: ["admin"] })
  .use(authPlugin)
  .get(
    "/admins",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      return db.select().from(schema.platformAdmins).orderBy(desc(schema.platformAdmins.createdAt))
    },
    { auth: true },
  )
  .post(
    "/admins",
    async ({ user, body, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const email = body.email.trim().toLowerCase()
      if (!EMAIL_RE.test(email)) {
        set.status = 400
        return { error: "invalid_email" }
      }
      await db
        .insert(schema.platformAdmins)
        .values({ email, grantedBy: user.email.toLowerCase() })
        .onConflictDoNothing()
      return { ok: true, email }
    },
    { auth: true, body: t.Object({ email: t.String({ minLength: 3, maxLength: 200 }) }) },
  )
  .delete(
    "/admins/:email",
    async ({ user, params, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      await db
        .delete(schema.platformAdmins)
        .where(eq(schema.platformAdmins.email, params.email.toLowerCase()))
      return { ok: true }
    },
    { auth: true, params: t.Object({ email: t.String() }) },
  )
```

- [ ] **Step 4: Register the module**

In `apps/api/src/index.ts`: add `import { adminsModule } from "./modules/admins"` next to the other module imports, and add `.use(adminsModule)` immediately after `.use(adminDataModule)` (line ~162).

- [ ] **Step 5: Run tests + type-check**

Run: `bun test apps/api/tests/admins-manage.test.ts`
Expected: PASS (the 403 test always; the developer test passes or logs `[skip]`).
Run: `cd apps/api && bun run check-types` → clean.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/admins/index.ts apps/api/src/index.ts apps/api/tests/admins-manage.test.ts
git commit -m "feat(api): developer-only /admin/admins management routes"
```

---

### Task 5: Web — role plumbing (`getPlatformRole`) + sidebar + i18n

**Files:**
- Create: `apps/web/src/lib/platform-role.ts` (client-safe role type)
- Modify: `apps/web/src/lib/auth-server.ts` (`isAdminServer` → `getPlatformRole`)
- Modify: `apps/web/src/app/[locale]/(app)/layout.tsx`
- Modify: `apps/web/src/components/app/AppShell.tsx`
- Modify: `apps/web/src/components/app/AppSidebar.tsx`
- Modify: `apps/web/messages/{ru,uz,en}.json`

**Interfaces:**
- Produces: `type PlatformRole = "developer" | "admin" | null` (from `platform-role.ts`); `getPlatformRole(): Promise<PlatformRole>`; `AppShell`/`AppSidebar` take `role: PlatformRole` (replacing `isAdmin`).

- [ ] **Step 1: Client-safe role type**

`apps/web/src/lib/platform-role.ts`:
```ts
// Client-safe: no next/headers import, so "use client" components can import it.
export type PlatformRole = "developer" | "admin" | null
```

- [ ] **Step 2: Replace `isAdminServer` with `getPlatformRole`**

In `apps/web/src/lib/auth-server.ts`: add `import type { PlatformRole } from "./platform-role"` and replace the `isAdminServer` function with:
```ts
/**
 * Роль текущего пользователя на платформе. Спрашивает API (`/admin/me`), где
 * живёт источник истины (ADMIN_EMAILS + platform_admins). null — если не залогинен,
 * ошибка, или обычный пользователь.
 */
export async function getPlatformRole(): Promise<PlatformRole> {
  const store = await cookies()
  const cookie = store.get("replyra.session_token") ?? store.get("better-auth.session_token")
  if (!cookie) return null
  try {
    const res = await fetch(`${API_URL}/admin/me`, {
      headers: { cookie: `${cookie.name}=${cookie.value}` },
      cache: "no-store",
    })
    if (!res.ok) return null
    const data = await res.json()
    return (data?.role ?? null) as PlatformRole
  } catch {
    return null
  }
}
```

- [ ] **Step 3: Layout passes `role`**

In `apps/web/src/app/[locale]/(app)/layout.tsx`: change the import `{ getUser, isAdminServer }` → `{ getUser, getPlatformRole }`; replace `const isAdmin = await isAdminServer()` with `const role = await getPlatformRole()`; change `<AppShell ... isAdmin={isAdmin}>` → `<AppShell ... role={role}>`.

- [ ] **Step 4: AppShell forwards `role`**

In `apps/web/src/components/app/AppShell.tsx`: add `import type { PlatformRole } from "@/lib/platform-role"`; replace the `isAdmin = false` prop (and its `isAdmin?: boolean` type) with `role = null` / `role?: PlatformRole`; pass `role={role}` to `<AppSidebar ... />`.

- [ ] **Step 5: AppSidebar renders the right console link**

In `apps/web/src/components/app/AppSidebar.tsx`:
- add `import type { PlatformRole } from "@/lib/platform-role"`;
- replace the `isAdmin = false` prop and `isAdmin?: boolean` type with `role = null` / `role?: PlatformRole`;
- replace the `{isAdmin && ( ... )}` admin group (around lines 151-168) with a role-branched group:
```tsx
        {role === "developer" && (
          <SidebarGroup>
            <SidebarGroupLabel>{t("groupAdmin")}</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={pathname.startsWith("/app/developer")} tooltip={t("admin")}>
                  <Link href="/app/developer"><ShieldCheck /><span>{t("admin")}</span></Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        )}
        {role === "admin" && (
          <SidebarGroup>
            <SidebarGroupLabel>{t("groupSupport")}</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={pathname.startsWith("/app/admin")} tooltip={t("supportConsole")}>
                  <Link href="/app/admin"><ShieldCheck /><span>{t("supportConsole")}</span></Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        )}
```

- [ ] **Step 6: i18n — add sidebar + page keys in all three locales**

In each of `apps/web/messages/{ru,uz,en}.json`, add to the `sidebar` object two keys, and add a new top-level `adminSupport` namespace:

ru.json — `sidebar`: `"groupSupport": "Поддержка"`, `"supportConsole": "Админ-консоль"`; new namespace:
```json
"adminSupport": { "title": "Админ-консоль", "subtitle": "Обращения пользователей и список рабочих пространств" }
```
uz.json — `sidebar`: `"groupSupport": "Qo'llab-quvvatlash"`, `"supportConsole": "Admin-konsol"`; namespace:
```json
"adminSupport": { "title": "Admin-konsol", "subtitle": "Foydalanuvchi murojaatlari va ish maydonlari ro'yxati" }
```
en.json — `sidebar`: `"groupSupport": "Support"`, `"supportConsole": "Admin console"`; namespace:
```json
"adminSupport": { "title": "Admin console", "subtitle": "User requests and the workspace list" }
```

- [ ] **Step 7: Verify**

Run: `cd apps/web && bun run check-types` — no NEW errors on the five touched files vs baseline.
Manual (`next dev`): a developer account still shows the "Developer-консоль" sidebar link → `/app/developer` works; a plain account shows no admin link. (The `/app/admin` route lands in Task 7.)

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/lib/platform-role.ts apps/web/src/lib/auth-server.ts apps/web/src/app/ apps/web/src/components/app/AppShell.tsx apps/web/src/components/app/AppSidebar.tsx apps/web/messages/
git commit -m "feat(web): platform role plumbing + role-based sidebar + i18n"
```

---

### Task 6: Web — extract `SupportTab` and `WorkspacesTab` from `AdminPanel` (no behavior change)

**Files:**
- Read fully first: `apps/web/src/components/app/AdminPanel.tsx`
- Create: `apps/web/src/components/app/admin/SupportTab.tsx`
- Create: `apps/web/src/components/app/admin/WorkspacesTab.tsx`
- Create: `apps/web/src/components/app/admin/admin-types.ts` (shared row types, moved from `AdminPanel`)
- Modify: `apps/web/src/components/app/AdminPanel.tsx` (import + render the two extracted components)

**Interfaces:**
- Produces two **presentational** components (data + callbacks in via props — no fetching inside):
  - `SupportTab({ items, onMarkRead, onReply, ... })` — the exact props are whatever state/handlers the current support section reads (`support`, `replyDrafts`, `replyOpenId`, `replyingId`, `setReplyDrafts`, `setReplyOpenId`, `markRead`, `sendReply`). Move them as props verbatim.
  - `WorkspacesTab({ rows, canEditPlan, onChangePlan, savingId, rowError })` — `canEditPlan: boolean` controls whether the plan `<select>` (current line ~407) renders; when false, show the plan as read-only text.
  - `admin-types.ts` exports the row types currently declared in `AdminPanel` (`Overview`, `Workspace`, `Payment`, `AuditEntry`, `CrmConnection`, `SupportMsg`, `PlatformErr`).

- [ ] **Step 1: Move shared types**

Cut the `type`/`interface` declarations for `Overview`, `Workspace`, `Payment`, `AuditEntry`, `CrmConnection`, `SupportMsg`, `PlatformErr` out of `AdminPanel.tsx` into `admin/admin-types.ts` and `export` each. Import them back into `AdminPanel.tsx`.

- [ ] **Step 2: Extract `WorkspacesTab`**

Create `admin/WorkspacesTab.tsx` as a presentational component. Move the workspaces-table JSX (the block rendering `rows`, including the plan `<select>` at ~line 407) verbatim into it. Add a `canEditPlan: boolean` prop: wrap the plan `<select>` in `canEditPlan ? (<select…/>) : (<span className="capitalize">{w.plan}</span>)`. Props: `{ rows, canEditPlan, onChangePlan, savingId, rowError }` (match the existing handler/state names). In `AdminPanel`, render `<WorkspacesTab rows={rows} canEditPlan onChangePlan={changePlan} savingId={savingId} rowError={rowError} />`.

- [ ] **Step 3: Extract `SupportTab`**

Create `admin/SupportTab.tsx`. Move the support-section JSX verbatim. Props: `{ items, replyDrafts, setReplyDrafts, replyOpenId, setReplyOpenId, replyingId, onMarkRead, onReply }` (match existing names). In `AdminPanel`, render `<SupportTab items={support} … />` in place of the inlined section.

- [ ] **Step 4: Verify no behavior change**

Run: `cd apps/web && bun run check-types` — no new errors.
Manual (`next dev`, developer account, `/app/developer`): the console looks and behaves **identically** — support replies, mark-read, and plan changes all still work.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/app/admin/ apps/web/src/components/app/AdminPanel.tsx
git commit -m "refactor(web): extract SupportTab + WorkspacesTab from AdminPanel (no behavior change)"
```

---

### Task 7: Web — `/app/admin` console + `AdminSupportPanel`; gate `/app/developer` to developer

**Files:**
- Create: `apps/web/src/components/app/AdminSupportPanel.tsx`
- Create: `apps/web/src/app/[locale]/(app)/app/admin/page.tsx`
- Modify: `apps/web/src/app/[locale]/(app)/app/developer/page.tsx`

**Interfaces:**
- Consumes: `SupportTab`, `WorkspacesTab`, `admin-types` (Task 6); `getPlatformRole` (Task 5); the `getJSON`/fetch helper pattern used in `AdminPanel`.
- Produces: `AdminSupportPanel` — client component that fetches only `/admin/support` and `/admin/workspaces` and renders `SupportTab` + `WorkspacesTab` with `canEditPlan={false}`.

- [ ] **Step 1: Build `AdminSupportPanel`**

`apps/web/src/components/app/AdminSupportPanel.tsx` — mirror `AdminPanel`'s fetch/reply/mark-read logic but ONLY for support + workspaces (no overview/payments/audit/crm/errors, no plan editing). Reuse the same `getJSON` helper and `SupportMsg`/`Workspace` types from `admin/admin-types`. Render `<SupportTab … />` and `<WorkspacesTab rows={rows} canEditPlan={false} … />` (no `onChangePlan`).

- [ ] **Step 2: Add the `/app/admin` page (gated)**

`apps/web/src/app/[locale]/(app)/app/admin/page.tsx`:
```tsx
import AdminSupportPanel from "@/components/app/AdminSupportPanel"
import PageHeader from "@/components/app/PageHeader"
import { getPlatformRole } from "@/lib/auth-server"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

/** Консоль поддержки. Гейт на сервере: admin или developer, иначе 404. */
export default async function AdminSupportPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const role = await getPlatformRole()
  if (role !== "admin" && role !== "developer") notFound()
  const t = await getTranslations("adminSupport")
  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <AdminSupportPanel />
    </div>
  )
}
```

- [ ] **Step 3: Gate `/app/developer` to developer only**

In `apps/web/src/app/[locale]/(app)/app/developer/page.tsx`: change the import `{ isAdminServer }` → `{ getPlatformRole }` and the guard `if (!(await isAdminServer())) notFound()` → `if ((await getPlatformRole()) !== "developer") notFound()`.

- [ ] **Step 4: Verify**

Run: `cd apps/web && bun run check-types` — no new errors.
Manual (`next dev`):
- support-admin account → sidebar shows "Админ-консоль" → `/app/admin` shows ONLY Обращения + Пользователи (plan is read-only text, no dropdown); `/app/developer` → 404.
- developer account → `/app/developer` full console works; `/app/admin` also reachable.
- plain user → both routes 404.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/app/AdminSupportPanel.tsx "apps/web/src/app/[locale]/(app)/app/admin/" "apps/web/src/app/[locale]/(app)/app/developer/page.tsx"
git commit -m "feat(web): /app/admin support console; gate /app/developer to developer"
```

---

### Task 8: Web — "Админы поддержки" management card in the developer console

**Files:**
- Create: `apps/web/src/components/app/admin/AdminsCard.tsx`
- Modify: `apps/web/src/components/app/AdminPanel.tsx` (render `<AdminsCard />`)
- Modify: `apps/web/messages/{ru,uz,en}.json` (card copy under `adminB`)

**Interfaces:**
- Consumes: `/admin/admins` GET/POST/DELETE (Task 4); the `getJSON`/fetch + `API` base pattern in `AdminPanel`.
- Produces: `AdminsCard` — lists `platform_admins`, adds by email, removes by email; developer-only surface (it only renders inside `AdminPanel`, which is developer-gated).

- [ ] **Step 1: Build `AdminsCard`**

`apps/web/src/components/app/admin/AdminsCard.tsx` — a client component: `useEffect` → `GET /admin/admins` into state `{ email, grantedBy, createdAt }[]`; an email input + "Добавить" button → `POST /admin/admins {email}` then refetch; each row a "Убрать" button → `DELETE /admin/admins/${encodeURIComponent(email)}` then refetch. Use the same `API` base + credentials pattern as the other `fetch` calls in `AdminPanel` (e.g. `fetch(\`${API}/admin/admins\`, { credentials: "include", … })`). Show `t("adminsTitle")` / `t("adminsDesc")` etc.

- [ ] **Step 2: Render it in the developer console**

In `AdminPanel.tsx`, add `<AdminsCard />` near the top of the panel (e.g. above or beside the Bull Board card at line ~628).

- [ ] **Step 3: i18n — card copy under `adminB`**

Add to `adminB` in all three locales:
- ru: `"adminsTitle": "Админы поддержки"`, `"adminsDesc": "Добавьте email — этот человек сможет отвечать на обращения и видеть пользователей, но не деньги и настройки."`, `"adminsAdd": "Добавить"`, `"adminsRemove": "Убрать"`, `"adminsEmpty": "Пока никого"`, `"adminsPlaceholder": "email@компания.uz"`.
- uz: `"adminsTitle": "Qo'llab-quvvatlash adminlari"`, `"adminsDesc": "Email qo'shing — bu odam murojaatlarga javob bera oladi va foydalanuvchilarni ko'radi, lekin pul va sozlamalarni emas."`, `"adminsAdd": "Qo'shish"`, `"adminsRemove": "Olib tashlash"`, `"adminsEmpty": "Hozircha hech kim yo'q"`, `"adminsPlaceholder": "email@kompaniya.uz"`.
- en: `"adminsTitle": "Support admins"`, `"adminsDesc": "Add an email — this person can answer requests and see users, but not money or settings."`, `"adminsAdd": "Add"`, `"adminsRemove": "Remove"`, `"adminsEmpty": "No one yet"`, `"adminsPlaceholder": "email@company.uz"`.

- [ ] **Step 4: Verify**

Run: `cd apps/web && bun run check-types` — no new errors.
Manual (developer account, `/app/developer`): add `partner@replyra.ai` via the card → appears in the list; the account, on next login, sees `/app/admin` and NOT the developer console (once removed from `ADMIN_EMAILS`, Task 9); remove → gone.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/app/admin/AdminsCard.tsx apps/web/src/components/app/AdminPanel.tsx apps/web/messages/
git commit -m "feat(web): support-admins management card in developer console"
```

---

### Task 9: Rollout — move `partner@replyra.ai` from developer to support-admin (ops, no code)

**Files:** none (production env + DB action). Document the steps in the PR description.

- [ ] **Step 1: Apply the DB migration in production**

Run the deploy's migrate step (`bun run migrate` in `packages/db` against prod `DATABASE_URL`) so `platform_admins` exists.

- [ ] **Step 2: Add partner as a support-admin**

Preferred: in `/app/developer` → "Админы поддержки" card, add `partner@replyra.ai`.
Alternative (SQL): `INSERT INTO platform_admins (email, granted_by) VALUES ('partner@replyra.ai', '<your-developer-email>') ON CONFLICT DO NOTHING;`

- [ ] **Step 3: Remove partner from the developer list**

In the prod hosting env, edit `ADMIN_EMAILS` to drop `partner@replyra.ai` (leave `flex27853@gmail.com` and/or your own email). Redeploy/restart so the API picks up the new env.

- [ ] **Step 4: Verify**

`partner@replyra.ai` logs in → sees "Админ-консоль" (`/app/admin`) with only Обращения + Пользователи, and `/app/developer` → 404. Your developer account still has the full console.

---

## Notes on scope

- **Login "не заходит" fix is out of scope** (tracked in the design doc §9): the generic error at `night-auth-runtime.ts:246` discards `error.code`. Separate spec/plan.
- **Developer tier stays env-based** (`ADMIN_EMAILS`); only the new `admin` tier is DB-managed.
