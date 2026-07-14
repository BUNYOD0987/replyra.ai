"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../client";
import type { CreatePostData, UpdatePostData, PostsQueryParams } from "./types";

/**
 * Posts hooks for React Query + Eden Treaty
 *
 * Usage:
 * import { usePosts, usePost, useCreatePost } from '@workspace/entities/posts'
 */

// Query: Get all posts
export function usePosts(params?: PostsQueryParams) {
  return useQuery({
    queryKey: ["posts", params],
    queryFn: async () => {
      const { data, error } = await api.api.v1.posts.get({
        query: params,
      });

      if (error) throw error;
      return data;
    },
  });
}

// Query: Get single post by ID
export function usePost(id: string) {
  return useQuery({
    queryKey: ["posts", id],
    queryFn: async () => {
      const { data, error } = await api.api.v1.posts({ id }).get();

      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });
}

// Mutation: Create post
export function useCreatePost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (postData: CreatePostData) => {
      const { data, error } = await api.api.v1.posts.post(postData);

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
  });
}

// Mutation: Update post
export function useUpdatePost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdatePostData }) => {
      const { data: result, error } = await api.api.v1.posts({ id }).patch(data);

      if (error) throw error;
      return result;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      queryClient.invalidateQueries({ queryKey: ["posts", variables.id] });
    },
  });
}

// Mutation: Delete post
export function useDeletePost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await api.api.v1.posts({ id }).delete();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
  });
}

// Mutation: Publish/unpublish post
export function usePublishPost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, published }: { id: string; published: boolean }) => {
      const { data, error } = await api.api.v1.posts({ id }).publish.patch({
        published,
      });

      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      queryClient.invalidateQueries({ queryKey: ["posts", variables.id] });
    },
  });
}

/**
 * Legacy: Factory function for custom API client
 * Use direct imports (usePosts, usePost, etc.) for standard usage
 */
export function createPostsHooks(customApi: any) {
  // Query: Get all posts
  function usePosts(params?: PostsQueryParams) {
    return useQuery({
      queryKey: ["posts", params],
      queryFn: async () => {
        const { data, error } = await api.api.v1.posts.get({
          query: params,
        });

        if (error) throw error;
        return data;
      },
    });
  }

  // Query: Get single post by ID
  function usePost(id: string) {
    return useQuery({
      queryKey: ["posts", id],
      queryFn: async () => {
        const { data, error } = await api.api.v1.posts({ id }).get();

        if (error) throw error;
        return data;
      },
      enabled: !!id,
    });
  }

  // Mutation: Create post
  function useCreatePost() {
    const queryClient = useQueryClient();

    return useMutation({
      mutationFn: async (postData: CreatePostData) => {
        const { data, error } = await api.api.v1.posts.post(postData);

        if (error) throw error;
        return data;
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
      },
    });
  }

  // Mutation: Update post
  function useUpdatePost() {
    const queryClient = useQueryClient();

    return useMutation({
      mutationFn: async ({ id, data }: { id: string; data: UpdatePostData }) => {
        const { data: result, error } = await api.api.v1.posts({ id }).patch(data);

        if (error) throw error;
        return result;
      },
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
        queryClient.invalidateQueries({ queryKey: ["posts", variables.id] });
      },
    });
  }

  // Mutation: Delete post
  function useDeletePost() {
    const queryClient = useQueryClient();

    return useMutation({
      mutationFn: async (id: string) => {
        const { data, error } = await api.api.v1.posts({ id }).delete();

        if (error) throw error;
        return data;
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
      },
    });
  }

  // Mutation: Publish/unpublish post
  function usePublishPost() {
    const queryClient = useQueryClient();

    return useMutation({
      mutationFn: async ({ id, published }: { id: string; published: boolean }) => {
        const { data, error } = await api.api.v1.posts({ id }).publish.patch({
          published,
        });

        if (error) throw error;
        return data;
      },
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
        queryClient.invalidateQueries({ queryKey: ["posts", variables.id] });
      },
    });
  }

  // Re-implementation with custom API
  function usePostsCustom(params?: PostsQueryParams) {
    return useQuery({
      queryKey: ["posts", params],
      queryFn: async () => {
        const { data, error } = await customApi.api.v1.posts.get({ query: params });
        if (error) throw error;
        return data;
      },
    });
  }

  function usePostCustom(id: string) {
    return useQuery({
      queryKey: ["posts", id],
      queryFn: async () => {
        const { data, error } = await customApi.api.v1.posts({ id }).get();
        if (error) throw error;
        return data;
      },
      enabled: !!id,
    });
  }

  function useCreatePostCustom() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async (postData: CreatePostData) => {
        const { data, error } = await customApi.api.v1.posts.post(postData);
        if (error) throw error;
        return data;
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
      },
    });
  }

  function useUpdatePostCustom() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async ({ id, data }: { id: string; data: UpdatePostData }) => {
        const { data: result, error } = await customApi.api.v1.posts({ id }).patch(data);
        if (error) throw error;
        return result;
      },
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
        queryClient.invalidateQueries({ queryKey: ["posts", variables.id] });
      },
    });
  }

  function useDeletePostCustom() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async (id: string) => {
        const { data, error } = await customApi.api.v1.posts({ id }).delete();
        if (error) throw error;
        return data;
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
      },
    });
  }

  function usePublishPostCustom() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async ({ id, published }: { id: string; published: boolean }) => {
        const { data, error } = await customApi.api.v1.posts({ id }).publish.patch({ published });
        if (error) throw error;
        return data;
      },
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
        queryClient.invalidateQueries({ queryKey: ["posts", variables.id] });
      },
    });
  }

  return {
    usePosts: usePostsCustom,
    usePost: usePostCustom,
    useCreatePost: useCreatePostCustom,
    useUpdatePost: useUpdatePostCustom,
    useDeletePost: useDeletePostCustom,
    usePublishPost: usePublishPostCustom,
  };
}
