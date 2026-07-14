import type { MetadataRoute } from "next";

/**
 * robots.txt generator
 *
 * Next.js automatically serves this at /robots.txt
 * TODO: Update with your production domain
 */

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://yourapp.com";

export default function robots(): MetadataRoute.Robots {
  const isProduction = process.env.NODE_ENV === "production";

  if (!isProduction) {
    // Don't allow indexing in non-production environments
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/dashboard/",  // Don't index user dashboards
          "/admin/",      // Don't index admin panel
          "/_next/",
        ],
      },
    ],
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
