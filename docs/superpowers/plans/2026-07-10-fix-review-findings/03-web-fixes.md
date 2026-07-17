# Web App Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Fix 6 code-review findings in `apps/web`: (1) wire the dead session-guard middleware, (2) honor the `?next=` post-login redirect with an open-redirect guard, (3) fix the agent temperature 0–100 ↔ 0–1 conversion, (4) unify the API base-URL port fallback to 3011, (5) handle `signOut()` failure in the sidebar, (6) distinguish 401 from other API errors in data loads.

**Architecture:** Bun monorepo (`bun@1.3.14` workspaces + turbo). `apps/web` is Next.js 15 App Router with next-intl (locales `uz`/`ru`/`en`, `localePrefix: "always"`, config in `apps/web/src/i18n/routing.ts`) and shadcn UI. Auth is better-auth served by the Elysia API in `apps/api` (session cookie `replyra.session_token`); the web app talks to it via Eden Treaty (`@elysiajs/eden`) clients in `apps/web/src/lib/`. Eden calls return `{ data, error }` where `error` has a numeric `.status` — HTTP errors do NOT throw; only network failures throw. There is **no toast library** — the codebase pattern for errors is an inline red banner `div` (see `LoginForm.tsx:62-66`). Protected pages live under `apps/web/src/app/[locale]/(app)/app/...`; auth pages under `apps/web/src/app/[locale]/(auth)/`.

**Tech Stack:** Next.js App Router, next-intl 4, better-auth (react client), Eden Treaty, Tailwind v4, biome, `bun test` (see existing `apps/web/src/lib/utils.test.ts` for the pattern: `import { expect, test } from "bun:test"`).

## Global Constraints

- Runtime/package manager: bun (repo pins `bun@1.3.14`; any bun >= 1.3 works). Never use npm/yarn/pnpm.
- `bun run check` (biome) at repo root must pass with **no new errors** relative to the starting commit.
- `cd apps/web && bun run check-types` (tsc --noEmit) must pass after every task.
- **No new dependencies.** Do not add toast libraries, test libraries, or anything else to any package.json.
- Do not modify `apps/api` behavior except the single port-fallback literal in Task 4.
- Conventional commits, one commit per task, ending with:
  `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`
- All commands below assume repo root `/Users/macbookpro/development/better-than-zowy-ai` unless a `cd` is shown.
- Component/middleware changes have no test infra (no React testing library, no request mocking). For those, verification = `bun run check-types` + `bun run build` + the manual-check instructions given in the task. Pure logic is unit-tested with `bun test` (TDD).

---

### Task 1: Wire the session-guard middleware (extract pure helpers, create middleware.ts)

The guard in `apps/web/src/proxy.ts` is dead code: Next.js only executes `src/middleware.ts` (or `middleware.ts` at project root), and no such file exists. **Decision (do not revisit): wire it up.** Additionally, `proxy.ts:28` currently puts the locale-prefixed pathname (e.g. `/uz/app/agents`) into `?next=`, but `LoginForm` uses the next-intl router whose `push()` re-adds the locale prefix — so the stored value must be locale-stripped or login would navigate to `/uz/uz/app/agents`. Fix that here.

**Files:**
- Create: `apps/web/src/lib/auth-redirect.ts` (pure helpers, no Next.js imports — keeps them `bun test`-able)
- Create: `apps/web/src/lib/auth-redirect.test.ts`
- Create: `apps/web/src/middleware.ts`
- Modify: `apps/web/src/proxy.ts` (use helpers, strip locale from `next`, remove `config` export — it moves to middleware.ts)

**Interfaces:**
- Produces `isAppPath(pathname: string, locales: readonly string[]): boolean`
- Produces `stripLocalePrefix(pathname: string, locales: readonly string[]): string`
- Produces `safeNextPath(raw: string | null | undefined): string` and `const DEFAULT_AFTER_LOGIN = "/app/dashboard"` (consumed by Task 2)
- Consumes `routing.locales` / `routing.defaultLocale` from `apps/web/src/i18n/routing.ts` (locales: `["uz","ru","en"]`, default `uz`)

**Steps:**

- [ ] Write the failing test file `apps/web/src/lib/auth-redirect.test.ts` with exactly this content:

