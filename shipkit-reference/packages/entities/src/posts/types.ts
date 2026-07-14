import { posts } from "@workspace/db";
import { z } from "zod";
import {
  createPostSchema,
  updatePostSchema,
  publishPostSchema,
  postsQuerySchema,
  postIdSchema,
} from "./schemas";

/**
 * Post entity types - inferred from Drizzle schema and Zod
 */

// Main entity type from Drizzle
export type Post = typeof posts.$inferSelect;

// Zod-inferred types for validation
export type CreatePostData = z.infer<typeof createPostSchema>;
export type UpdatePostData = z.infer<typeof updatePostSchema>;
export type PublishPostData = z.infer<typeof publishPostSchema>;
export type PostsQueryParams = z.infer<typeof postsQuerySchema>;
export type PostIdParams = z.infer<typeof postIdSchema>;

// API Response types
export interface PostsResponse {
  success: boolean;
  data: Post[];
  pagination: {
    limit: number;
    offset: number;
  };
}

export interface PostResponse {
  success: boolean;
  data: Post;
}
