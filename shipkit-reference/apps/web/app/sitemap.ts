import type { MetadataRoute } from "next";

/**
 * Dynamic sitemap generator
 *
 * Next.js automatically serves this at /sitemap.xml
 * Update the static routes array and add any dynamic routes from your DB.
 *
 * TODO: Replace APP_URL with your production domain (or use env var)
 */

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://yourapp.com";
const LOCALES = ["en"]; // TODO: Add your supported locales

// Static routes that every user can access
const staticRoutes = [
  "/",
  "/pricing",
  "/login",
  "/signup",
  // TODO: Add more static pages
  // "/about",
  // "/blog",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Build sitemap entries for all static routes × locales
  const staticEntries: MetadataRoute.Sitemap = staticRoutes.flatMap((route) =>
    LOCALES.map((locale) => ({
      url: `${APP_URL}/${locale}${route === "/" ? "" : route}`,
      lastModified: new Date(),
      changeFrequency: route === "/" ? "weekly" : "monthly",
      priority: route === "/" ? 1.0 : 0.8,
    }))
  );

  // TODO: Add dynamic routes from your database
  // Example — blog posts:
  // const posts = await db.select().from(postsTable).where(eq(postsTable.published, true));
  // const dynamicEntries = posts.map((post) => ({
  //   url: `${APP_URL}/en/blog/${post.slug}`,
  //   lastModified: post.updatedAt,
  //   changeFrequency: "monthly" as const,
  //   priority: 0.6,
  // }));

  return [
    ...staticEntries,
    // ...dynamicEntries,
  ];
}
