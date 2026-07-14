"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { signIn } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await signIn.email({
        email,
        password,
      });

      if (result.error) {
        throw new Error(result.error.message || "Invalid credentials");
      }

      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Left side - Decorative geometric pattern */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-admin-surface">
        {/* Grid pattern */}
        <div className="absolute inset-0 admin-grid-pattern" />

        {/* Diagonal accent lines */}
        <div className="absolute inset-0">
          <div
            className="admin-diagonal-line"
            style={{ top: '20%', transform: 'rotate(-35deg)' }}
          />
          <div
            className="admin-diagonal-line"
            style={{ top: '60%', transform: 'rotate(-35deg)' }}
          />
        </div>

        {/* Corner accent */}
        <div className="absolute bottom-12 left-12">
          <div className="w-[120px] h-[120px] border border-border" />
          <div className="absolute -bottom-5 left-5 w-20 h-20 bg-border" />
        </div>

        {/* Brand text */}
        <div className="absolute top-12 left-12">
          <span className="text-display text-sm tracking-widest-plus text-muted-foreground uppercase">
            Astervis
          </span>
        </div>
      </div>

      {/* Right side - Login form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center px-8 sm:px-16 lg:px-24">
        <div className="w-full max-w-sm">
          {/* Header */}
          <div className="mb-16">
            <div className="flex items-center gap-3 mb-8">
              <div className="w-8 h-px bg-muted-foreground" />
              <span className="text-[11px] tracking-wider-plus text-muted-foreground uppercase font-medium">
                Admin Panel
              </span>
            </div>

            <h1 className="text-display text-5xl font-light text-foreground leading-tight tracking-tight mb-4">
              Sign In
            </h1>

            <p className="text-sm text-muted-foreground font-light leading-relaxed">
              Enter your credentials to access the dashboard
            </p>
          </div>

          {/* Error message */}
          {error && (
            <div className="mb-8 flex items-center gap-3 p-4 bg-destructive/5 border border-destructive/15">
              <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
              <span className="text-[13px] text-destructive font-normal">
                {error}
              </span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label
                htmlFor="email"
                className={`block text-[11px] tracking-wide-plus uppercase mb-3 font-medium transition-colors duration-200 ${
                  focusedField === 'email' ? 'text-foreground' : 'text-muted-foreground'
                }`}
              >
                Email Address
              </label>
              <input
                type="email"
                id="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onFocus={() => setFocusedField('email')}
                onBlur={() => setFocusedField(null)}
                className={`w-full py-4 bg-transparent border-0 border-b text-foreground text-[15px] font-light placeholder:text-admin-text-tertiary transition-colors duration-200 ${
                  focusedField === 'email' ? 'border-admin-border-focus' : 'border-border'
                }`}
                placeholder="admin@company.com"
                required
                disabled={loading}
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className={`block text-[11px] tracking-wide-plus uppercase mb-3 font-medium transition-colors duration-200 ${
                  focusedField === 'password' ? 'text-foreground' : 'text-muted-foreground'
                }`}
              >
                Password
              </label>
              <input
                type="password"
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={() => setFocusedField('password')}
                onBlur={() => setFocusedField(null)}
                className={`w-full py-4 bg-transparent border-0 border-b text-foreground text-[15px] font-light placeholder:text-admin-text-tertiary transition-colors duration-200 ${
                  focusedField === 'password' ? 'border-admin-border-focus' : 'border-border'
                }`}
                placeholder="••••••••••••"
                required
                disabled={loading}
              />
            </div>

            <div className="pt-8">
              <button
                type="submit"
                disabled={loading}
                className="w-full py-[18px] px-8 bg-primary text-primary-foreground text-xs font-medium tracking-wide-plus uppercase transition-all duration-200 hover:bg-accent hover:-translate-y-px disabled:bg-muted disabled:cursor-not-allowed"
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="inline-block w-3.5 h-3.5 border-[1.5px] border-primary-foreground border-t-transparent rounded-full animate-spin" />
                    Authenticating
                  </span>
                ) : (
                  'Continue'
                )}
              </button>
            </div>
          </form>

          {/* Footer */}
          <div className="mt-16 pt-8 border-t border-border">
            <p className="text-xs text-admin-text-tertiary font-light leading-relaxed">
              Access restricted to authorized personnel.
              <br />
              All sessions are monitored and logged.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
