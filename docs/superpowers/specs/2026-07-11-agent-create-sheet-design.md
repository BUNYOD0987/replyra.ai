# Agent Creation in a Sheet

**Date:** 2026-07-11
**Status:** Approved

## Goal

Agent creation opens in a right-side Sheet (shadcn) instead of navigating to the `/app/agents/new` page, so it can be triggered from both the Agents page and the Workflow Builder page without leaving context.

## Decisions (confirmed with user)

- Local sheets on the two pages (no global shell mount, no URL param).
- Edit stays a separate page (`/app/agents/[id]/edit`) — unchanged.
- `/app/agents/new` page remains (topbar Quick Create and deep links keep working).

## Design

1. **`AgentForm`** (`apps/web/src/components/app/AgentForm.tsx`) gains optional props:
   - `onSuccess?: () => void` — called after a successful create/update instead of the default `router.push("/app/agents"); router.refresh()`.
   - `onCancel?: () => void` — called by the Cancel button instead of the default `router.push("/app/agents")`.
   - `frameless?: boolean` — drops the card chrome (`rounded-2xl border bg-card shadow-xs p-6`) leaving `space-y-5`, for embedding in a Sheet.
   Defaults preserve current behavior exactly — the edit page and `/app/agents/new` are not touched.

2. **`NewAgentSheet`** (new client component `apps/web/src/components/app/NewAgentSheet.tsx`):
   - Props: `{ label: string }`.
   - Renders the primary pill trigger button (Plus icon + label) and a `Sheet` with `SheetContent side="right"` (`w-full sm:max-w-lg`, `overflow-y-auto`), `SheetHeader`/`SheetTitle` = `agents.newTitle`.
   - Contains `<AgentForm frameless onSuccess={close + router.refresh()} onCancel={close} />`.

3. **Agents page** (`(app)/app/agents/page.tsx`): both "new agent" Links (header action, empty state) become `<NewAgentSheet label={t("new")} />`.

4. **Workflow page** (`(app)/app/workflow/page.tsx`): empty-state action becomes `<NewAgentSheet label={t("newAgent")} />`. The hardcoded Uzbek strings ("Avval agent yarating", "Workflow Builder ishlashi uchun kamida bitta agent kerak.", "Yangi agent") move to i18n keys `workflowB.emptyTitle`, `workflowB.emptyDesc`, `workflowB.newAgent` in en/ru/uz. After creation, `router.refresh()` re-renders the server page → FlowEditor appears.

## Verification

- `cd apps/web && bun run build` passes.
- Browser: sheet opens on both pages, agent creates successfully, sheet closes, agents list/workflow editor appear without full navigation; `/app/agents/new` and edit page still work.

## Out of scope

- Edit-in-sheet, global sheet in shell, URL-param deep-linking to the sheet, topbar Quick Create rewiring.
