import { Database, Zap, Shield, Boxes, Globe, Paintbrush } from "lucide-react"

const stack = [
  {
    icon: Zap,
    name: "Next.js 16 + Elysia.js",
    description: "Full-stack TypeScript with React 19 and Bun runtime. Blazing fast.",
  },
  {
    icon: Database,
    name: "PostgreSQL + Drizzle",
    description: "Type-safe database access with automatic migrations and Drizzle Studio.",
  },
  {
    icon: Shield,
    name: "Better Auth",
    description: "Auth library with sessions, RBAC, OAuth, and email verification built in.",
  },
  {
    icon: Boxes,
    name: "Turborepo Monorepo",
    description: "Shared packages for UI, DB, auth, and entities. Incremental builds.",
  },
  {
    icon: Globe,
    name: "next-intl i18n",
    description: "Multi-language routing, message extraction, and locale detection.",
  },
  {
    icon: Paintbrush,
    name: "shadcn/ui + Tailwind 4",
    description: "Beautiful components with semantic tokens and automatic dark mode.",
  },
]

export function TechStack() {
  return (
    <section className="relative py-24 bg-muted/30 overflow-hidden">
      <div className="container relative z-10 mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section header */}
        <div className="text-center mb-16">
          <div className="inline-block px-4 py-1.5 mb-6 rounded-full bg-primary/10 border border-primary/20 text-sm text-primary font-medium">
            Production-tested Stack
          </div>
          <h2 className="text-4xl sm:text-5xl font-bold text-foreground mb-4">
            Modern Tech,
            <span className="block mt-2 text-primary">Best Practices</span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Every technology choice was deliberate. Battle-tested in production across multiple apps.
          </p>
        </div>

        {/* Tech grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 max-w-5xl mx-auto">
          {stack.map((item) => {
            const Icon = item.icon
            return (
              <div
                key={item.name}
                className="p-6 rounded-xl bg-card border border-border hover:border-primary/40 transition-colors"
              >
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5 text-primary" />
                </div>
                <h3 className="font-semibold text-foreground mb-2">{item.name}</h3>
                <p className="text-sm text-muted-foreground">{item.description}</p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