```ts
import { expect, test } from "bun:test";
import {
  DEFAULT_AFTER_LOGIN,
  isAppPath,
  safeNextPath,
  stripLocalePrefix,
} from "./auth-redirect";

const LOCALES = ["uz", "ru", "en"] as const;

test("isAppPath matches locale-prefixed /app routes", () => {
  expect(isAppPath("/uz/app", LOCALES)).toBe(true);
  expect(isAppPath("/uz/app/dashboard", LOCALES)).toBe(true);
  expect(isAppPath("/en/app/agents/123/edit", LOCALES)).toBe(true);
});

test("isAppPath rejects non-app and lookalike routes", () => {
  expect(isAppPath("/uz/apple", LOCALES)).toBe(false);
  expect(isAppPath("/uz/application", LOCALES)).toBe(false);
  expect(isAppPath("/uz/login", LOCALES)).toBe(false);
  // no locale prefix: next-intl middleware redirects to /uz/... first,
  // and the guard runs again on the prefixed URL
  expect(isAppPath("/app/dashboard", LOCALES)).toBe(false);
});

test("stripLocalePrefix removes exactly one leading locale segment", () => {
  expect(stripLocalePrefix("/uz/app/agents", LOCALES)).toBe("/app/agents");
  expect(stripLocalePrefix("/ru", LOCALES)).toBe("/");
  expect(stripLocalePrefix("/app/agents", LOCALES)).toBe("/app/agents");
  expect(stripLocalePrefix("/uzbek/app", LOCALES)).toBe("/uzbek/app");
});

test("safeNextPath accepts only same-origin absolute paths", () => {
  expect(safeNextPath("/app/agents")).toBe("/app/agents");
  expect(safeNextPath("/app/agents?tab=1")).toBe("/app/agents?tab=1");
});

test("safeNextPath falls back on unsafe or missing values", () => {
  expect(safeNextPath(null)).toBe(DEFAULT_AFTER_LOGIN);
  expect(safeNextPath(undefined)).toBe(DEFAULT_AFTER_LOGIN);
  expect(safeNextPath("")).toBe(DEFAULT_AFTER_LOGIN);
  expect(safeNextPath("app/agents")).toBe(DEFAULT_AFTER_LOGIN);
  expect(safeNextPath("https://evil.com")).toBe(DEFAULT_AFTER_LOGIN);
  // protocol-relative — the open-redirect vector
  expect(safeNextPath("//evil.com")).toBe(DEFAULT_AFTER_LOGIN);
  // backslash variant browsers normalize to //
  expect(safeNextPath("/\\evil.com")).toBe(DEFAULT_AFTER_LOGIN);
});
```

