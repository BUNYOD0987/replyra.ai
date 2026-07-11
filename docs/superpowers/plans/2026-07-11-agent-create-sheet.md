# Agent Creation in a Sheet — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open agent creation in a right-side Sheet triggered from the Agents and Workflow Builder pages, without navigating away.

**Architecture:** `AgentForm` gains optional `onSuccess`/`onCancel`/`frameless` props (defaults preserve current behavior for the edit and `/app/agents/new` pages). A new client component `NewAgentSheet` renders the trigger button + Sheet + frameless AgentForm and refreshes the current route on success. The two server pages swap their `<Link href="/app/agents/new">` buttons for `<NewAgentSheet>`.

**Tech Stack:** Next.js 16 App Router, shadcn Sheet (Radix), next-intl, Eden Treaty.

**Spec:** `docs/superpowers/specs/2026-07-11-agent-create-sheet-design.md`

## Global Constraints

- Defaults of `AgentForm` MUST preserve current behavior exactly — the edit page (`/app/agents/[id]/edit`) and `/app/agents/new` are not modified and must keep working.
- `/app/agents/new` route stays (topbar Quick Create links to it).
- Every new user-facing string gets keys in ALL THREE files `apps/web/messages/{en,ru,uz}.json`.
- Verification gate: `cd apps/web && bun run build` (repo-wide Eden Treaty tsc collapse is pre-existing; tsc is NOT a gate — see main commit 82c18dd).
- Commit messages: Conventional Commits, end with `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.
- Run commands from repo root; package manager is `bun`.

---

### Task 1: AgentForm callbacks + frameless variant

**Files:**
- Modify: `apps/web/src/components/app/AgentForm.tsx`

**Interfaces:**
- Produces: `AgentForm({ agent?, onSuccess?, onCancel?, frameless? })`. `onSuccess?: () => void` replaces the default post-submit navigation; `onCancel?: () => void` replaces the Cancel navigation; `frameless?: boolean` drops the card chrome.

- [ ] **Step 1: Extend props and behavior**

In `apps/web/src/components/app/AgentForm.tsx`:

1. Replace the `Props` type and signature:

```tsx
type Props = {
  agent?: Agent; // present when editing
  /** Called after a successful create/update instead of navigating to /app/agents. */
  onSuccess?: () => void;
  /** Called by the Cancel button instead of navigating to /app/agents. */
  onCancel?: () => void;
  /** Drop the card chrome for embedding in a Sheet. */
  frameless?: boolean;
};

