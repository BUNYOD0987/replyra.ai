import { Zap, Shield, Globe, Code2, Database, Paintbrush } from "lucide-react"

// TODO: Customize these features to match your app's value proposition
const features = [
  {
    icon: Zap,
    title: "Lightning Fast",
    description:
      "Built on Bun and Elysia.js for maximum performance. Your API responds in milliseconds, keeping users happy and bounce rates low.",
  },
  {
    icon: Shield,
    title: "Auth Built-in",
    description:
      "Better Auth handles everything: email/password, OAuth, sessions, RBAC, and email verification. Secure by default.",
  },
  {
    icon: Database,
    title: "Type-safe Database",
    description:
      "Drizzle ORM with PostgreSQL gives you full TypeScript safety from database to API to frontend. No runtime surprises.",
  },
  {
    icon: Globe,
    title: "i18n Ready",
    description:
      "Multi-language support out of the box with next-intl. English, and easily extensible to any language your users need.",
  },
  {
    icon: Code2,
    title: "Full Monorepo",
    description:
      "Turborepo manages your workspace. Shared packages for UI, DB, auth, and entities — zero duplication, maximum reuse.",
  },
  {
    icon: Paintbrush,
    title: "Beautiful UI",
    description:
      "shadcn/ui components with Tailwind CSS 4. Dark mode built-in. Semantic design tokens for easy customization.",
  },
]

export function Features() {
  return (
    <section className="relative py-24 bg-muted/30 overflow-hidden">
      <div className="container relative z-10 mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section header */}
        <div className="text-center mb-16">
          <h2 className="text-4xl sm:text-5xl font-bold text-foreground mb-4">
            Everything You Need
            <span className="block mt-2 text-primary">
              In One Boilerplate
            </span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Stop configuring, start building. This monorepo has all the boring parts done for you.
          </p>
        </div>

        {/* Features grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((feature, index) => (
            <FeatureCard key={index} {...feature} />
          ))}
        </div>
      </div>
    </section>
  )
}

function FeatureCard({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ElementType
  title: string
  description: string
}) {
  return (
    <div className="relative group">
      <div className="relative h-full p-8 rounded-2xl bg-card border border-border hover:border-primary/50 transition-all duration-300 hover:-translate-y-1">
        {/* Icon */}
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-6">
          <Icon className="w-6 h-6 text-primary" />
        </div>

        {/* Content */}
        <h3 className="text-xl font-bold text-foreground mb-3">{title}</h3>
        <p className="text-muted-foreground leading-relaxed">{description}</p>
      </div>
    </div>
  )
}
