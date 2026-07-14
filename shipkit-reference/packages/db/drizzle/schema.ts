import { pgTable, uuid, bigint, varchar, uniqueIndex, text, jsonb, timestamp, foreignKey, boolean, numeric, integer, time, primaryKey, index, pgEnum, check } from "drizzle-orm/pg-core"
import { relations, sql } from "drizzle-orm"
export * from "../../auth/src/auth-schema"

// Posts table - demo entity for CRUD operations
export const posts = pgTable("posts", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  content: text("content").notNull(),
  excerpt: text("excerpt"),
  published: boolean("published").default(false).notNull(),
  authorId: text("author_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
})

// Relations for posts
export const postsRelations = relations(posts, ({ one }) => ({
  // Note: author relation would reference auth user table
  // but we keep it simple for now without explicit FK
}))

// Subscriptions table — Polar.sh payment integration
// Tracks user subscription status from Polar webhooks
export const subscriptions = pgTable("subscriptions", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull(),
  polarSubscriptionId: text("polar_subscription_id").notNull().unique(),
  polarCustomerId: text("polar_customer_id"),
  // "monthly" or "annual"
  plan: text("plan").notNull().default("monthly"),
  // "active", "canceled", "past_due", "unpaid"
  status: text("status").notNull().default("active"),
  currentPeriodEnd: timestamp("current_period_end"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
})
