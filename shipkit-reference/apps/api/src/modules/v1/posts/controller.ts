import Elysia from "elysia";
import { ctx } from "../../../lib/context";
import { rbacPlugin } from "../../../lib/rbac";
import { posts } from "@workspace/db";
import { eq, desc } from "@workspace/db";
import {
  createPostSchema,
  updatePostSchema,
  publishPostSchema,
  postsQuerySchema,
  postIdSchema,
} from "@workspace/entities/posts";

/**
 * Posts Controller - Demo CRUD entity for boilerplate
 *
 * Uses Zod schemas from @workspace/entities for validation
 *
 * Эндпоинты:
 * - GET /api/v1/posts - список постов
 * - GET /api/v1/posts/:id - получить пост
 * - POST /api/v1/posts - создать пост
 * - PATCH /api/v1/posts/:id - обновить пост
 * - DELETE /api/v1/posts/:id - удалить пост
 * - PATCH /api/v1/posts/:id/publish - опубликовать пост
 */

export const postsController = new Elysia({
  name: "postsController",
  prefix: "/posts",
})
  .use(ctx)
  .use(rbacPlugin)

  // GET /api/v1/posts - Список постов (публичные или все для авторизованных)
  .get(
    "/",
    async ({ drizzle, user, isAuthenticated, query }) => {
      const { limit = 20, offset = 0, published } = query;

      // Формируем запрос с учетом условий без переназначения типов
      let result;

      if (!isAuthenticated) {
        // Если пользователь не авторизован, показываем только опубликованные
        result = await drizzle
          .select()
          .from(posts)
          .where(eq(posts.published, true))
          .limit(Number(limit))
          .offset(Number(offset))
          .orderBy(desc(posts.createdAt));
      } else if (published !== undefined) {
        // Авторизованный с фильтром published
        result = await drizzle
          .select()
          .from(posts)
          .where(eq(posts.published, published === 'true'))
          .limit(Number(limit))
          .offset(Number(offset))
          .orderBy(desc(posts.createdAt));
      } else {
        // Авторизованный без фильтра - все посты
        result = await drizzle
          .select()
          .from(posts)
          .limit(Number(limit))
          .offset(Number(offset))
          .orderBy(desc(posts.createdAt));
      }

      return {
        success: true,
        data: result,
        pagination: {
          limit: Number(limit),
          offset: Number(offset),
        },
      };
    },
    {
      query: postsQuerySchema,
      detail: {
        tags: ["Posts"],
        summary: "List posts",
        description: "Get list of posts. Public users see only published posts.",
      },
    }
  )

  // GET /api/v1/posts/:id - Получить пост
  .get(
    "/:id",
    async ({ drizzle, params, user, isAuthenticated, set }) => {
      const { id } = params;

      const [post] = await drizzle
        .select()
        .from(posts)
        .where(eq(posts.id, id))
        .limit(1);

      if (!post) {
        set.status = 404;
        return {
          success: false,
          message: "Post not found",
        };
      }

      // Если пост не опубликован, разрешаем просмотр только автору или авторизованным
      if (!post.published && (!isAuthenticated || (user && post.authorId !== user.id))) {
        set.status = 403;
        return {
          success: false,
          message: "Access denied to unpublished post",
        };
      }

      return {
        success: true,
        data: post,
      };
    },
    {
      params: postIdSchema,
      detail: {
        tags: ["Posts"],
        summary: "Get post by ID",
        description: "Get single post. Unpublished posts require authentication.",
      },
    }
  )

  // POST /api/v1/posts - Создать пост
  .post(
    "/",
    async ({ drizzle, body, user, set }) => {
      const slug = body.slug || body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');

      const [newPost] = await drizzle
        .insert(posts)
        .values({
          title: body.title,
          slug,
          content: body.content,
          excerpt: body.excerpt,
          published: body.published || false,
          authorId: user!.id,
        })
        .returning();

      set.status = 201;
      return {
        success: true,
        data: newPost,
      };
    },
    {
      body: createPostSchema,
      rbac: {
        permission: { posts: ["create"] },
      },
      detail: {
        tags: ["Posts"],
        summary: "Create post",
        description: "Create new post. Requires posts.create permission.",
      },
    }
  )

  // PATCH /api/v1/posts/:id - Обновить пост
  .patch(
    "/:id",
    async ({ drizzle, params, body, user, set }) => {
      const { id } = params;

      // Проверяем существование поста
      const [existingPost] = await drizzle
        .select()
        .from(posts)
        .where(eq(posts.id, id))
        .limit(1);

      if (!existingPost) {
        set.status = 404;
        return {
          success: false,
          message: "Post not found",
        };
      }

      // Обновляем пост
      const [updatedPost] = await drizzle
        .update(posts)
        .set(body)
        .where(eq(posts.id, id))
        .returning();

      return {
        success: true,
        data: updatedPost,
      };
    },
    {
      params: postIdSchema,
      body: updatePostSchema,
      rbac: {
        permission: { posts: ["update"] },
      },
      detail: {
        tags: ["Posts"],
        summary: "Update post",
        description: "Update existing post. Requires posts.update permission.",
      },
    }
  )

  // DELETE /api/v1/posts/:id - Удалить пост
  .delete(
    "/:id",
    async ({ drizzle, params, set }) => {
      const { id } = params;

      const [deletedPost] = await drizzle
        .delete(posts)
        .where(eq(posts.id, id))
        .returning();

      if (!deletedPost) {
        set.status = 404;
        return {
          success: false,
          message: "Post not found",
        };
      }

      return {
        success: true,
        message: "Post deleted successfully",
        data: deletedPost,
      };
    },
    {
      params: postIdSchema,
      rbac: {
        permission: { posts: ["delete"] },
      },
      detail: {
        tags: ["Posts"],
        summary: "Delete post",
        description: "Delete post. Requires posts.delete permission.",
      },
    }
  )

  // PATCH /api/v1/posts/:id/publish - Опубликовать/снять с публикации пост
  .patch(
    "/:id/publish",
    async ({ drizzle, params, body, set }) => {
      const { id } = params;
      const { published } = body;

      const [existingPost] = await drizzle
        .select()
        .from(posts)
        .where(eq(posts.id, id))
        .limit(1);

      if (!existingPost) {
        set.status = 404;
        return {
          success: false,
          message: "Post not found",
        };
      }

      const [updatedPost] = await drizzle
        .update(posts)
        .set({ published })
        .where(eq(posts.id, id))
        .returning();

      return {
        success: true,
        message: `Post ${published ? 'published' : 'unpublished'} successfully`,
        data: updatedPost,
      };
    },
    {
      params: postIdSchema,
      body: publishPostSchema,
      rbac: {
        permission: { posts: ["publish"] },
      },
      detail: {
        tags: ["Posts"],
        summary: "Publish/unpublish post",
        description: "Toggle post publication status. Requires posts.publish permission.",
      },
    }
  );
