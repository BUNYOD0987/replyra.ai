"use client"

import { useState } from "react"
import { LayoutDashboard, ShoppingCart, Users, Settings } from "lucide-react"

// TODO: Customize these tabs to showcase your app's features
const tabs = [
  {
    id: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    title: "Beautiful Admin Dashboard",
    description:
      "A full-featured admin panel is included out of the box. Manage users, view analytics, and configure your app — all from a sleek, responsive interface.",
    features: [
      "User management with RBAC",
      "Real-time data tables",
      "Dark/light mode toggle",
      "Mobile responsive",
    ],
  },
  {
    id: "payments",
    label: "Payments",
    icon: ShoppingCart,
    title: "Polar.sh Payments Integrated",
    description:
      "Freemium monetization ready to go. Checkout sessions, webhook handling, and subscription status — all wired up with your Polar.sh account.",
    features: [
      "Monthly & annual plans",
      "Webhook handler included",
      "Subscription status API",
      "Free tier limits",
    ],
  },
  {
    id: "auth",
    label: "Authentication",
    icon: Users,
    title: "Auth That Just Works",
    description:
      "Better Auth handles registration, login, sessions, and roles. RBAC with custom permissions. Email verification. OAuth ready to configure.",
    features: [
      "Email/password auth",
      "Session management",
      "Role-based access control",
      "OAuth providers",
    ],
  },
  {
    id: "api",
    label: "API",
    icon: Settings,
    title: "Type-safe API Layer",
    description:
      "Elysia.js on Bun gives you a blazing-fast, fully typed API. Eden Treaty provides end-to-end type safety from API to frontend with zero codegen.",
    features: [
      "Swagger docs auto-generated",
      "Eden Treaty type-safety",
      "Versioned endpoints (/v1/)",
      "Rate limiting built-in",
    ],
  },
]

export function ProductShowcase() {
  const [activeTab, setActiveTab] = useState(tabs[0].id)
  const activeContent = tabs.find((t) => t.id === activeTab)!

  return (
    <section className="relative py-24 bg-background overflow-hidden">
      <div className="container relative z-10 mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section header */}
        <div className="text-center mb-16">
          <h2 className="text-4xl sm:text-5xl font-bold text-foreground mb-4">
            See It In Action
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Everything pre-built so you can focus on your unique features
          </p>
        </div>

        {/* Tab navigation */}
        <div className="flex flex-wrap justify-center gap-2 mb-12">
          {tabs.map((tab) => {
            const Icon = tab.icon
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium transition-all ${
                  activeTab === tab.id
                    ? "bg-primary text-primary-foreground shadow-lg"
                    : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* Content area */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center max-w-6xl mx-auto">
          {/* Text content */}
          <div className="space-y-6">
            <h3 className="text-3xl font-bold text-foreground">
              {activeContent.title}
            </h3>
            <p className="text-lg text-muted-foreground leading-relaxed">
              {activeContent.description}
            </p>
            <ul className="space-y-3">
              {activeContent.features.map((feature) => (
                <li key={feature} className="flex items-center gap-3 text-foreground">
                  <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <div className="w-2 h-2 rounded-full bg-primary" />
                  </div>
                  {feature}
                </li>
              ))}
            </ul>
          </div>

          {/* Visual placeholder */}
          <div className="relative">
            <div className="aspect-video rounded-2xl bg-muted border border-border flex items-center justify-center overflow-hidden">
              {/* TODO: Replace with actual screenshot or demo */}
              <div className="text-center space-y-4 p-8">
                {(() => {
                  const Icon = activeContent.icon
                  return <Icon className="w-16 h-16 text-primary/30 mx-auto" />
                })()}
                <p className="text-muted-foreground text-sm">
                  {activeContent.title}
                </p>
                <p className="text-xs text-muted-foreground/60">
                  Replace with screenshot or demo video
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
