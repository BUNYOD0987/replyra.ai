/**
 * Posts Page — Demo entity for CRUD pattern
 *
 * This page demonstrates the full-stack entity pattern:
 * - React Query hooks from @workspace/entities
 * - Type-safe API calls via Eden Treaty
 * - Pagination with offset/limit
 *
 * TODO: Replace with your own entity or keep as a blog/content section
 */
"use client";

import { usePosts } from "@workspace/entities/posts";
import { Link } from "@/i18n/navigation";
import { FileText, ArrowRight, Calendar } from "lucide-react";

export default function PostsPage() {
  const { data, isLoading } = usePosts({ limit: 20 });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground animate-pulse">Loading...</div>
      </div>
    );
  }

  const posts = data?.data || [];

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 max-w-4xl">
        {/* Header */}
        <div className="mb-12">
          <h1 className="text-4xl font-bold text-foreground mb-3">Posts</h1>
          <p className="text-muted-foreground">
            Demo CRUD entity — replace with your own content
          </p>
        </div>

        {/* Posts list */}
        {posts.length === 0 ? (
          <div className="text-center py-24 text-muted-foreground">
            <FileText className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p>No posts yet.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => (
              <Link
                key={post.id}
                href={`/posts/${post.slug}`}
                className="block p-6 rounded-xl border border-border bg-card hover:border-primary/40 transition-colors group"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2">
                    <h2 className="text-xl font-semibold text-foreground group-hover:text-primary transition-colors">
                      {post.title}
                    </h2>
                    {post.excerpt && (
                      <p className="text-muted-foreground line-clamp-2">{post.excerpt}</p>
                    )}
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Calendar className="w-3.5 h-3.5" />
                      {new Date(post.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-primary shrink-0 mt-1 transition-colors" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
