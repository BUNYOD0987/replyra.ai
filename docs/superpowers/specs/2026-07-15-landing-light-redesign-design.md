# Landing Light Redesign — Design Spec

**Date:** 2026-07-15
**Scope:** Marketing landing (`apps/web/src/app/[locale]/page.tsx` + `components/sections/*`, `components/layout/Nav|Footer|Logo`), auth pages theme unpin.
**Goal:** Replace the pinned-dark, monotone landing with a light-first, theme-switchable, editorial design that looks professionally designed rather than AI-templated.

## Problem

The current landing is pinned dark (`<div className="dark bg-aurora …">`), every section repeats the same "centered heading + uniform card grid" rhythm, there is no motion, cards are flat dark rectangles, and the logo is still the Replyra magnifier/lens. The user wants: light as the default, a working light/dark toggle, and a professional (non-generic) look.

## Decisions

### 1. Theming architecture

- Remove the literal `dark` class and `bg-aurora` from the landing root (`page.tsx:42`) and from the `(auth)` layout. Landing and auth follow the global next-themes toggle (`ThemeProvider`: `attribute="class"`, `defaultTheme="light"`, storageKey `replyra-theme`) — same mechanism the app scope already uses.
- Sections are rewritten against **semantic shadcn tokens** (`bg-background`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-card`, `text-primary`), which already have light and dark values in `globals.css`. The raw DAVRA classes (`text-silk`, `bg-ink*`, `.glass`, `.card-pro`, `.bg-aurora`, `.btn-glow`, `CursorGlow`) are no longer used by landing/auth; delete the unused decorative utilities from `globals.css` after confirming zero usages (this releases the constraint recorded in project memory).
- Dark mode is not a second design: same layout, tokens invert. Verify both.

### 2. Visual language ("professional, not AI")

- **Type-led.** Space Grotesk (already loaded, `--font-display`) for display headings: left-aligned, tight leading, `clamp(2.5rem, 6vw, 5.5rem)` in hero, `clamp(2rem, 4vw, 3.25rem)` for section titles. Inter for body, JetBrains Mono for numbers/labels/eyebrows (uppercase, tracking-wide, 12px).
- **Editorial grid.** 12-col max-w-[1200px] container; hairline rules (`border-border`) separating sections; section numbers `01–10` in mono next to eyebrows; asymmetric two-column layouts (heading column left, content right) instead of centered stacks.
- **Color restraint.** Paper-white `--background` (#fafafa), ink foreground, gold `--primary` (#c9962e) as the single brand accent for CTAs/highlights, lapis blue (existing `--color-lapis` #2d7dd2 → exposed as chart/info token) only inside product mockups (chat bubbles, links). No gradients as decoration, no glassmorphism, no emoji in UI.
- **Depth** via soft shadows on light (`0 1px 2px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.06)`) and borders on dark.

### 3. Motion (subtle, 60fps, CSS/IO-based — no heavy libs)

- Scroll-reveal: small translate-y + fade on section entry via a tiny `useInView` hook (IntersectionObserver) + CSS transitions with `--ease-premium`. Respect `prefers-reduced-motion`.
- Hero chat demo: existing typing loop stays, restyled.
- Logo marquee for trust/social logos (CSS keyframes, pause on hover).
- Animated counters for hero stats (IO-triggered).
- Hover: cards lift 2px + shadow deepen; links get underline slide. No parallax, no WebGL.

### 4. Sections (i18n message content unchanged; presentation only)

| # | Section | Treatment |
|---|---------|-----------|
| — | Nav | Light, sticky, `backdrop-blur` + hairline border on scroll; wordmark left, links center, ThemeToggle + Kirish + gold CTA right |
| 01 | Hero | Two-column: display headline + subtitle + CTAs + stat counters left; browser-framed live chat mockup right (URL chip `app.replyra.ai/chat`), light chrome, lapis user bubbles |
| 02 | Trust | Single hairline-bounded marquee strip of the 4 trust items in mono |
| 03 | How | Horizontal numbered timeline (`01–09`), connecting rule, 3×3 on mobile |
| 04 | Modules | Bento grid: Agents + Knowledge large tiles with mini-mockups, remaining 6 standard; shadcn Card |
| 05 | Workflow | Full-width light canvas with dot-grid background, node cards with colored side-rails + SVG bezier connectors |
| 06 | Integrations | Icon chip row + short mono webhook/code sample card |
| 07 | Showcase | Prompt Studio: mono "config editor" card (light scheme) beside benefit list |
| 08 | Advantages + Analytics | Merged visual rhythm: 2×2 fact grid + KPI stat band with counters |
| 09 | Social | Two editorial pull-quote cards (large quote marks, author in mono) + logo marquee reuse |
| 10 | Pricing | 3 shadcn Cards, middle "popular" with gold border + badge; annual/monthly untouched (content as-is) |
| — | FAQ | shadcn Accordion, single column, hairline dividers |
| — | CTA final | Inverted band: ink background in light mode (paper in dark), display headline + gold CTA |
| — | Footer | 4-col light footer, hairline top rule, mono legal line |

### 5. Logo

New SVG mark replacing the magnifier: rounded speech-bubble outline with a reply-arrow inside, stroke `currentColor` + gold arrow accent; renders on light and dark without variants. Wordmark "Replyra.AI" in Space Grotesk Medium. Same component API (`components/layout/Logo.tsx`).

### 6. Content fixes riding along

- Chat mockup URL text `app.replyra.ai/chat` → `app.replyra.ai/chat` (display string only; real domain TBD).
- Auth layout: unpin dark, brand block uses new Logo.

## Non-goals

- No i18n copy rewrites (uz/ru/en messages untouched except the mock URL string if it lives in a component).
- No app-scope (`/app/*`) changes.
- No new animation libraries (no GSAP/Lenis/framer-motion additions).
- No domain/infra changes.

## Verification

- Gate: `bun run build` (tsc is not a usable gate in this repo).
- Visual: screenshot `/uz` in light and dark via Chrome MCP at 1440px and 390px; check every section in both themes.
- Grep gate: zero remaining usages of deleted decorative utilities and `text-silk`/`bg-ink` in `sections/*`, `Nav`, `Footer`, auth.

## Risks

- Raw DAVRA classes removed from landing but still referenced elsewhere → grep before deleting utilities; keep palette variables (they feed `--primary`, charts, app scope) — only delete unused *utility classes*.
- Dark-mode regressions: every rewritten section must be checked in `.dark` since tokens invert.
