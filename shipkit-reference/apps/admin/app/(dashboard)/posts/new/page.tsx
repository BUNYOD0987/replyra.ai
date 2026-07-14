"use client";

import { useEffect } from "react";
import { useCreatePost, createPostSchema, type CreatePostData } from "@workspace/entities/posts";
import { usePageHeader } from "@/lib/page-header-context";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NewPostPage() {
  const router = useRouter();
  const createPost = useCreatePost();
  const { setPageHeader } = usePageHeader();

  useEffect(() => {
    setPageHeader(
      "New Post",
      "Content Management",
      <Link
        href="/posts"
        className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-xs tracking-wide uppercase hover:border-foreground hover:bg-admin-surface transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Posts
      </Link>
    );
  }, [setPageHeader]);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreatePostData>({
    resolver: zodResolver(createPostSchema),
    defaultValues: {
      title: "",
      slug: "",
      content: "",
      excerpt: "",
      published: false,
    },
  });

  const title = watch("title");

  const onSubmit = async (data: CreatePostData) => {
    try {
      await createPost.mutateAsync(data);
      router.push("/posts");
    } catch (error) {
      console.error("Failed to create post:", error);
    }
  };

  const generateSlug = () => {
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    setValue("slug", slug);
  };

  return (
    <div className="flex-1 p-6">
      <div className="max-w-4xl mx-auto">
        <form onSubmit={handleSubmit(onSubmit)}>
          <div className="space-y-12">
            {/* Title */}
            <div className="space-y-3">
              <label className="block text-[11px] tracking-wide-plus uppercase text-muted-foreground">
                Title
              </label>
              <input
                type="text"
                {...register("title")}
                onBlur={generateSlug}
                className="w-full bg-transparent border-b border-border focus:border-admin-border-focus outline-none text-display text-4xl font-light py-4 transition-colors"
                placeholder="Enter post title..."
              />
              {errors.title && (
                <p className="text-xs text-destructive">{errors.title.message}</p>
              )}
            </div>

            {/* Slug */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-[11px] tracking-wide-plus uppercase text-muted-foreground">
                  URL Slug
                </label>
                <button
                  type="button"
                  onClick={generateSlug}
                  className="text-[10px] tracking-widest-plus uppercase text-admin-text-tertiary hover:text-foreground transition-colors"
                >
                  Generate from Title
                </button>
              </div>
              <input
                type="text"
                {...register("slug")}
                className="w-full bg-admin-surface border border-border focus:border-admin-border-focus outline-none px-4 py-3 text-sm font-mono transition-colors"
                placeholder="post-url-slug"
              />
              {errors.slug && (
                <p className="text-xs text-destructive">{errors.slug.message}</p>
              )}
            </div>

            {/* Excerpt */}
            <div className="space-y-3">
              <label className="block text-[11px] tracking-wide-plus uppercase text-muted-foreground">
                Excerpt
                <span className="text-admin-text-tertiary ml-2">(Optional)</span>
              </label>
              <textarea
                {...register("excerpt")}
                rows={3}
                className="w-full bg-admin-surface border border-border focus:border-admin-border-focus outline-none px-4 py-3 text-sm resize-none transition-colors"
                placeholder="Brief description or summary..."
              />
            </div>

            {/* Content */}
            <div className="space-y-3">
              <label className="block text-[11px] tracking-wide-plus uppercase text-muted-foreground">
                Content
              </label>
              <textarea
                {...register("content")}
                rows={16}
                className="w-full bg-admin-surface border border-border focus:border-admin-border-focus outline-none px-4 py-3 text-sm font-mono resize-none transition-colors"
                placeholder="Write your content here..."
              />
              {errors.content && (
                <p className="text-xs text-destructive">{errors.content.message}</p>
              )}
            </div>

            {/* Published Toggle */}
            <div className="flex items-center gap-4 py-6 border-t border-border">
              <label className="flex items-center gap-3 cursor-pointer group">
                <div className="relative">
                  <input
                    type="checkbox"
                    {...register("published")}
                    className="sr-only peer"
                  />
                  <div className="w-12 h-6 rounded-full border border-border peer-checked:border-foreground peer-checked:bg-foreground transition-all" />
                  <div className="absolute left-1 top-1 w-4 h-4 rounded-full bg-admin-text-tertiary peer-checked:bg-background peer-checked:translate-x-6 transition-transform" />
                </div>
                <span className="text-[11px] tracking-wide-plus uppercase text-muted-foreground group-hover:text-foreground transition-colors">
                  Publish Immediately
                </span>
              </label>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-4 pt-6 border-t border-border">
              <button
                type="submit"
                disabled={isSubmitting || createPost.isPending}
                className="rounded-xl bg-foreground text-background px-8 py-3 text-[11px] tracking-wide-plus uppercase hover:bg-admin-border-focus disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting || createPost.isPending ? "Creating..." : "Create Post"}
              </button>
              <Link
                href="/posts"
                className="rounded-xl border border-border px-8 py-3 text-[11px] tracking-wide-plus uppercase hover:border-foreground hover:bg-admin-surface transition-colors"
              >
                Cancel
              </Link>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
