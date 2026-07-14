"use client"

import { Button } from "@workspace/ui/components/button"
import { ArrowRight, Sparkles, Zap, Shield } from "lucide-react"
import { Link } from "@/i18n/navigation"

// TODO: Customize this hero section with your app's value proposition
const HERO_BADGE = "Now in Public Beta"
const HERO_TITLE = "Build Something"
const HERO_TITLE_ACCENT = "Extraordinary"
const HERO_DESCRIPTION =
  "A production-ready monorepo boilerplate that helps you ship faster. Next.js, Elysia.js, Drizzle, Better Auth, and more — all wired up and ready to go."
const CTA_PRIMARY = "Get Started Free"
const CTA_SECONDARY = "View on GitHub"

export function Hero() {
  return (
    <section className="relative min-h-[90vh] flex items-center justify-center overflow-hidden bg-background">
      {/* Subtle grid background */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,hsl(var(--border)/0.3)_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--border)/0.3)_1px,transparent_1px)] bg-[size:4rem_4rem]" />

      {/* Gradient orbs using semantic primary color */}
      <div className="absolute top-0 -left-4 w-72 h-72 bg-primary/20 rounded-full filter blur-3xl opacity-70 animate-blob" />
      <div className="absolute top-0 -right-4 w-72 h-72 bg-primary/15 rounded-full filter blur-3xl opacity-70 animate-blob animation-delay-2000" />
      <div className="absolute -bottom-8 left-20 w-72 h-72 bg-primary/10 rounded-full filter blur-3xl opacity-70 animate-blob animation-delay-4000" />

      <div className="container relative z-10 mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center text-center space-y-8">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/10 border border-primary/20 backdrop-blur-sm">
            <Sparkles className="w-4 h-4 text-primary" />
            <span className="text-sm font-medium text-primary">{HERO_BADGE}</span>
          </div>

          {/* Main heading */}
          <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-foreground max-w-5xl">
            {HERO_TITLE}
            <span className="block mt-2 text-primary">
              {HERO_TITLE_ACCENT}
            </span>
          </h1>

          {/* Subheading */}
          <p className="text-xl text-muted-foreground max-w-2xl leading-relaxed">
            {HERO_DESCRIPTION}
          </p>

          {/* Feature pills */}
          <div className="flex flex-wrap gap-3 justify-center pt-2">
            <FeaturePill icon={Zap} label="Ship in days, not weeks" />
            <FeaturePill icon={Shield} label="Production-tested patterns" />
            <FeaturePill icon={Sparkles} label="Full-stack TypeScript" />
          </div>

          {/* CTAs */}
          <div className="flex flex-col sm:flex-row gap-4 pt-4">
            <Button size="lg" asChild>
              <Link href="/signup">
                {CTA_PRIMARY}
                <ArrowRight className="ml-2 h-5 w-5" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="https://github.com" target="_blank" rel="noopener noreferrer">
                {CTA_SECONDARY}
              </a>
            </Button>
          </div>

          {/* Trust row */}
          <div className="flex flex-wrap items-center gap-6 pt-4 text-sm text-muted-foreground justify-center">
            <TrustItem label="No credit card required" />
            <TrustItem label="Open source friendly" />
            <TrustItem label="Deploy anywhere" />
          </div>
        </div>
      </div>
    </section>
  )
}

function FeaturePill({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-muted border border-border text-sm text-muted-foreground">
      <Icon className="w-4 h-4 text-primary" />
      <span>{label}</span>
    </div>
  )
}

function TrustItem({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2">
      <svg className="w-4 h-4 text-primary" fill="currentColor" viewBox="0 0 20 20">
        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
      </svg>
      <span>{label}</span>
    </div>
  )
}
