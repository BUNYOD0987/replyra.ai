import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion"

// TODO: Replace these with FAQs relevant to your app
const faqs = [
  {
    question: "What's included in the boilerplate?",
    answer:
      "Everything you need to ship a SaaS: Next.js 16 frontend, Elysia.js API, PostgreSQL with Drizzle ORM, Redis caching, Better Auth (email + OAuth), RBAC, i18n with next-intl, shadcn/ui components, Polar.sh payment integration, SEO utilities, and a full admin panel.",
  },
  {
    question: "How do I add payments?",
    answer:
      "The boilerplate includes a Polar.sh integration module. Add your Polar credentials to .env, create your products in Polar dashboard, and the checkout/webhook/subscription endpoints are ready. See apps/api/src/modules/v1/checkout/controller.ts.",
  },
  {
    question: "Can I use a different database?",
    answer:
      "The boilerplate uses PostgreSQL with Drizzle ORM. You can adapt the schema for any SQL database supported by Drizzle (MySQL, SQLite). For the Redis caching layer, any Redis-compatible service works (Upstash, Redis Cloud, etc.).",
  },
  {
    question: "How do I deploy?",
    answer:
      "Check .claude/skills/deploy-workflow/SKILL.md for the full deployment guide. The boilerplate supports nginx + systemd on any Linux VPS, or you can adapt it for Docker/Kubernetes. Each app builds to a standalone binary with Bun.",
  },
  {
    question: "How does authentication work?",
    answer:
      "Better Auth handles all auth flows: email/password registration and login, session management with Redis caching, RBAC with roles and permissions. The admin panel uses the same auth system with admin-only routes protected by RBAC middleware.",
  },
  {
    question: "Is dark mode supported?",
    answer:
      "Yes! The boilerplate uses next-themes with system preference detection. All components use semantic CSS tokens (--primary, --background, --foreground, etc.) so they automatically adapt. A ThemeToggle component is included.",
  },
  {
    question: "How do I add a new language?",
    answer:
      "Add your locale to apps/web/i18n/routing.ts, create a messages file in apps/web/messages/, and add the translations. The routing middleware handles locale detection and redirects automatically. Currently includes English by default.",
  },
  {
    question: "What's the license?",
    answer:
      "Check the LICENSE file in the repository root. The boilerplate is designed for commercial use — you can build and sell products with it. Attribution is appreciated but not required.",
  },
]

export function FAQ() {
  return (
    <section className="relative py-24 bg-background overflow-hidden">
      <div className="container relative z-10 mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section header */}
        <div className="text-center mb-16">
          <h2 className="text-4xl sm:text-5xl font-bold text-foreground mb-4">
            Frequently Asked
            <span className="block mt-2 text-primary">
              Questions
            </span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Everything you need to know. Can&apos;t find the answer?{" "}
            <a href="#" className="text-primary hover:text-primary/80 transition-colors underline">
              Open an issue on GitHub
            </a>
            .
          </p>
        </div>

        {/* FAQ Accordion */}
        <div className="max-w-3xl mx-auto">
          <Accordion type="single" collapsible className="space-y-4">
            {faqs.map((faq, index) => (
              <AccordionItem
                key={index}
                value={`item-${index}`}
                className="border border-border rounded-xl bg-card px-6 data-[state=open]:border-primary/50 transition-all"
              >
                <AccordionTrigger className="text-left text-foreground hover:text-primary transition-colors py-6 text-lg font-semibold">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-muted-foreground leading-relaxed pb-6">
                  {faq.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>

        {/* Support CTA */}
        <div className="mt-16 text-center">
          <div className="inline-block p-8 rounded-2xl bg-card border border-border">
            <h3 className="text-2xl font-bold text-foreground mb-3">Still have questions?</h3>
            <p className="text-muted-foreground mb-6">
              Check the docs or open an issue on GitHub
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <a
                href="#"
                className="inline-flex items-center justify-center px-6 py-3 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold transition-all"
              >
                View Documentation
              </a>
              <a
                href="#"
                className="inline-flex items-center justify-center px-6 py-3 rounded-lg bg-muted hover:bg-muted/80 text-foreground font-semibold transition-colors"
              >
                GitHub Issues
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
