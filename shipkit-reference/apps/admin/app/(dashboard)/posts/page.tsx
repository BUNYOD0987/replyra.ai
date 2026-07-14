"use client";

import { useEffect } from "react";
import { usePosts, useDeletePost, usePublishPost } from "@workspace/entities/posts";
import { usePageHeader } from "@/lib/page-header-context";
import Link from "next/link";
import { Trash2, Edit, Eye, EyeOff, Plus } from "lucide-react";

export default function PostsPage() {
  const { data, isLoading } = usePosts();
  const deletePost = useDeletePost();
  const publishPost = usePublishPost();
  const { setPageHeader } = usePageHeader();

  useEffect(() => {
    setPageHeader(
      "Posts",
      "Content Management",
      <Link
        href="/posts/new"
        className="inline-flex items-center gap-2 rounded-xl bg-foreground text-background px-4 py-2 text-xs tracking-wide uppercase hover:bg-admin-border-focus transition-colors"
      >
        <Plus className="w-4 h-4" />
        Create New Post
      </Link>
    );
  }, [setPageHeader]);

  const handleDelete = async (id: string) => {
    if (confirm("Are you sure you want to delete this post?")) {
      await deletePost.mutateAsync(id);
    }
  };

  const handleTogglePublish = async (id: string, currentStatus: boolean) => {
    await publishPost.mutateAsync({ id, published: !currentStatus });
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="text-muted-foreground text-[11px] tracking-wide-plus uppercase">
          Loading posts...
        </div>
      </div>
    );
  }

  const posts = data?.data || [];

  return (
    <div className="flex-1 p-6">
        {posts.length === 0 ? (
          <div className="admin-grid-pattern min-h-[400px] flex items-center justify-center">
            <div className="text-center">
              <p className="text-muted-foreground text-[11px] tracking-wide-plus uppercase mb-4">
                No posts found
              </p>
              <Link
                href="/posts/new"
                className="inline-block border border-border px-6 py-3 text-[11px] tracking-wide-plus uppercase hover:bg-admin-surface transition-colors"
              >
                Create First Post
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-px">
            {/* Table Header */}
            <div className="grid grid-cols-12 gap-6 px-6 py-4 bg-admin-surface border border-border">
              <div className="col-span-5">
                <p className="text-[10px] tracking-widest-plus uppercase text-admin-text-tertiary">
                  Title
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[10px] tracking-widest-plus uppercase text-admin-text-tertiary">
                  Status
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[10px] tracking-widest-plus uppercase text-admin-text-tertiary">
                  Created
                </p>
              </div>
              <div className="col-span-3 text-right">
                <p className="text-[10px] tracking-widest-plus uppercase text-admin-text-tertiary">
                  Actions
                </p>
              </div>
            </div>

            {/* Posts Rows */}
            {posts.map((post: any) => (
              <div
                key={post.id}
                className="group grid grid-cols-12 gap-6 px-6 py-6 bg-background border border-border hover:border-admin-border-focus transition-all hover:bg-admin-surface"
              >
                <div className="col-span-5 flex flex-col justify-center">
                  <h3 className="text-display text-2xl font-light mb-1 group-hover:text-admin-border-focus transition-colors">
                    {post.title}
                  </h3>
                  <p className="text-[11px] text-admin-text-tertiary tracking-wide">
                    /{post.slug}
                  </p>
                </div>

                <div className="col-span-2 flex items-center">
                  <span
                    className={`text-[10px] tracking-widest-plus uppercase px-3 py-1 border ${
                      post.published
                        ? "border-foreground text-foreground"
                        : "border-muted-foreground text-muted-foreground"
                    }`}
                  >
                    {post.published ? "Published" : "Draft"}
                  </span>
                </div>

                <div className="col-span-2 flex items-center">
                  <p className="text-[11px] text-muted-foreground">
                    {new Date(post.createdAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                </div>

                <div className="col-span-3 flex items-center justify-end gap-2">
                  <Link
                    href={`/posts/${post.id}`}
                    className="p-2 border border-border hover:border-foreground hover:bg-foreground hover:text-background transition-all"
                    title="Edit"
                  >
                    <Edit className="w-4 h-4" />
                  </Link>
                  <button
                    onClick={() => handleTogglePublish(post.id, post.published)}
                    className="p-2 border border-border hover:border-foreground hover:bg-foreground hover:text-background transition-all"
                    title={post.published ? "Unpublish" : "Publish"}
                  >
                    {post.published ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    onClick={() => handleDelete(post.id)}
                    className="p-2 border border-border hover:border-destructive hover:bg-destructive hover:text-destructive-foreground transition-all"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Stats Footer */}
        <div className="border-t border-border mt-8 pt-4">
          <p className="text-[10px] tracking-widest-plus uppercase text-admin-text-tertiary">
            Total Posts: {posts.length}
          </p>
        </div>
      </div>
  );
}
