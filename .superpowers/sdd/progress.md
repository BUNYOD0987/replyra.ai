# Support-Admin — progress ledger

Branch: feat/support-admin-role
Plan: docs/plans/2026-07-23-support-admin-role-plan.md
ENV NOTE: no outbound network here → migration NOT applied, integration tests NOT run.
Verified offline via type-check only. User must run migrate + `bun test` on a networked machine.

- [x] Task 1: DB platform_admins + migration (commit 3d44e9d) — migration generated, NOT applied
- [x] Task 2: API auth helpers (commit 28a17bb) — typecheck ok, tests unrun
- [x] Task 3: /admin/me role + support/workspaces canHelpUsers (commit a21dfb4) — typecheck ok, tests unrun
- [x] Task 4: /admin/admins management routes (commit 50fdeb6) — typecheck ok, tests unrun
- [x] Task 5: web role plumbing + sidebar + i18n (commit 9f7da30) — web check-types 0 errors; /app/developer gate moved here
- [x] Task 6: extract SupportTab + WorkspacesTab (commit c7ebc11) — web check-types 0
- [x] Task 7: /app/admin console + AdminSupportPanel (commit 83c43c8) — verified no dev-only fetch; gate ok
- [x] Task 8: AdminsCard management UI + i18n (commit 8bb6617) — locale parity ok, check-types 0
- [x] Final code review (commit b75f3d2 fixes) — verdict: no Critical, no security/runtime bug; 2 Important (test-coverage) FIXED: visible skipIf for dev-admin path + PATCH-plan 403 for admin.
- Minor follow-ups (not blocking): getPlatformRole adds a DB PK lookup per navigation for non-devs (consider React cache()); WorkspacesTab props could be a discriminated union; fmtDate/nf duplicated; web PLAN_IDS hardcoded (drift vs @replyra/shared).
- ALL CODE DONE + type-check clean (api 0, web 0). NOT verified at runtime (no network): migration 0018 unapplied, integration tests unrun.
- USER TODO (networked machine): (1) bun run packages/db/src/migrate.ts; (2) start API + bun test apps/api/tests/admin-*.test.ts; (3) Task 9 rollout: partner@replyra.ai out of ADMIN_EMAILS, add as support-admin.
- [ ] Task 9: rollout runbook (partner → support-admin) — ops, manual
