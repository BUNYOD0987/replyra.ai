"use client";

import { usePost, useUpdatePost, useDeletePost, updatePostSchema, type UpdatePostData } from "@workspace/entities/posts";
import { usePageHeader } from "@/lib/page-header-context";
import { useRouter, useParams } from "next/navigation";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { ArrowLeft, Trash2 } from "lucide-react";

export default function EditPostPage() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;

  const { data, isLoading } = usePost(id);
  const updatePost = useUpdatePost();
  const deletePost = useDeletePost();
  const { setPageHeader } = usePageHeader();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UpdatePostData>({
    resolver: zodResolver(updatePostSchema),
    defaultValues: {
      title: "",
      slug: "",
      content: "",
      excerpt: "",
      published: false,
    },
  });

  const title = watch("title");

  useEffect(() => {
    if (data?.data) {
      const post = data.data;
      reset({
        title: post.title,
        slug: post.slug,
        content: post.content,
        excerpt: post.excerpt || "",
        published: post.published,
      });
    }
  }, [data, reset]);

  useEffect(() => {
    if (data?.data) {
      setPageHeader(
        "Edit Post",
        "Content Management",
        <div className="flex items-center gap-2">
          <Link
            href="/posts"
            className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-xs tracking-wide uppercase hover:border-foreground hover:bg-admin-surface transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Posts
          </Link>
          <button
            onClick={handleDelete}
            className="inline-flex items-center gap-2 rounded-xl border border-destructive text-destructive px-4 py-2 text-xs tracking-wide uppercase hover:bg-destructive hover:text-destructive-foreground transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Delete Post
          </button>
        </div>
      );
    }
  }, [data, setPageHeader]);

  const onSubmit = async (formData: UpdatePostData) => {
    try {
      await updatePost.mutateAsync({ id, data: formData });
      router.push("/posts");
    } catch (error) {
      console.error("Failed to update post:", error);
    }
  };

  const handleDelete = async () => {
    if (confirm("Are you sure you want to delete this post? This action cannot be undone.")) {
      try {
        await deletePost.mutateAsync(id);
        router.push("/posts");
      } catch (error) {
        console.error("Failed to delete post:", error);
      }
    }
  };

  const generateSlug = () => {
    if (title) {
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      setValue("slug", slug);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="text-muted-foreground text-[11px] tracking-wide-plus uppercase">
          Loading post...
        </div>
      </div>
    );
  }

  if (!data?.data) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="text-center">
          <p className="text-muted-foreground text-[11px] tracking-wide-plus uppercase mb-4">
            Post not found
          </p>
          <Link
            href="/posts"
            className="inline-block rounded-xl border border-border px-6 py-3 text-[11px] tracking-wide-plus uppercase hover:bg-admin-surface transition-colors"
          >
            Back to Posts
          </Link>
        </div>
      </div>
    );
  }

  const post = data.data;

  return (
    <div className="flex-1 p-6">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-12 gap-8">
          {/* Main Form */}
          <form onSubmit={handleSubmit(onSubmit)} className="col-span-8 space-y-12">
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
                  Regenerate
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

            {/* Actions */}
            <div className="flex items-center gap-4 pt-6 border-t border-border">
              <button
                type="submit"
                disabled={isSubmitting || updatePost.isPending}
                className="rounded-xl bg-foreground text-background px-8 py-3 text-[11px] tracking-wide-plus uppercase hover:bg-admin-border-focus disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting || updatePost.isPending ? "Saving..." : "Save Changes"}
              </button>
              <Link
                href="/posts"
                className="rounded-xl border border-border px-8 py-3 text-[11px] tracking-wide-plus uppercase hover:border-foreground hover:bg-admin-surface transition-colors"
              >
                Cancel
              </Link>
            </div>
          </form>

          {/* Sidebar Meta */}
          <div className="col-span-4 space-y-8">
            {/* Publication Status */}
            <div className="rounded-xl border border-border p-6 space-y-6">
              <p className="text-[10px] tracking-widest-plus uppercase text-admin-text-tertiary">
                Publication
              </p>

              <div className="space-y-4">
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
                    Published
                  </span>
                </label>

                <div className="pt-4 border-t border-border space-y-2">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-admin-text-tertiary tracking-wider uppercase">Status</span>
                    <span className={`tracking-wider uppercase ${watch("published") ? 'text-foreground' : 'text-muted-foreground'}`}>
                      {watch("published") ? 'Live' : 'Draft'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Post Meta */}
            <div className="rounded-xl border border-border p-6 space-y-4">
              <p className="text-[10px] tracking-widest-plus uppercase text-admin-text-tertiary">
                Metadata
              </p>

              <div className="space-y-3">
                <div className="flex justify-between text-[10px]">
                  <span className="text-admin-text-tertiary tracking-wider uppercase">ID</span>
                  <span className="text-muted-foreground font-mono">{post.id.slice(0, 8)}...</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span className="text-admin-text-tertiary tracking-wider uppercase">Created</span>
                  <span className="text-muted-foreground">
                    {new Date(post.createdAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span className="text-admin-text-tertiary tracking-wider uppercase">Modified</span>
                  <span className="text-muted-foreground">
                    {new Date(post.updatedAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
