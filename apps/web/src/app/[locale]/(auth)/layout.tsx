import { Link } from "@/i18n/routing";
import Logo from "@/components/layout/Logo";
import LocaleSwitcher from "@/components/layout/LocaleSwitcher";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background text-foreground min-h-screen grid lg:grid-cols-2">
      {/* Left — form */}
      <div className="flex flex-col px-6 py-8 sm:px-12 lg:px-20">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 text-foreground">
            <Logo className="h-8 w-8" />
            <span className="font-[var(--font-display)] text-xl font-bold">
              Replyra.AI
            </span>
          </Link>
          <LocaleSwitcher variant="app" />
        </div>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>

      {/* Right — brand panel */}
      <div className="hidden lg:flex relative overflow-hidden border-l border-border bg-secondary/60">
        <div
          className="absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              "radial-gradient(circle, var(--color-line) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
        />
        <div className="relative flex flex-col justify-center px-20 py-20">
          <h2 className="font-[var(--font-display)] text-4xl font-bold tracking-tight leading-tight text-foreground max-w-md">
            O'zbekiston uchun <span className="text-primary">sun'iy intellekt</span> platformasi
          </h2>
          <p className="mt-6 text-lg text-muted-foreground max-w-md leading-relaxed">
            AI agentlarni quring, sinang va Telegram, WhatsApp va saytga ulang — bitta joyda.
          </p>
          <div className="mt-10 flex items-center gap-6 text-sm text-muted-foreground">
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-success" /> Click · Payme
            </span>
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" /> ZRU-547
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
