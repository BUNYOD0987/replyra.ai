import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";
import {
  Bot,
  BookOpen,
  Workflow,
  Users,
  Plug,
  BarChart3,
  Wallet,
  GitBranch,
  FileText,
  Database,
} from "lucide-react";

export default async function Modules() {
  const t = await getTranslations("modules");

  return (
    <section id="modules" className="py-24 md:py-32 border-t border-border">
      <Container>
        <SectionHeader
          number="03"
          eyebrow={t("eyebrow")}
          title={t("title")}
          subtitle={t("subtitle")}
        />

        {/* Bento grid: varied cell sizes create an editorial rhythm */}
        <div className="grid grid-cols-1 md:grid-cols-6 gap-4 auto-rows-[minmax(180px,auto)]">
          {/* FEATURE — Workflow Builder (large, with live preview) */}
          <Reveal className="md:col-span-4 md:row-span-2">
            <article className="group relative h-full overflow-hidden rounded-2xl border border-border bg-card p-8 flex flex-col justify-between shadow-[var(--shadow-card)] hover:-translate-y-0.5 transition-transform duration-300">
              <div className="relative z-10 max-w-sm">
                <div className="h-12 w-12 rounded-xl bg-secondary text-primary grid place-items-center mb-5">
                  <Workflow className="h-6 w-6" strokeWidth={1.5} />
                </div>
                <h3 className="font-[var(--font-display)] text-2xl font-semibold text-foreground mb-3">
                  {t("items.workflow.title")}
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {t("items.workflow.desc")}
                </p>
              </div>
              {/* Mini flow preview */}
              <div className="relative mt-6 rounded-xl border border-border bg-secondary/50 p-5 overflow-hidden">
                <div
                  className="absolute inset-0 opacity-60"
                  style={{
                    backgroundImage:
                      "radial-gradient(circle, var(--color-line) 1px, transparent 1px)",
                    backgroundSize: "20px 20px",
                  }}
                />
                <div className="relative flex items-center justify-between gap-2">
                  <FlowNode icon={Bot} label="AI" tone="lapis" />
                  <Connector />
                  <FlowNode icon={GitBranch} label="if" tone="gold" />
                  <Connector />
                  <FlowNode icon={Users} label="CRM" tone="muted" />
                  <Connector />
                  <FlowNode icon={Database} label="KB" tone="lapis" />
                </div>
              </div>
            </article>
          </Reveal>

          {/* Agents */}
          <Reveal className="md:col-span-2" delay={0.05}>
            <ModuleCard
              Icon={Bot}
              accent="lapis"
              title={t("items.agents.title")}
              desc={t("items.agents.desc")}
            />
          </Reveal>

          {/* Prompt Studio */}
          <Reveal className="md:col-span-2" delay={0.1}>
            <ModuleCard
              Icon={FileText}
              accent="gold"
              title={t("items.prompt.title")}
              desc={t("items.prompt.desc")}
            />
          </Reveal>

          {/* Knowledge Base — wide */}
          <Reveal className="md:col-span-3" delay={0.12}>
            <ModuleCard
              Icon={BookOpen}
              accent="lapis"
              title={t("items.knowledge.title")}
              desc={t("items.knowledge.desc")}
              wide
            />
          </Reveal>

          {/* CRM */}
          <Reveal className="md:col-span-3" delay={0.16}>
            <ModuleCard
              Icon={Users}
              accent="gold"
              title={t("items.crm.title")}
              desc={t("items.crm.desc")}
              wide
            />
          </Reveal>

          {/* Integrations */}
          <Reveal className="md:col-span-2" delay={0.2}>
            <ModuleCard
              Icon={Plug}
              accent="gold"
              title={t("items.integrations.title")}
              desc={t("items.integrations.desc")}
            />
          </Reveal>

          {/* Analytics */}
          <Reveal className="md:col-span-2" delay={0.24}>
            <ModuleCard
              Icon={BarChart3}
              accent="lapis"
              title={t("items.analytics.title")}
              desc={t("items.analytics.desc")}
            />
          </Reveal>

          {/* Billing */}
          <Reveal className="md:col-span-2" delay={0.28}>
            <ModuleCard
              Icon={Wallet}
              accent="gold"
              title={t("items.billing.title")}
              desc={t("items.billing.desc")}
            />
          </Reveal>
        </div>
      </Container>
    </section>
  );
}

type Accent = "lapis" | "gold" | "muted";

const iconClasses: Record<Accent, string> = {
  lapis: "bg-secondary text-[var(--color-lapis)]",
  gold: "bg-secondary text-primary",
  muted: "bg-secondary text-muted-foreground",
};

function ModuleCard({
  Icon,
  accent,
  title,
  desc,
  wide = false,
}: {
  Icon: typeof Bot;
  accent: Accent;
  title: string;
  desc: string;
  wide?: boolean;
}) {
  return (
    <article className="group relative h-full overflow-hidden rounded-2xl border border-border bg-card p-7 shadow-[var(--shadow-card)] hover:-translate-y-0.5 transition-transform duration-300">
      <div className="relative">
        <div className={`h-11 w-11 rounded-xl grid place-items-center mb-4 ${iconClasses[accent]}`}>
          <Icon className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <h3 className="font-[var(--font-display)] text-lg font-semibold text-foreground mb-2">
          {title}
        </h3>
        <p className={`text-sm text-muted-foreground leading-relaxed ${wide ? "max-w-md" : ""}`}>
          {desc}
        </p>
      </div>
    </article>
  );
}

function FlowNode({
  icon: Icon,
  label,
  tone,
}: {
  icon: typeof Bot;
  label: string;
  tone: Accent;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 shadow-[var(--shadow-card)]">
      <Icon
        className={`h-4 w-4 ${tone === "gold" ? "text-primary" : tone === "lapis" ? "text-[var(--color-lapis)]" : "text-muted-foreground"}`}
        strokeWidth={1.5}
      />
      <span className="text-[10px] text-muted-foreground">{label}</span>
    </div>
  );
}

function Connector() {
  return (
    <div className="flex-1 h-px bg-border relative min-w-4">
      <span className="absolute -top-1 right-0 h-2 w-2 rounded-full bg-primary/60" />
    </div>
  );
}
