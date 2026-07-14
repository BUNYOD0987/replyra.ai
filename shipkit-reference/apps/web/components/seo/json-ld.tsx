/**
 * JSON-LD Structured Data Components
 *
 * Usage in any page/layout (server component):
 *
 * ```tsx
 * import { WebApplicationJsonLd, FAQJsonLd } from "@/components/seo/json-ld";
 *
 * export default function Page() {
 *   return (
 *     <>
 *       <WebApplicationJsonLd
 *         name="YourApp"
 *         description="Your app description"
 *         url="https://yourapp.com"
 *       />
 *       <FAQJsonLd
 *         questions={[
 *           { question: "What is YourApp?", answer: "It's awesome." },
 *         ]}
 *       />
 *       <main>...</main>
 *     </>
 *   );
 * }
 * ```
 */

// ── WebApplication ─────────────────────────────────────────────────────────

interface WebApplicationJsonLdProps {
  name: string;
  description: string;
  url: string;
  applicationCategory?: string;
  operatingSystem?: string;
  price?: string;
  priceCurrency?: string;
  screenshot?: string;
}

export function WebApplicationJsonLd({
  name,
  description,
  url,
  applicationCategory = "BusinessApplication",
  operatingSystem = "Web",
  price = "0",
  priceCurrency = "USD",
  screenshot,
}: WebApplicationJsonLdProps) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name,
    description,
    url,
    applicationCategory,
    operatingSystem,
    offers: {
      "@type": "Offer",
      price,
      priceCurrency,
    },
    ...(screenshot && { screenshot }),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

// ── FAQPage ────────────────────────────────────────────────────────────────

interface FAQItem {
  question: string;
  answer: string;
}

interface FAQJsonLdProps {
  questions: FAQItem[];
}

export function FAQJsonLd({ questions }: FAQJsonLdProps) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.map((q) => ({
      "@type": "Question",
      name: q.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: q.answer,
      },
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

// ── Organization ───────────────────────────────────────────────────────────

interface OrganizationJsonLdProps {
  name: string;
  url: string;
  logo?: string;
  description?: string;
  sameAs?: string[]; // Social media URLs
}

export function OrganizationJsonLd({
  name,
  url,
  logo,
  description,
  sameAs,
}: OrganizationJsonLdProps) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name,
    url,
    ...(logo && { logo }),
    ...(description && { description }),
    ...(sameAs && { sameAs }),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

// ── SoftwareApplication (for app stores / product pages) ──────────────────

interface SoftwareApplicationJsonLdProps {
  name: string;
  description: string;
  url: string;
  aggregateRating?: {
    ratingValue: number;
    reviewCount: number;
  };
}

export function SoftwareApplicationJsonLd({
  name,
  description,
  url,
  aggregateRating,
}: SoftwareApplicationJsonLdProps) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name,
    description,
    url,
    applicationCategory: "WebApplication",
    ...(aggregateRating && {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: aggregateRating.ratingValue,
        reviewCount: aggregateRating.reviewCount,
      },
    }),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}
