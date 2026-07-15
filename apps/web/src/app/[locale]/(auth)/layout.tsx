import { Link } from "@/i18n/routing";
import Logo from "@/components/layout/Logo";
import LocaleSwitcher from "@/components/layout/LocaleSwitcher";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="dark bg-background text-foreground min-h-screen grid lg:grid-cols-2">
      {/* Left — form */}
      <div className="flex flex-col px-6 py-8 sm:px-12 lg:px-20">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo className="h-8 w-8" />
            <span className="font-[var(--font-display)] text-xl font-bold text-[var(--color-silk)]">
              Replyra.AI
            </span>
          </Link>
          <LocaleSwitcher />
        </div>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>

      {/* Right — brand panel */}
      <div className="hidden lg:flex relative overflow-hidden border-l border-[var(--color-line)] bg-[var(--color-ink-2)]">
        <div className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-[var(--color-lapis)]/20 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-[var(--color-gold)]/12 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              "radial-gradient(circle, var(--color-silk) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
        />
        <div className="relative flex flex-col justify-center px-20 py-20">
          <h2 className="font-[var(--font-display)] text-4xl font-bold tracking-tight leading-tight text-[var(--color-silk)] max-w-md">
            O'zbekiston uchun <span className="text-gradient">sun'iy intellekt</span> platformasi
          </h2>
          <p className="mt-6 text-lg text-[var(--color-muted)] max-w-md leading-relaxed">
            AI agentlarni quring, sinang va Telegram, WhatsApp va saytga ulang — bitta joyda.
          </p>
          <div className="mt-10 flex items-center gap-6 text-sm text-[var(--color-muted)]">
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-success" /> Click · Payme
            </span>
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-gold)]" /> ZRU-547
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
