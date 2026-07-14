import { Rocket, Users, Building2 } from "lucide-react"

// TODO: Customize use cases for your specific app
const useCases = [
  {
    icon: Rocket,
    role: "For Indie Hackers",
    title: "Ship Your First SaaS in Days",
    description:
      "Everything is wired up. Auth, payments, database, API — focus on your unique value proposition instead of infrastructure.",
    features: [
      "Zero boilerplate setup time",
      "Polar.sh freemium ready",
      "SEO utilities included",
      "Deploy script ready",
    ],
  },
  {
    icon: Users,
    role: "For Startups",
    title: "Scale From Day One",
    description:
      "Built with scalability in mind. Redis caching, rate limiting, RBAC, and a clean monorepo structure that grows with your team.",
    features: [
      "Team roles & permissions",
      "API rate limiting",
      "Admin panel included",
      "Type-safe throughout",
    ],
  },
  {
    icon: Building2,
    role: "For Agencies",
    title: "Deliver Faster for Clients",
    description:
      "A consistent, high-quality foundation for every client project. Shared packages, documentation, and deployment workflows built in.",
    features: [
      "Reusable UI component library",
      "Multi-app monorepo support",
      "Deployment workflow docs",
      "i18n for global clients",
    ],
  },
]

export function UseCases() {
  return (
    <section className="relative py-24 bg-background overflow-hidden">
      <div className="container relative z-10 mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section header */}
        <div className="text-center mb-16">
          <h2 className="text-4xl sm:text-5xl font-bold text-foreground mb-4">
            Built for Builders
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Whether you&apos;re solo or a team, this boilerplate accelerates your workflow
          </p>
        </div>

        {/* Use cases grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-5xl mx-auto">
          {useCases.map((useCase) => {
            const Icon = useCase.icon
            return (
              <div
                key={useCase.role}
                className="relative p-8 rounded-2xl bg-card border border-border hover:border-primary/40 transition-all hover:-translate-y-1"
              >
                {/* Icon */}
                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-6">
                  <Icon className="w-6 h-6 text-primary" />
                </div>

                {/* Role badge */}
                <div className="inline-block px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium mb-4">
                  {useCase.role}
                </div>

                {/* Content */}
                <h3 className="text-xl font-bold text-foreground mb-3">{useCase.title}</h3>
                <p className="text-muted-foreground leading-relaxed mb-6">{useCase.description}</p>

                {/* Features */}
                <ul className="space-y-2">
                  {useCase.features.map((feature) => (
                    <li key={feature} className="flex items-center gap-2 text-sm text-muted-foreground">
                      <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
