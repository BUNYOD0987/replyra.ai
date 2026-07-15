# Landing Light Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the pinned-dark marketing landing to a light-first, theme-switchable editorial design per `docs/superpowers/specs/2026-07-15-landing-light-redesign-design.md`.

**Architecture:** The landing root drops its literal `dark` class and every section is rewritten against semantic shadcn tokens (which already carry light+dark values in `globals.css`). New shared primitives (SectionHeader, Marquee, Counter) give the page its editorial rhythm; dark-only decorative utilities are deleted at the end.

**Tech Stack:** Next.js 16 App Router, Tailwind v4, framer-motion (already a dep — reuse, add nothing), next-intl, shadcn/ui (Accordion), lucide-react.

## Global Constraints

- Default theme light; every section must look correct in BOTH themes (next-themes toggles `.dark` on `<html>`).
- i18n message files are read-only for this plan (copy unchanged).
- No new dependencies.
- Gate is `bun run build` from repo root — `tsc --noEmit` is NOT usable in this repo.
- Visual gate: Chrome MCP screenshots of `/uz` at desktop + 390px, light and dark, after Tasks 4, 8, and 10.
- Brand accent: gold `--primary` only; lapis blue only inside product mockups.
- Mono labels: `font-[var(--font-mono)]`, uppercase, `tracking-[0.2em]`, ~12px (`.eyebrow` utility stays).

## Token Mapping (applies to every section rewrite)

| Old (dark-pinned) | New (semantic) |
|---|---|
| `text-[var(--color-silk)]` | `text-foreground` |
| `text-[var(--color-silk)]/60-85` | `text-muted-foreground` |
| `text-[var(--color-muted)]` | `text-muted-foreground` |
| `border-[var(--color-line)]` | `border-border` |
| `bg-white/[0.02-0.06]`, `bg-[var(--color-ink-2)]/*` | `bg-card` or `bg-secondary/60` |
| `bg-[var(--color-ink)]` | `bg-background` |
| `text-[var(--color-gold)]` | `text-primary` |
| `border-[var(--color-gold)]/X` | `border-primary/X` |
| `.card-pro`, `.card-glass`, `.hairline`, `.glass` | `rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]` |
| `.text-gradient` on headings | plain `text-foreground` + `<span className="text-primary">` accent |
| dark rgba glows/shadows | `shadow-[var(--shadow-card)]` (new token, theme-aware) |
| lapis inside mockups | keep `var(--color-lapis*)` (has light values) |

---

### Task 1: Foundation — theme unpin, shadow token, shared primitives

**Files:**
- Modify: `apps/web/src/app/[locale]/page.tsx` (root div, imports)
- Modify: `apps/web/src/app/globals.css` (add `--shadow-card` to `:root` and `.dark`)
- Create: `apps/web/src/components/ui/SectionHeader.tsx`
- Create: `apps/web/src/components/ui/Marquee.tsx`
- Create: `apps/web/src/components/ui/Counter.tsx`

**Interfaces:**
- Produces: `SectionHeader({ number, eyebrow, title, subtitle?, align? })`, `Marquee({ children, speed? })`, `Counter({ value, className? })` — used by Tasks 3–8.

- [ ] **Step 1:** In `page.tsx` change root `<div className="dark bg-aurora bg-background text-foreground">` → `<div className="bg-background text-foreground">`; delete `CursorGlow` import/usage.
- [ ] **Step 2:** In `globals.css` add to `:root`: `--shadow-card: 0 1px 2px rgba(0,0,0,0.04), 0 8px 24px rgba(0,0,0,0.06);` and to `.dark`: `--shadow-card: 0 0 0 1px rgba(255,255,255,0.04), 0 8px 24px rgba(0,0,0,0.5);`
- [ ] **Step 3:** Create `SectionHeader.tsx` (server component):

