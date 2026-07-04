import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import {
  Play,
  Bot,
  MessageSquare,
  GitBranch,
  Zap,
  Clock,
  Code,
  Webhook,
  UserCog,
  Flag,
} from "lucide-react";

type NodeDef = {
  key: string;
  Icon: typeof Play;
  tone: "lapis" | "gold" | "muted";
};

const NODES: NodeDef[] = [
  { key: "start", Icon: Play, tone: "gold" },
  { key: "ai", Icon: Bot, tone: "lapis" },
  { key: "message", Icon: MessageSquare, tone: "muted" },
  { key: "condition", Icon: GitBranch, tone: "gold" },
  { key: "action", Icon: Zap, tone: "lapis" },
  { key: "delay", Icon: Clock, tone: "muted" },
  { key: "api", Icon: Code, tone: "lapis" },
  { key: "webhook", Icon: Webhook, tone: "muted" },
  { key: "handoff", Icon: UserCog, tone: "gold" },
  { key: "finish", Icon: Flag, tone: "gold" },
];

const toneClasses: Record<NodeDef["tone"], string> = {
  lapis: "border-[var(--color-lapis)]/40 text-[var(--color-lapis-glow)] bg-[var(--color-lapis)]/5",
  gold: "border-[var(--color-gold)]/40 text-[var(--color-gold)] bg-[var(--color-gold)]/5",
  muted: "border-[var(--color-line)] text-[var(--color-muted)] bg-white/[0.02]",
};

export default async function Workflow() {
  const t = await getTranslations("workflow");

  return (
    <section className="py-24 md:py-32 border-t border-[var(--color-line)]">
      <Container>
        <div className="grid lg:grid-cols-[0.85fr_1.15fr] gap-12 lg:gap-16 items-center">
          {/* Left: copy */}
          <div>
            <div className="eyebrow mb-5 text-[var(--color-gold)]">
              <span className="inline-flex items-center gap-2">
                <span className="h-px w-6 bg-[var(--color-gold)]/60" />
                {t("eyebrow")}
              </span>
            </div>
            <h2 className="font-[var(--font-display)] text-4xl md:text-5xl font-bold tracking-tight leading-[1.05] [text-wrap:balance]">
              {t("title")}
            </h2>
            <p className="mt-5 text-lg text-[var(--color-muted)] max-w-lg leading-relaxed">
              {t("subtitle")}
            </p>
          </div>

          {/* Right: node canvas */}
          <Reveal>
            <div className="relative rounded-3xl border border-[var(--color-line)] bg-[var(--color-ink-2)]/60 p-8 overflow-hidden">
              {/* dotted grid bg */}
              <div
                className="absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    "radial-gradient(circle, var(--color-line) 1px, transparent 1px)",
                  backgroundSize: "24px 24px",
                }}
              />
              {/* flow */}
              <div className="relative grid grid-cols-2 sm:grid-cols-5 gap-3">
                {NODES.map(({ key, Icon, tone }, i) => (
                  <div
                    key={key}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-3 ${toneClasses[tone]} backdrop-blur-sm`}
                  >
                    <Icon className="h-5 w-5" strokeWidth={1.5} />
                    <span className="text-[11px] text-center text-[var(--color-silk)]/80 leading-tight">
                      {t(`nodes.${key}`)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Sample connecting curve (decorative SVG overlay) */}
              <svg
                aria-hidden="true"
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox="0 0 400 300"
                preserveAspectRatio="none"
              >
                <title>Workflow connection diagram (decorative)</title>
                <path
                  d="M 40 50 Q 120 10, 200 80 T 360 120"
                  stroke="var(--color-gold)"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                  fill="none"
                  opacity="0.5"
                />
                <circle cx="40" cy="50" r="3" fill="var(--color-gold)" />
                <circle cx="360" cy="120" r="3" fill="var(--color-lapis-glow)" />
              </svg>
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
