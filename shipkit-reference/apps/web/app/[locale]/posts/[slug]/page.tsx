"use client";

import { usePosts } from "@workspace/entities/posts";
import { useParams } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { ArrowLeft, Calendar, User } from "lucide-react";

export default function PostDetailPage() {
  const params = useParams();
  const slug = params.slug as string;

  const { data, isLoading } = usePosts();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground animate-pulse">Loading...</div>
      </div>
    );
  }

  const posts = data?.data || [];
  const post = posts.find((p: any) => p.slug === slug);

  if (!post) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background">
        <h1 className="text-2xl font-bold text-foreground">Post not found</h1>
        <Link href="/posts" className="text-primary hover:text-primary/80">
          ← Back to posts
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 max-w-3xl">
        {/* Back link */}
        <Link
          href="/posts"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-8 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to posts
        </Link>

        {/* Article */}
        <article className="space-y-6">
          <h1 className="text-4xl font-bold text-foreground">{post.title}</h1>

          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4" />
              {new Date(post.createdAt).toLocaleDateString()}
            </span>
          </div>

          {post.excerpt && (
            <p className="text-xl text-muted-foreground border-l-4 border-primary pl-4">
              {post.excerpt}
            </p>
          )}

          <div className="prose prose-neutral dark:prose-invert max-w-none">
            {post.content.split('\n').map((para: string, i: number) => (
              para.trim() ? <p key={i}>{para}</p> : null
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
