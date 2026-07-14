import { z } from "zod";

/**
 * Zod schemas for posts validation
 * Can be used in:
 * - API (Elysia) for request validation
 * - Forms (react-hook-form) with @hookform/resolvers/zod
 * - TypeScript types via z.infer<typeof schema>
 */

// Base post schema (for creation)
export const createPostSchema = z.object({
  title: z.string().min(1, "Title is required"),
  slug: z.string().min(1, "Slug is required").optional(),
  content: z.string().min(1, "Content is required"),
  excerpt: z.string().optional(),
  published: z.boolean().optional().default(false),
});

// Update post schema (all fields optional)
export const updatePostSchema = z.object({
  title: z.string().min(1, "Title is required").optional(),
  slug: z.string().min(1, "Slug is required").optional(),
  content: z.string().min(1, "Content is required").optional(),
  excerpt: z.string().optional(),
  published: z.boolean().optional(),
});

// Publish/unpublish schema
export const publishPostSchema = z.object({
  published: z.boolean(),
});

// Query params schema
export const postsQuerySchema = z.object({
  limit: z.coerce.number().positive().optional(),
  offset: z.coerce.number().nonnegative().optional(),
  published: z.enum(["true", "false"]).optional(),
});

// ID param schema
export const postIdSchema = z.object({
  id: z.string().uuid(),
});