- [ ] Verify it fails (module doesn't exist): run `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun test src/lib/auth-redirect.test.ts` — expect a resolution error like `Cannot find module './auth-redirect'`.
- [ ] Create `apps/web/src/lib/auth-redirect.ts` with exactly this content:

```ts
/**
 * Pure route/redirect helpers shared by the edge middleware (src/proxy.ts)
 * and the login form. No Next.js imports — unit-testable with `bun test`.
 */

export const DEFAULT_AFTER_LOGIN = "/app/dashboard";

/** True for locale-prefixed protected app routes: /{locale}/app[/...]. */
export function isAppPath(
  pathname: string,
  locales: readonly string[],
): boolean {
  return locales.some(
    (l) => pathname === `/${l}/app` || pathname.startsWith(`/${l}/app/`),
  );
}

/** "/uz/app/agents" -> "/app/agents"; "/ru" -> "/"; passthrough otherwise. */
export function stripLocalePrefix(
  pathname: string,
  locales: readonly string[],
): string {
  for (const l of locales) {
    if (pathname === `/${l}`) return "/";
    if (pathname.startsWith(`/${l}/`)) return pathname.slice(l.length + 1);
  }
  return pathname;
}

/**
 * Validate a `?next=` value against open redirects.
 * Must be a same-origin absolute path: starts with "/", but not "//" or "/\"
 * (both are treated as protocol-relative URLs by browsers).
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/")) return DEFAULT_AFTER_LOGIN;
  if (raw[1] === "/" || raw[1] === "\\") return DEFAULT_AFTER_LOGIN;
  return raw;
}
```

- [ ] Verify tests pass: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun test src/lib/auth-redirect.test.ts` — expect `7 pass, 0 fail`.
- [ ] Rewrite `apps/web/src/proxy.ts` (full new content — uses the helpers, strips the locale from `next`, drops the `config` export which moves to `middleware.ts`):

```ts
import { type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { isAppPath, stripLocalePrefix } from "./lib/auth-redirect";

const intlMiddleware = createMiddleware(routing);

// better-auth cookie name uses a dot: "replyra.session_token" (cookiePrefix: "replyra").
const SESSION_COOKIE =
  process.env.SESSION_COOKIE_NAME ?? "replyra.session_token";

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Let next-intl handle locale routing first
  const res = intlMiddleware(req);

  // Guard: any /app route requires a session cookie.
  // Strict verification happens server-side in the (app) layout.
  if (
    isAppPath(pathname, routing.locales) &&
    !req.cookies.get(SESSION_COOKIE)?.value
  ) {
    const locale =
      routing.locales.find((l) => pathname.startsWith(`/${l}`)) ??
      routing.defaultLocale;
    const loginUrl = new URL(`/${locale}/login`, req.url);
    // Locale-less path: LoginForm pushes via the next-intl router,
    // which re-adds the locale prefix.
    loginUrl.searchParams.set(
      "next",
      stripLocalePrefix(pathname, routing.locales),
    );
    return NextResponse.redirect(loginUrl);
  }

  return res;
}
```

- [ ] Create `apps/web/src/middleware.ts` with exactly this content. IMPORTANT: `config` must be a static object literal in THIS file — Next.js reads the matcher via static analysis of `src/middleware.ts` at build time and does not follow re-exports (`export { config } from "./proxy"` would be silently ignored, running the middleware on every request including `/_next/*`):

```ts
import { proxy } from "./proxy";

export default proxy;

// Must be a static literal here — Next.js cannot resolve a re-exported config.
// Matcher follows the next-intl recommendation: everything except API routes,
// Next internals, Vercel internals, and files with an extension. next-intl
// locale-prefixed paths (/uz/..., /ru/..., /en/...) all match and are first
// processed by intlMiddleware inside proxy().
export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
```

- [ ] Typecheck + full test + build: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun run check-types && bun test && bun run build` — all must succeed (build confirms Next.js accepts the middleware and matcher; look for `ƒ Middleware` in the build output route summary).
- [ ] Manual check (no middleware test infra): `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun run dev` in background, then:
  - `curl -sI http://localhost:3000/uz/app/dashboard | head -5` → expect `307` with `location: /uz/login?next=%2Fapp%2Fdashboard`
  - `curl -sI http://localhost:3000/uz/login | head -5` → expect `200` (no redirect loop)
  - `curl -sI http://localhost:3000/ | head -5` → expect `307` with `location` ending in `/uz` (intl middleware still works)
  - Kill the dev server.
- [ ] Lint gate: `cd /Users/macbookpro/development/better-than-zowy-ai && bun run check` — no new errors.
- [ ] Commit:

```
feat(web): wire session-guard middleware via src/middleware.ts

proxy.ts was dead code (Next.js only executes src/middleware.ts).
Extract pure isAppPath/stripLocalePrefix/safeNextPath helpers with unit
tests, strip the locale prefix from ?next= so the i18n router does not
double-prefix it, and declare the matcher as a static literal in
middleware.ts (Next.js cannot resolve a re-exported config).

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
```

---

### Task 2: LoginForm honors `?next=` with open-redirect guard

`apps/web/src/components/auth/LoginForm.tsx:31` always pushes `/app/dashboard`, ignoring the `?next=` param the middleware now sets. Read it via `useSearchParams()` and validate with `safeNextPath` from Task 1. NOTE: `useSearchParams()` in a client component rendered by a statically-renderable page requires a `<Suspense>` boundary, otherwise `next build` fails with `useSearchParams() should be wrapped in a suspense boundary at page "/[locale]/login"` — wrap it in the login page.

**Files:**
- Modify: `apps/web/src/components/auth/LoginForm.tsx` (:1-12, :31)
- Modify: `apps/web/src/app/[locale]/(auth)/login/page.tsx` (imports + `<LoginForm />` usage around line 25)
- Test: covered by `apps/web/src/lib/auth-redirect.test.ts` (Task 1); component wiring verified by build + manual check

**Interfaces:**
- Consumes `safeNextPath(raw: string | null | undefined): string` from `@/lib/auth-redirect`
- Consumes `useSearchParams()` from `next/navigation`

**Steps:**

- [ ] In `apps/web/src/components/auth/LoginForm.tsx`, replace the imports block:

Old (lines 3-8):
```ts
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { signIn } from "@/lib/auth-client";
import FormField from "@/components/app/FormField";
import { Loader2, ArrowRight } from "lucide-react";
```

New:
```ts
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { safeNextPath } from "@/lib/auth-redirect";
import { signIn } from "@/lib/auth-client";
import FormField from "@/components/app/FormField";
import { Loader2, ArrowRight } from "lucide-react";
```

- [ ] In the same file, add the hook. Old (lines 11-12):
```ts
  const t = useTranslations("auth");
  const router = useRouter();
```

New:
```ts
  const t = useTranslations("auth");
  const router = useRouter();
  const searchParams = useSearchParams();
```

- [ ] In the same file, replace the redirect. Old (line 31):
```ts
      router.push("/app/dashboard");
```

New:
```ts
      // Return to the page the middleware bounced from; validated against
      // open redirects (must be a same-origin absolute path).
      router.push(safeNextPath(searchParams.get("next")));
```

- [ ] In `apps/web/src/app/[locale]/(auth)/login/page.tsx`, add the Suspense boundary. Old (import at top):
```ts
import { getTranslations } from "next-intl/server";
```

New:
```ts
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
```

Old (in JSX):
```tsx
      <div className="mt-8">
        <LoginForm />
      </div>
```

New:
```tsx
      <div className="mt-8">
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
```

- [ ] Verify: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun run check-types && bun test && bun run build` — all pass (the build specifically proves the Suspense boundary is sufficient).
- [ ] Manual check instructions (requires a seeded user + running API; skip if unavailable and note it): start `bun run dev` for web and api, log out, visit `http://localhost:3000/uz/app/agents` → land on `/uz/login?next=%2Fapp%2Fagents` → sign in → land on `/uz/app/agents`. Also try `http://localhost:3000/uz/login?next=//evil.com` → after sign-in you must land on `/uz/app/dashboard`.
- [ ] Lint gate: `cd /Users/macbookpro/development/better-than-zowy-ai && bun run check` — no new errors.
- [ ] Commit:

```
fix(web): honor ?next= redirect after login with open-redirect guard

Read the next param via useSearchParams, validate with safeNextPath
(same-origin absolute paths only), fall back to /app/dashboard. Wrap
LoginForm in Suspense so useSearchParams passes static build.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
```

---

### Task 3: Fix agent temperature 0–100 ↔ 0–1 conversion (TDD)

`apps/web/src/components/app/AgentForm.tsx:52` does `Math.round(agent.temperature / 100)`, collapsing DB value 70 → 1 and 30 → 0, while the range input (lines 115-128) expects 0–1 step 0.1. Also, the save path at line 32 does `Number(fd.get("temperature")) * 100` — in JS `0.7 * 100 === 70.00000000000001`, so the write path needs `Math.round` (the round belongs on the ×100 side, not the ÷100 side). Extract both conversions into a pure tested module.

**Files:**
- Create: `apps/web/src/lib/temperature.ts`
- Create: `apps/web/src/lib/temperature.test.ts`
- Modify: `apps/web/src/components/app/AgentForm.tsx` (:9 imports, :32 save path, :52 display path)

**Interfaces:**
- Produces `toSliderTemperature(dbValue: number): number` (DB int 0–100 → slider 0–1, clamped)
- Produces `toDbTemperature(sliderValue: number): number` (slider 0–1 → DB int 0–100, rounded + clamped)
- Consumes `Agent` type from `@replyra/db/schema` (its `temperature` field is the 0–100 integer)

**Steps:**

- [ ] Write the failing test `apps/web/src/lib/temperature.test.ts` with exactly this content:

```ts
import { expect, test } from "bun:test";
import { toDbTemperature, toSliderTemperature } from "./temperature";

test("toSliderTemperature maps DB 0-100 to slider 0-1", () => {
  expect(toSliderTemperature(70)).toBe(0.7);
  expect(toSliderTemperature(30)).toBe(0.3);
  expect(toSliderTemperature(0)).toBe(0);
  expect(toSliderTemperature(100)).toBe(1);
});

test("toSliderTemperature clamps out-of-range DB values", () => {
  expect(toSliderTemperature(150)).toBe(1);
  expect(toSliderTemperature(-10)).toBe(0);
});

test("toDbTemperature maps slider 0-1 to DB integer 0-100", () => {
  // 0.7 * 100 === 70.00000000000001 in JS floats; must round to int
  expect(toDbTemperature(0.7)).toBe(70);
  expect(toDbTemperature(0.3)).toBe(30);
  expect(toDbTemperature(0)).toBe(0);
  expect(toDbTemperature(1)).toBe(100);
});

test("toDbTemperature clamps out-of-range slider values", () => {
  expect(toDbTemperature(1.5)).toBe(100);
  expect(toDbTemperature(-0.2)).toBe(0);
});

test("round-trips are stable at every slider step", () => {
  for (let db = 0; db <= 100; db += 10) {
    expect(toDbTemperature(toSliderTemperature(db))).toBe(db);
  }
});
```

- [ ] Verify it fails: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun test src/lib/temperature.test.ts` — expect `Cannot find module './temperature'`.
- [ ] Create `apps/web/src/lib/temperature.ts` with exactly this content:

```ts
/**
 * Agent temperature is stored in the DB as an integer 0-100
 * (see @replyra/db Agent.temperature); the UI slider works in 0-1.
 */

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** DB integer (0-100) -> slider value (0-1). */
export function toSliderTemperature(dbValue: number): number {
  return clamp01(dbValue / 100);
}

/** Slider value (0-1) -> DB integer (0-100). Rounds float artifacts (0.7*100). */
export function toDbTemperature(sliderValue: number): number {
  return Math.round(clamp01(sliderValue) * 100);
}
```

- [ ] Verify tests pass: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun test src/lib/temperature.test.ts` — expect `5 pass, 0 fail`.
- [ ] Wire into `apps/web/src/components/app/AgentForm.tsx`. Old (line 9):
```ts
import { api } from "@/lib/api";
```

New:
```ts
import { api } from "@/lib/api";
import { toDbTemperature, toSliderTemperature } from "@/lib/temperature";
```

Old (line 32):
```ts
      temperature: Number(fd.get("temperature")) * 100, // 0-1 → 0-100
```

New:
```ts
      temperature: toDbTemperature(Number(fd.get("temperature"))), // 0-1 → 0-100 int
```

Old (line 52):
```ts
  const temp = agent ? Math.round(agent.temperature / 100) : 0.7;
```

New:
```ts
  const temp = agent ? toSliderTemperature(agent.temperature) : 0.7;
```

- [ ] Verify: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun run check-types && bun test` — all pass. (The `temp.toFixed(1)` label at line 113 and the range input `defaultValue={temp}` at line 122 both consume a plain 0–1 number — no other changes needed.)
- [ ] Lint gate: `cd /Users/macbookpro/development/better-than-zowy-ai && bun run check` — no new errors.
- [ ] Commit:

```
fix(web): correct agent temperature 0-100/0-1 conversion

Math.round(temperature / 100) collapsed 70 to 1 and 30 to 0 on the
edit form. Extract tested toSliderTemperature/toDbTemperature helpers;
round on the x100 write path instead (0.7*100 float artifact).

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
```

---

### Task 4: Unify API base-URL fallback to port 3011

Verified ground truth: the API's real port is **3011** — `/.env.example` sets `PORT=3011` and `NEXT_PUBLIC_API_URL=http://localhost:3011`, and the live `apps/api/.env` sets `PORT=3011`. The `?? 3002` fallbacks are stale: `apps/web/src/lib/auth-client.ts:3`, `auth-server.ts:3`, `api-server.ts:5`, `components/app/Playground.tsx:10`, plus the API's own listen fallback at `apps/api/src/index.ts:18`. `apps/web/src/lib/api.ts:9` already says 3011 and stays as-is. **Decision: unify every fallback to 3011.**

**Files:**
- Modify: `apps/web/src/lib/auth-client.ts` (:3)
- Modify: `apps/web/src/lib/auth-server.ts` (:3)
- Modify: `apps/web/src/lib/api-server.ts` (:5)
- Modify: `apps/web/src/components/app/Playground.tsx` (:10)
- Modify: `apps/api/src/index.ts` (:18)

**Interfaces:** none change — only the string/number literal in each `?? "..."` fallback.

**Steps:**

- [ ] In `apps/web/src/lib/auth-client.ts`, `apps/web/src/lib/auth-server.ts`, `apps/web/src/lib/api-server.ts`, and `apps/web/src/components/app/Playground.tsx`, apply the identical one-line edit in each file:

Old:
```ts
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002";
```

New:
```ts
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3011";
```

- [ ] In `apps/api/src/index.ts`, old (line 18):
```ts
const PORT = Number(process.env.PORT ?? 3002);
```

New:
```ts
const PORT = Number(process.env.PORT ?? 3011);
```

- [ ] Verify no stale fallback remains: `grep -rn "3002" /Users/macbookpro/development/better-than-zowy-ai/apps --include="*.ts" --include="*.tsx" | grep -v node_modules` — expect **no output**.
- [ ] Verify: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun run check-types && cd ../api && bun run check-types 2>/dev/null || bunx tsc --noEmit -p /Users/macbookpro/development/better-than-zowy-ai/apps/api` (if apps/api has no check-types script, the tsc fallback covers it; if neither works because the API package relies on bun-types only, `cd /Users/macbookpro/development/better-than-zowy-ai && bun run check-types` runs turbo across all workspaces — use that).
- [ ] Lint gate: `cd /Users/macbookpro/development/better-than-zowy-ai && bun run check` — no new errors.
- [ ] Commit:

```
fix: unify API base-URL port fallback to 3011

.env.example and live envs use PORT=3011; auth-client, auth-server,
api-server, Playground, and the API listen fallback still said 3002,
breaking any setup that relies on defaults.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
```

---

### Task 5: Handle `signOut()` failure in AppSidebar

`apps/web/src/components/app/AppSidebar.tsx:77-82`: `await signOut()` has no error handling — on failure the user is still navigated to `/login` while the session stays active. The codebase has **no toast system**; the established pattern is the inline red banner (`LoginForm.tsx:62-66`). Show the existing translated message `auth.errors.generic` (present in all three locale files) inline in the sidebar footer, and only navigate on success. Note: better-auth client methods return `{ data, error }` (see `signIn.email` destructuring in `LoginForm.tsx:25`) and can also throw on network failure — handle both.

**Files:**
- Modify: `apps/web/src/components/app/AppSidebar.tsx` (:71-82 state/handler, :146-155 footer render)

**Interfaces:**
- Consumes `signOut(): Promise<{ data: unknown; error: { message?: string } | null }>` from `@/lib/auth-client` (better-auth react client). If `check-types` reveals a different return shape (e.g. `void`), keep the try/catch and drop only the `{ error }` destructure — the try/catch is the load-bearing part.

**Steps:**

- [ ] In `apps/web/src/components/app/AppSidebar.tsx`, replace the component-state/handler block. Old (lines 71-82):
```ts
  const t = useTranslations("sidebar");
  const tt = useTranslations("topbar");
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function logout() {
    setLoggingOut(true);
    await signOut();
    router.push("/login");
    router.refresh();
  }
```

New:
```ts
  const t = useTranslations("sidebar");
  const tt = useTranslations("topbar");
  const ta = useTranslations("auth");
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function logout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      const { error } = await signOut();
      if (error) throw new Error(error.message ?? "signOut failed");
      router.push("/login");
      router.refresh();
    } catch {
      // Session is still active — stay on the page and let the user retry.
      setLogoutError(ta("errors.generic"));
      setLoggingOut(false);
    }
  }