export default function AgentForm({ agent, onSuccess, onCancel, frameless }: Props) {
```

2. In `onSubmit`, replace the success navigation:

```tsx
      if (onSuccess) {
        onSuccess();
      } else {
        router.push("/app/agents");
        router.refresh();
      }
```

(the surrounding try/catch and error handling stay as-is).

3. Cancel button: replace `onClick={() => router.push("/app/agents")}` with

```tsx
          onClick={onCancel ?? (() => router.push("/app/agents"))}
```

4. Form wrapper class: replace the static string with

```tsx
    <form
      onSubmit={onSubmit}
      className={
        frameless
          ? "space-y-5"
          : "rounded-2xl border bg-card shadow-xs p-6 space-y-5"
      }
    >
```

- [ ] **Step 2: Verify build**

Run: `cd apps/web && bun run build`
Expected: PASS (edit page and /app/agents/new compile unchanged).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/app/AgentForm.tsx
git commit -m "feat(web): AgentForm onSuccess/onCancel/frameless props"
```

---

### Task 2: NewAgentSheet component + workflow i18n keys

**Files:**
- Create: `apps/web/src/components/app/NewAgentSheet.tsx`
- Modify: `apps/web/messages/en.json`, `apps/web/messages/ru.json`, `apps/web/messages/uz.json`

**Interfaces:**
- Consumes: `AgentForm` props from Task 1; existing i18n key `agents.newTitle`.
- Produces: `NewAgentSheet({ label })` client component; i18n keys `workflowB.emptyTitle`, `workflowB.emptyDesc`, `workflowB.newAgent` in all three locales.

- [ ] **Step 1: Create the component**

`apps/web/src/components/app/NewAgentSheet.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { Plus } from "lucide-react";
import AgentForm from "@/components/app/AgentForm";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export default function NewAgentSheet({ label }: { label: string }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors">
        <Plus className="h-4 w-4" />
        {label}
      </SheetTrigger>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{t("newTitle")}</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-6">
          <AgentForm
            frameless
            onSuccess={() => {
              setOpen(false);
              router.refresh();
            }}
            onCancel={() => setOpen(false)}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
```

Note: check `SheetHeader` in `apps/web/src/components/ui/sheet.tsx` for its own padding (`p-4` etc.) and align the inner div's horizontal padding with it so the form lines up with the title.

- [ ] **Step 2: Add i18n keys**

Inside the existing `"workflowB"` object of each messages file (keep existing keys):

ru.json:
```json
"emptyTitle": "Сначала создайте агента",
"emptyDesc": "Для работы Workflow Builder нужен хотя бы один агент.",
"newAgent": "Новый агент"
```

en.json:
```json
"emptyTitle": "Create an agent first",
"emptyDesc": "Workflow Builder needs at least one agent.",
"newAgent": "New agent"
```

uz.json:
```json
"emptyTitle": "Avval agent yarating",
"emptyDesc": "Workflow Builder ishlashi uchun kamida bitta agent kerak.",
"newAgent": "Yangi agent"
```

- [ ] **Step 3: Verify**

Run: `python3 -c "import json;[json.load(open(f'apps/web/messages/{l}.json')) for l in ('en','ru','uz')];print('ok')"` → `ok`
Run: `cd apps/web && bun run build` → PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/app/NewAgentSheet.tsx apps/web/messages/en.json apps/web/messages/ru.json apps/web/messages/uz.json
git commit -m "feat(web): NewAgentSheet component with workflow empty-state i18n"
```

---

### Task 3: Wire agents + workflow pages

**Files:**
- Modify: `apps/web/src/app/[locale]/(app)/app/agents/page.tsx`
- Modify: `apps/web/src/app/[locale]/(app)/app/workflow/page.tsx`

**Interfaces:**
- Consumes: `NewAgentSheet({ label })` from Task 2; i18n keys `agents.new`, `workflowB.{emptyTitle,emptyDesc,newAgent}`.

- [ ] **Step 1: Agents page**

In `apps/web/src/app/[locale]/(app)/app/agents/page.tsx`:
- Add `import NewAgentSheet from "@/components/app/NewAgentSheet";`
- Replace BOTH `<Link href="/app/agents/new" className="inline-flex ...">...</Link>` buttons (the `PageHeader` `action` and the `EmptyState` `action`) with:

```tsx
<NewAgentSheet label={t("new")} />
```

- Remove now-unused imports (`Link`, `Plus`) if nothing else on the page uses them.

- [ ] **Step 2: Workflow page**

In `apps/web/src/app/[locale]/(app)/app/workflow/page.tsx`:
- Add `import NewAgentSheet from "@/components/app/NewAgentSheet";`
- Replace the empty-state block's hardcoded strings and Link:

```tsx
        <EmptyState
          icon={<WorkflowIcon className="h-6 w-6" />}
          title={t("emptyTitle")}
          description={t("emptyDesc")}
          action={<NewAgentSheet label={t("newAgent")} />}
        />
```

- Remove now-unused imports (`Link`, `Plus`) if nothing else on the page uses them.

- [ ] **Step 3: Verify**

Run: `cd apps/web && bun run build` → PASS.
Run: `grep -n "agents/new" "apps/web/src/app/[locale]/(app)/app/agents/page.tsx" "apps/web/src/app/[locale]/(app)/app/workflow/page.tsx"` → no hits.

- [ ] **Step 4: Commit**

```bash
git add "apps/web/src/app/[locale]/(app)/app/agents/page.tsx" "apps/web/src/app/[locale]/(app)/app/workflow/page.tsx"
git commit -m "feat(web): open agent creation in sheet from agents and workflow pages"
```

---

### Task 4: Browser verification

**Files:** none planned (fix-ups only).

- [ ] **Step 1:** With dev servers running (web :3000, API :3011), on `/ru/app/agents`: click «Новый агент» → sheet slides in from the right, form aligned, title "Создание нового агента". Cancel closes.
- [ ] **Step 2:** Create an agent through the sheet → sheet closes, agent card appears without full navigation.
- [ ] **Step 3:** On `/ru/app/workflow` with zero agents (or verify via a fresh workspace): empty state shows localized Russian text, «Новый агент» opens the same sheet; after creation the page refreshes into FlowEditor.
- [ ] **Step 4:** Regression: `/ru/app/agents/new` page and `/ru/app/agents/<id>/edit` still work (default AgentForm behavior).
- [ ] **Step 5:** Both themes (light + dark) look right; commit any minimal fixes.
