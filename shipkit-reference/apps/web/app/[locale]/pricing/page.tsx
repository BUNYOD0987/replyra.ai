"use client";

import type { Metadata } from "next";
import { useState } from "react";
import { Check, Zap, Loader2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { useSession } from "@/lib/auth";
import { Link } from "@/i18n/navigation";

// TODO: Customize these plans and features
const FREE_FEATURES = [
  "Up to 3 projects",
  "Basic analytics",
  "Email support",
  "API access (100 req/day)",
];

const PRO_FEATURES = [
  "Unlimited projects",
  "Advanced analytics",
  "Priority support",
  "API access (10,000 req/day)",
  "Custom integrations",
  "Team collaboration",
  "Export to CSV/PDF",
];

const MONTHLY_PRICE = 19;
const ANNUAL_PRICE = 12; // per month, billed annually
const ANNUAL_SAVINGS = Math.round(((MONTHLY_PRICE - ANNUAL_PRICE) / MONTHLY_PRICE) * 100);

async function createCheckout(plan: "monthly" | "annual"): Promise<string> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ plan }),
  });

  if (!res.ok) {
    throw new Error("Failed to create checkout session");
  }

  const { checkoutUrl } = await res.json();
  return checkoutUrl;
}

function UpgradeButton({
  plan,
  isLoggedIn,
}: {
  plan: "monthly" | "annual";
  isLoggedIn: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleClick = async () => {
    if (!isLoggedIn) return;

    setLoading(true);
    setError("");
    try {
      const url = await createCheckout(plan);
      window.location.href = url;
    } catch (err) {
      setError("Failed to start checkout. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (!isLoggedIn) {
    return (
      <Button className="w-full" asChild>
        <Link href="/signup">Get Started Free</Link>
      </Button>
    );
  }

  return (
    <div>
      <Button className="w-full" onClick={handleClick} disabled={loading}>
        {loading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Redirecting...
          </>
        ) : (
          "Upgrade to Pro"
        )}
      </Button>
      {error && <p className="text-sm text-destructive mt-2 text-center">{error}</p>}
    </div>
  );
}

export default function PricingPage() {
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "annual">("annual");
  const { data: session } = useSession();
  const isLoggedIn = !!session?.user;

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-24 max-w-5xl">
        {/* Header */}
        <div className="text-center mb-16 space-y-4">
          <h1 className="text-4xl sm:text-5xl font-bold text-foreground">
            Simple, Transparent Pricing
          </h1>
          <p className="text-xl text-muted-foreground">
            Start free, upgrade when you need more
          </p>

          {/* Billing toggle */}
          <div className="flex items-center justify-center gap-4 mt-8">
            <span
              className={`text-sm font-medium cursor-pointer ${
                billingPeriod === "monthly" ? "text-foreground" : "text-muted-foreground"
              }`}
              onClick={() => setBillingPeriod("monthly")}
            >
              Monthly
            </span>

            <button
              onClick={() =>
                setBillingPeriod((p) => (p === "monthly" ? "annual" : "monthly"))
              }
              className={`relative w-12 h-6 rounded-full transition-colors ${
                billingPeriod === "annual" ? "bg-primary" : "bg-muted"
              }`}
            >
              <span
                className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  billingPeriod === "annual" ? "translate-x-7" : "translate-x-1"
                }`}
              />
            </button>

            <span
              className={`text-sm font-medium cursor-pointer flex items-center gap-2 ${
                billingPeriod === "annual" ? "text-foreground" : "text-muted-foreground"
              }`}
              onClick={() => setBillingPeriod("annual")}
            >
              Annual
              {billingPeriod === "annual" && (
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                  Save {ANNUAL_SAVINGS}%
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Pricing cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-3xl mx-auto">
          {/* Free plan */}
          <div className="rounded-2xl border border-border bg-card p-8 space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-foreground">Free</h2>
              <p className="text-muted-foreground mt-1">Perfect to get started</p>
            </div>

            <div>
              <span className="text-5xl font-bold text-foreground">$0</span>
              <span className="text-muted-foreground ml-2">/ month</span>
            </div>

            <Button variant="outline" className="w-full" asChild>
              <Link href="/signup">Get Started</Link>
            </Button>

            <ul className="space-y-3">
              {FREE_FEATURES.map((feature) => (
                <li key={feature} className="flex items-center gap-3 text-sm text-muted-foreground">
                  <Check className="w-4 h-4 text-primary shrink-0" />
                  {feature}
                </li>
              ))}
            </ul>
          </div>

          {/* Pro plan */}
          <div className="relative rounded-2xl border-2 border-primary bg-card p-8 space-y-6">
            {/* Best Value badge */}
            {billingPeriod === "annual" && (
              <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-primary text-primary-foreground text-sm font-semibold shadow-lg">
                  <Zap className="w-3.5 h-3.5" />
                  Best Value
                </span>
              </div>
            )}

            <div>
              <h2 className="text-2xl font-bold text-foreground">Pro</h2>
              <p className="text-muted-foreground mt-1">For power users and teams</p>
            </div>

            <div>
              <span className="text-5xl font-bold text-foreground">
                ${billingPeriod === "annual" ? ANNUAL_PRICE : MONTHLY_PRICE}
              </span>
              <span className="text-muted-foreground ml-2">/ month</span>
              {billingPeriod === "annual" && (
                <p className="text-sm text-muted-foreground mt-1">
                  Billed ${ANNUAL_PRICE * 12} annually
                </p>
              )}
            </div>

            <UpgradeButton plan={billingPeriod} isLoggedIn={isLoggedIn} />

            <ul className="space-y-3">
              {PRO_FEATURES.map((feature) => (
                <li key={feature} className="flex items-center gap-3 text-sm text-foreground">
                  <Check className="w-4 h-4 text-primary shrink-0" />
                  {feature}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* FAQ link */}
        <p className="text-center text-muted-foreground mt-12 text-sm">
          Questions?{" "}
          <Link href="/#faq" className="text-primary hover:text-primary/80 underline">
            Check our FAQ
          </Link>{" "}
          or{" "}
          <a href="mailto:support@yourapp.com" className="text-primary hover:text-primary/80 underline">
            contact us
          </a>
          .
        </p>
      </div>
    </div>
  );
}