```tsx
import { cn } from "@/lib/utils";

export default function SectionHeader({
  number,
  eyebrow,
  title,
  subtitle,
  align = "left",
}: {
  number: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  align?: "left" | "center";
}) {
  return (
    <div className={cn("mb-14 md:mb-20", align === "center" && "text-center")}>
      <div
        className={cn(
          "eyebrow flex items-center gap-3 text-muted-foreground",
          align === "center" && "justify-center"
        )}
      >
        <span className="text-primary">{number}</span>
        <span className="h-px w-8 bg-border" />
        {eyebrow}
      </div>
      <h2
        className={cn(
          "mt-5 font-[var(--font-display)] font-bold tracking-tight leading-[1.04] [text-wrap:balance] text-[clamp(2rem,4.5vw,3.5rem)]",
          align === "left" ? "max-w-3xl" : "mx-auto max-w-3xl"
        )}
      >
        {title}
      </h2>
      {subtitle && (
        <p
          className={cn(
            "mt-5 text-lg text-muted-foreground leading-relaxed",
            align === "left" ? "max-w-2xl" : "mx-auto max-w-2xl"
          )}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 4:** Create `Marquee.tsx` (CSS keyframe loop, duplicated content, pause on hover, reduced-motion static):

```tsx
import type { ReactNode } from "react";

export default function Marquee({
  children,
  duration = 30,
}: {
  children: ReactNode;
  duration?: number;
}) {
  return (
    <div className="marquee relative overflow-hidden" aria-hidden="false">
      <div
        className="marquee-track flex w-max items-center gap-12"
        style={{ animationDuration: `${duration}s` }}
      >
        <div className="flex items-center gap-12">{children}</div>
        <div className="flex items-center gap-12" aria-hidden="true">
          {children}
        </div>
      </div>
    </div>
  );
}
```

plus in `globals.css`:

```css
.marquee { mask-image: linear-gradient(90deg, transparent, black 8%, black 92%, transparent); }
.marquee-track { animation: marquee-scroll linear infinite; }
.marquee:hover .marquee-track { animation-play-state: paused; }
@keyframes marquee-scroll { from { transform: translateX(0); } to { transform: translateX(calc(-50% - 24px)); } }
```

- [ ] **Step 5:** Create `Counter.tsx` — client component; parses leading number from `value` (supports `99.9%`, `< 1 sek`, `2 481`, `13.8%`), counts up on first intersection over 1.2s with ease-out, renders prefix/suffix verbatim; `prefers-reduced-motion` renders final value immediately.
- [ ] **Step 6:** `bun run build` → expect pass. Commit `feat(web): landing theme unpin + shared editorial primitives`.

---

### Task 2: Logo + MarketingButton semantic restyle

**Files:**
- Modify: `apps/web/src/components/layout/Logo.tsx` (full replace)
- Modify: `apps/web/src/components/ui/MarketingButton.tsx` (variants only)

**Interfaces:**
- Produces: same component APIs (`Logo({className})`, `Button({variant,...})`) — no caller changes needed.

- [ ] **Step 1:** Replace Logo SVG with speech-bubble + reply-arrow mark, `currentColor` bubble stroke + gold arrow:

```tsx
export default function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path
        d="M8 6.5h24a3.5 3.5 0 0 1 3.5 3.5v16a3.5 3.5 0 0 1-3.5 3.5H15l-6.8 5.8c-1 .86-2.7.15-2.7-1.2V10A3.5 3.5 0 0 1 8 6.5Z"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M25.5 13.5v2.8a4 4 0 0 1-4 4h-7"
        stroke="var(--color-gold)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="m18 16.5-3.8 3.8 3.8 3.8"
        stroke="var(--color-gold)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