```

- [ ] In the same file, render the error under the logout button. Old (lines 146-155):
```tsx
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={logout}
              disabled={loggingOut}
              tooltip={tt("logout")}
            >
              <LogOut />
              <span>{tt("logout")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
```

New:
```tsx
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={logout}
              disabled={loggingOut}
              tooltip={tt("logout")}
            >
              <LogOut />
              <span>{tt("logout")}</span>
            </SidebarMenuButton>
            {logoutError && (
              <div
                role="alert"
                className="mt-1 rounded-lg border border-[#ff6b6b]/30 bg-[#ff6b6b]/[0.06] px-2 py-1.5 text-xs text-[#ff6b6b] group-data-[collapsible=icon]:hidden"
              >
                {logoutError}
              </div>
            )}
          </SidebarMenuItem>
```

- [ ] Verify: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun run check-types && bun run build` — pass. If `check-types` errors on the `{ error }` destructure of `signOut()`, adjust to the actual better-auth return type per the Interfaces note above and re-run.
- [ ] Manual check instructions: with web+api running and logged in, stop the API process, click "Log out" → the inline error appears, you remain on the app page, the button re-enables. Restart the API, click again → redirected to `/uz/login`.
- [ ] Lint gate: `cd /Users/macbookpro/development/better-than-zowy-ai && bun run check` — no new errors.
- [ ] Commit:

```
fix(web): handle signOut failure in sidebar logout

Failed signOut previously still navigated to /login while the session
stayed active. Wrap in try-catch, surface the existing auth generic
error inline (repo has no toast system), navigate only on success.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
```

---

### Task 6: Distinguish 401 from other API errors in data loads

Two client components swallow all load errors (`KnowledgeManager.tsx:39` and again `:49`, `BillingManager.tsx:39` — `.catch(() => {})`), and two server pages redirect to login on ANY API error (`dashboard/page.tsx:35`, `agents/page.tsx:25-28`), masking API outages as auth failures. Eden Treaty returns `{ data, error }` with `error.status: number` for HTTP errors and **throws** on network failure. New behavior: 401/403 → redirect to login; anything else → visible error state with retry (clients) or an `EmptyState` card (server pages). Add two i18n keys since nothing suitable exists in the `common` namespace.

**Files:**
- Modify: `apps/web/messages/en.json` (`common` object, after line ~265 `"mockNote"`)
- Modify: `apps/web/messages/ru.json` (same location)
- Modify: `apps/web/messages/uz.json` (same location)
- Modify: `apps/web/src/components/app/KnowledgeManager.tsx` (:12-13 imports, :33-52 refresh/effects, top of JSX)
- Modify: `apps/web/src/components/app/BillingManager.tsx` (:4-5 imports, :25-40 state/load, top of JSX)
- Modify: `apps/web/src/app/[locale]/(app)/app/dashboard/page.tsx` (:30-37)
- Modify: `apps/web/src/app/[locale]/(app)/app/agents/page.tsx` (:18, :24-28)

**Interfaces:**
- Consumes Eden Treaty error shape `{ status: number; value: unknown } | null` from `api.*.get()` responses
- Consumes `useRouter` from `@/i18n/routing` (client redirect; prepends locale automatically)
- Produces i18n keys `common.loadError`, `common.retry` in all three locales

**Steps:**

- [ ] Add the two keys to the `common` object in each messages file (after the `"mockNote"` entry; keep JSON valid — add a comma to the previous line):
  - `apps/web/messages/en.json`:
    ```json
    "loadError": "Failed to load data. Please try again.",
    "retry": "Retry"
    ```
  - `apps/web/messages/ru.json`:
    ```json
    "loadError": "Не удалось загрузить данные. Попробуйте ещё раз.",
    "retry": "Повторить"
    ```
  - `apps/web/messages/uz.json`:
    ```json
    "loadError": "Ma'lumotlarni yuklab bo'lmadi. Qayta urinib ko'ring.",
    "retry": "Qayta urinish"
    ```
- [ ] `apps/web/src/components/app/KnowledgeManager.tsx` — imports. Old (lines 12-13):
```ts
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
```

New:
```ts
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/routing";
import { api } from "@/lib/api";
```

- [ ] Same file — refresh + effects. Old (lines 24-52 region; the pieces to replace are shown):
```ts
export default function KnowledgeManager() {
  const [sources, setSources] = useState<Source[]>([]);
```
```ts
  const refresh = useCallback(async () => {
    const { data } = await api.knowledge.sources.get();
    if (data) setSources(data as Source[]);
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  // Poll while anything is still processing.
  useEffect(() => {
    const pending = sources.some(
      (s) => s.status === "pending" || s.status === "processing",
    );
    if (!pending) return;
    const t = setInterval(() => {
      refresh().catch(() => {});
    }, 3000);
    return () => clearInterval(t);
  }, [sources, refresh]);
```

New:
```ts
export default function KnowledgeManager() {
  const tc = useTranslations("common");
  const router = useRouter();
  const [sources, setSources] = useState<Source[]>([]);
  const [loadError, setLoadError] = useState(false);
```
```ts
  const refresh = useCallback(async () => {
    try {
      const { data, error } = await api.knowledge.sources.get();
      if (error) {
        // Session expired mid-use: send to login. Other errors: show state.
        if (error.status === 401 || error.status === 403) {
          router.push("/login");
          return;
        }
        setLoadError(true);
        return;
      }
      setLoadError(false);
      setSources(data as Source[]);
    } catch {
      // Network failure (Eden throws on fetch rejection)
      setLoadError(true);
    }
  }, [router]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Poll while anything is still processing.
  useEffect(() => {
    const pending = sources.some(
      (s) => s.status === "pending" || s.status === "processing",
    );
    if (!pending) return;
    const t = setInterval(() => {
      void refresh();
    }, 3000);
    return () => clearInterval(t);
  }, [sources, refresh]);
```

- [ ] Same file — render the error banner as the first child inside the root `<div className="space-y-6">` (immediately after line `    <div className="space-y-6">`):
```tsx
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-[#ff6b6b]/30 bg-[#ff6b6b]/[0.06] px-3 py-2 text-sm text-[#ff6b6b]"
        >
          <span>{tc("loadError")}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="font-medium underline underline-offset-2 hover:opacity-80"
          >
            {tc("retry")}
          </button>
        </div>
      )}
```

- [ ] `apps/web/src/components/app/BillingManager.tsx` — imports. Old (lines 4-5):
```ts
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
```

New:
```ts
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "@/i18n/routing";
import { api } from "@/lib/api";
```

- [ ] Same file — state + load. Old (lines 24-40):
```ts
export default function BillingManager({ locale }: { locale: "uz" | "ru" | "en" }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [sub, setSub] = useState<Sub | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([
      api.billing.plans.get(),
      api.billing.subscription.get(),
    ]);
    if (p.data) setPlans(p.data.plans as Plan[]);
    if (s.data) setSub(s.data as Sub);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);
```

New:
```ts
export default function BillingManager({ locale }: { locale: "uz" | "ru" | "en" }) {
  const tc = useTranslations("common");
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [sub, setSub] = useState<Sub | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([
        api.billing.plans.get(),
        api.billing.subscription.get(),
      ]);
      const unauthorized = [p.error, s.error].some(
        (e) => e && (e.status === 401 || e.status === 403),
      );
      if (unauthorized) {
        router.push("/login");
        return;
      }
      if (p.error || s.error) {
        setLoadError(true);
        return;
      }
      setLoadError(false);
      if (p.data) setPlans(p.data.plans as Plan[]);
      if (s.data) setSub(s.data as Sub);
    } catch {
      // Network failure (Eden throws on fetch rejection)
      setLoadError(true);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);
```

- [ ] Same file — render the identical error banner (same JSX as KnowledgeManager but `onClick={() => void load()}`) as the first child inside the root `<div className="space-y-8">`.
- [ ] `apps/web/src/app/[locale]/(app)/app/dashboard/page.tsx` — Old (lines 30-37):
```ts
  const t = await getTranslations("dashboard");
  const format = await getFormatter();

  const api = await serverApi();
  const { data, error } = await api.metrics.overview.get();
  if (error) redirect(`/${locale}/login`);

  const { kpis, trend, activity } = data;
```

New:
```ts
  const t = await getTranslations("dashboard");
  const tc = await getTranslations("common");
  const format = await getFormatter();

  const api = await serverApi();
  const { data, error } = await api.metrics.overview.get();
  if (error) {
    // Only auth failures go to login; anything else is an API problem.
    if (error.status === 401 || error.status === 403) {
      redirect(`/${locale}/login`);
    }
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("welcome", { name: user.name ?? "" })}
          subtitle={t("subtitle")}
        />
        <EmptyState title={tc("loadError")} />
      </div>
    );
  }

  const { kpis, trend, activity } = data;
```

  And add the import at the top alongside the other component imports:
```ts
import EmptyState from "@/components/app/EmptyState";
```

- [ ] `apps/web/src/app/[locale]/(app)/app/agents/page.tsx` — Old (lines 18 and 24-28):
```ts
  const t = await getTranslations("agents");
```
```ts
  const api = await serverApi();
  const { data: agents, error } = await api.agents.get();
  if (error) {
    // 401/403 — no workspace or session; redirect to login
    redirect(`/${locale}/login`);
  }
```

New:
```ts
  const t = await getTranslations("agents");
  const tc = await getTranslations("common");
```
```ts
  const api = await serverApi();
  const { data: agents, error } = await api.agents.get();
  if (error) {
    // Only auth failures go to login; anything else is an API problem.
    if (error.status === 401 || error.status === 403) {
      redirect(`/${locale}/login`);
    }
    return (
      <div>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState icon={<Bot className="h-6 w-6" />} title={tc("loadError")} />
      </div>
    );
  }
```

  (`EmptyState`, `PageHeader`, and `Bot` are already imported in this file.)
- [ ] Verify JSON is valid: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && for f in messages/*.json; do bun -e "JSON.parse(require('fs').readFileSync('$f','utf8'))" && echo "$f ok"; done` — three `ok` lines.
- [ ] Verify: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun run check-types && bun test && bun run build` — all pass. If `check-types` flags `error.status` narrowing on the Eden error union, compare with a `Number(error.status)` cast only as a last resort and prefer the typed union.
- [ ] Manual check instructions: with web running but the API stopped, visit `/uz/app/dashboard` while holding a valid session cookie → the dashboard shows PageHeader + "Failed to load data" card instead of bouncing to login; `/uz/app/knowledge` and `/uz/app/billing` show the inline banner with a working Retry after restarting the API. With an invalid/expired cookie and API running, all pages still land on `/uz/login`.
- [ ] Lint gate: `cd /Users/macbookpro/development/better-than-zowy-ai && bun run check` — no new errors.
- [ ] Commit:

```
fix(web): distinguish 401 from other API errors in data loads

Knowledge/Billing managers silently swallowed load errors; dashboard
and agents pages redirected to login on ANY API error, masking outages
as auth failures. Now 401/403 redirects to login, everything else
renders an inline error state with retry (clients) or an EmptyState
card (server pages). Adds common.loadError/common.retry i18n keys.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
```

---

## Final verification (after all tasks)

- [ ] `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun test` — expect at least 14 pass (2 existing utils + 7 auth-redirect + 5 temperature), 0 fail.
- [ ] `cd /Users/macbookpro/development/better-than-zowy-ai && bun run check-types && bun run check` — both clean.
- [ ] `cd /Users/macbookpro/development/better-than-zowy-ai/apps/web && bun run build` — succeeds, route summary shows `ƒ Middleware`.
- [ ] `git log --oneline -6` — six conventional commits, one per task.