```

- [ ] **Step 2:** MarketingButton variants → semantic: primary `bg-primary text-primary-foreground hover:brightness-105 shadow-[var(--shadow-card)]`; outline `border border-border text-foreground hover:border-primary/50 hover:bg-secondary`; ghost `text-muted-foreground hover:text-foreground`.
- [ ] **Step 3:** Build, visual spot-check logo in both themes, commit `feat(web): new Replyra reply-mark logo + semantic buttons`.

---

### Task 3: Nav + Footer

**Files:**
- Modify: `apps/web/src/components/layout/Nav.tsx`
- Modify: `apps/web/src/components/layout/Footer.tsx`

- [ ] **Step 1:** Nav per token mapping; scrolled state → `bg-background/80 backdrop-blur-xl border-b border-border` (drop gold gradient after-line); wordmark `text-foreground`; mobile panel `bg-background/98`.
- [ ] **Step 2:** Footer per token mapping; bottom line stays mono; social chips `hover:text-primary hover:border-primary/40` without glow shadow.
- [ ] **Step 3:** Build + commit `feat(web): nav and footer on semantic light/dark tokens`.

---

### Task 4: Hero + LiveDemo

**Files:**
- Modify: `apps/web/src/components/sections/Hero.tsx`
- Modify: `apps/web/src/components/sections/LiveDemo.tsx`

- [ ] **Step 1:** Hero: left-align always (`text-left`, drop `text-center lg:text-left`); headline `text-[clamp(2.75rem,6vw,5.25rem)]`; accent word in `text-primary` (no `.text-gradient`); badge → mono eyebrow chip `border-border text-muted-foreground` with gold dot; decorative grid keeps `var(--color-line)` (theme-aware) at lower opacity `0.5`.
- [ ] **Step 2:** Stats → `Counter` inside plain left-aligned stat blocks (`border-l border-border pl-4`, value `text-foreground` display font, label mono muted) — no cards.
- [ ] **Step 3:** LiveDemo: window chrome `bg-card border-border shadow-[var(--shadow-card)]`, drop ambient blur-glow layers and traffic-light noise opacity tweaks as needed; URL text → `app.replyra.ai/chat`; user bubbles keep `bg-[var(--color-lapis-deep)] text-white`; bot bubbles `bg-secondary text-foreground border-border`; composer input `bg-secondary`; FloatCards `bg-card border-border shadow-[var(--shadow-card)]`; avatar keeps lapis gradient (mockup zone).
- [ ] **Step 4:** Build; screenshot light+dark; commit `feat(web): editorial hero with light chat mockup`.

---

### Task 5: Trust marquee + How timeline

**Files:**
- Modify: `apps/web/src/components/sections/Trust.tsx`
- Modify: `apps/web/src/components/sections/How.tsx`

- [ ] **Step 1:** Trust → single `border-y border-border` strip: mono title left (hidden on mobile), `Marquee` of 4 items (icon + text, `text-muted-foreground`, icons `text-primary`).
- [ ] **Step 2:** How → `SectionHeader number="02" align="left"`; steps as connected timeline: 3-col grid (1-col mobile) where each cell has mono number `01…09` + title + desc, top rule per cell (`border-t border-border`) with gold tick on the current cell hover; remove card boxes/hover-lift — flat editorial list.
- [ ] **Step 3:** Build + commit `feat(web): trust marquee and editorial how timeline`.

---

### Task 6: Modules bento + Workflow canvas

**Files:**
- Modify: `apps/web/src/components/sections/Modules.tsx`
- Modify: `apps/web/src/components/sections/Workflow.tsx`

- [ ] **Step 1:** Modules: `SectionHeader number="03"`; keep bento spans; cards → `rounded-2xl border border-border bg-card p-7 shadow-[var(--shadow-card)] hover:-translate-y-0.5`; icons in `bg-secondary text-primary` squares (lapis accent cards → `text-[var(--color-lapis)]` icon only); feature tile mini-flow keeps dotted grid via `var(--color-line)`, inner panel `bg-secondary/50`.
- [ ] **Step 2:** Workflow: canvas → `bg-secondary/40 border-border` with dot grid; nodes → white cards `bg-card border-border shadow-[var(--shadow-card)]` with colored left rail (`border-l-2` gold/lapis/muted per tone); keep decorative SVG bezier, stroke `var(--color-gold)` opacity 0.4. `SectionHeader number="04"`.
- [ ] **Step 3:** Build + commit `feat(web): bento modules and light workflow canvas`.

---

### Task 7: Integrations + Showcase

**Files:**
- Modify: `apps/web/src/components/sections/Integrations.tsx`
- Modify: `apps/web/src/components/sections/Showcase.tsx`

- [ ] **Step 1:** Integrations: `SectionHeader number="05"`; chips → horizontal pill row (wrap): `rounded-full border border-border bg-card px-5 py-3` icon+name inline, hover `border-primary/40`.
- [ ] **Step 2:** Showcase: `SectionHeader number="06"` (left column keeps its own header — convert eyebrow/title to match header pattern inline); editor mock → LIGHT scheme card `bg-card border-border font-mono`, tab bar `bg-secondary/60`, string values `text-[var(--color-lapis)]`, arrows `text-primary`; drop outer blur glow.
- [ ] **Step 3:** Build + commit `feat(web): integrations pills and light prompt studio mock`.

---

### Task 8: Advantages + Analytics + Social

**Files:**
- Modify: `apps/web/src/components/sections/Advantages.tsx`
- Modify: `apps/web/src/components/sections/Analytics.tsx`
- Modify: `apps/web/src/components/sections/Social.tsx`

- [ ] **Step 1:** Advantages: `SectionHeader number="07"`; grid cells `bg-background hover:bg-secondary/50` (gap-px trick keeps hairline grid), icon chips `bg-secondary text-primary`.
- [ ] **Step 2:** Analytics: `SectionHeader number="08"` on copy side; dashboard mock light: container `bg-card border-border shadow-[var(--shadow-card)]`, metric tiles `bg-secondary/50`, metric values wrapped in `Counter`, chart bars keep lapis gradient; drop blur glow.
- [ ] **Step 3:** Social: logos strip → `Marquee` (mono, `text-muted-foreground/70`); quotes → editorial: oversized serif-free display quotes `text-foreground`, hairline-top figure, author line in mono; card `bg-card border-border`.
- [ ] **Step 4:** Build; screenshot light+dark; commit `feat(web): advantages grid, analytics mock, social marquee`.

---

### Task 9: Pricing + FAQ + CtaFinal + Auth layout

**Files:**
- Modify: `apps/web/src/components/sections/Pricing.tsx`
- Modify: `apps/web/src/components/sections/Faq.tsx`
- Modify: `apps/web/src/components/sections/CtaFinal.tsx`
- Modify: `apps/web/src/app/[locale]/(auth)/layout.tsx`

- [ ] **Step 1:** Pricing: `SectionHeader number="09"`; cards `bg-card border-border`, popular → `border-primary shadow-[var(--shadow-card)]` + gold badge; check chips `bg-primary/10 text-primary` (voice plans keep lapis); voice sub-section header centered variant.
- [ ] **Step 2:** FAQ: `SectionHeader number="10" align="center"`; accordion tokens `border-border`, trigger hover `text-primary`.
- [ ] **Step 3:** CtaFinal → inverted band: full-bleed section `bg-foreground text-background` (auto-inverts per theme), display headline, gold CTA button (`bg-primary text-primary-foreground`), mono microline; remove rings/glows.
- [ ] **Step 4:** Auth layout: drop `dark` class; right panel `bg-secondary/60 border-l border-border`, headline accent `text-primary` (replace `.text-gradient`), remove blur orbs; dot grid keeps `var(--color-line)`.
- [ ] **Step 5:** Build + commit `feat(web): pricing, faq, inverted CTA band, light auth`.

---

### Task 10: Cleanup + verification

**Files:**
- Modify: `apps/web/src/app/globals.css` (delete dead utilities)
- Delete: `apps/web/src/components/ui/CursorGlow.tsx`

- [ ] **Step 1:** `grep -rn "bg-aurora\|card-pro\|card-glass\|btn-glow\|text-gradient\|CursorGlow\|hairline\|\bglass\b" apps/web/src` → expect zero usages outside `globals.css`; fix any stragglers first.
- [ ] **Step 2:** Delete `.bg-aurora`, `.glass`, `.card-pro`, `.card-glass`, `.btn-glow`, `.text-gradient`, `.text-gradient-lapis`, `.hairline` from `globals.css`; delete `CursorGlow.tsx`. Keep `.eyebrow`, `.glow`? — `.glow` used by Pricing pre-rewrite; after rewrite delete too if grep-clean. Keep DAVRA palette variables (feed mockups + app).
- [ ] **Step 3:** `grep -rn "color-silk\|color-ink" apps/web/src/components/sections apps/web/src/components/layout` → expect zero.
- [ ] **Step 4:** `bun run build` → pass. Full-page screenshots `/uz` light + dark, desktop + 390px; fix visual defects found.
- [ ] **Step 5:** Update memory note about decorative-utilities constraint (released). Commit `chore(web): remove dead dark-only decorative utilities`.
