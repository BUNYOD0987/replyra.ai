/**
 * Example usage of the cache package
 * This file demonstrates various cache operations
 */

import { cache, createCache } from "./cache";
import { getRedis, closeRedis } from "./redis";

// Example 1: Basic cache operations
export async function basicCacheExample() {
  console.log("\n=== Basic Cache Example ===");

  // Set a value
  await cache.set("user:123", { id: 123, name: "John Doe", email: "john@example.com" });
  console.log("✓ Cached user data");

  // Get a value
  const user = await cache.get("user:123");
  console.log("✓ Retrieved user:", user);

  // Check if exists
  const exists = await cache.has("user:123");
  console.log("✓ User exists:", exists);

  // Delete a value
  await cache.del("user:123");
  console.log("✓ Deleted user from cache");
}

// Example 2: Get or Set pattern
export async function getOrSetExample() {
  console.log("\n=== Get or Set Pattern ===");

  const userId = 456;

  const userData = await cache.getOrSet(
    `user:${userId}`,
    async () => {
      console.log("  Cache miss - fetching from database...");
      // Simulate database fetch
      return {
        id: userId,
        name: "Jane Smith",
        email: "jane@example.com",
      };
    },
    3600 // Cache for 1 hour
  );

  console.log("✓ Got user data:", userData);

  // Second call will use cache
  const cachedData = await cache.getOrSet(
    `user:${userId}`,
    async () => {
      console.log("  This won't be called - using cache");
      return null;
    },
    3600
  );

  console.log("✓ Got cached data:", cachedData);
}

// Example 3: Custom cache instance
export async function customCacheExample() {
  console.log("\n=== Custom Cache Instance ===");

  // Create a cache instance for sessions with custom prefix
  const sessionCache = createCache({
    prefix: "sessions",
    ttl: 600, // 10 minutes default TTL
  });

  await sessionCache.set("abc123", {
    userId: 789,
    createdAt: new Date(),
    ip: "192.168.1.1",
  });

  const session = await sessionCache.get("abc123");
  console.log("✓ Session data:", session);

  const ttl = await sessionCache.ttl("abc123");
  console.log("✓ Session TTL:", ttl, "seconds");
}

// Example 4: Working with sets
export async function setsExample() {
  console.log("\n=== Sets Example ===");

  // Track online users
  await cache.sadd("online-users", "user1", "user2", "user3");
  console.log("✓ Added users to online set");

  const onlineUsers = await cache.smembers("online-users");
  console.log("✓ Online users:", onlineUsers);

  const isOnline = await cache.sismember("online-users", "user1");
  console.log("✓ User1 is online:", isOnline);

  await cache.srem("online-users", "user1");
  console.log("✓ Removed user1 from online set");
}

// Example 5: Working with hashes
export async function hashesExample() {
  console.log("\n=== Hashes Example ===");

  const userId = 999;

  // Store user profile fields
  await cache.hset(`user:${userId}:profile`, "name", "Bob Johnson");
  await cache.hset(`user:${userId}:profile`, "email", "bob@example.com");
  await cache.hset(`user:${userId}:profile`, "age", 30);

  const name = await cache.hget(`user:${userId}:profile`, "name");
  console.log("✓ User name:", name);

  const profile = await cache.hgetall(`user:${userId}:profile`);
  console.log("✓ Full profile:", profile);

  await cache.hdel(`user:${userId}:profile`, "age");
  console.log("✓ Deleted age field");
}

// Example 6: Counters
export async function countersExample() {
  console.log("\n=== Counters Example ===");

  // Page view counter
  await cache.set("page-views", 0);

  await cache.incr("page-views");
  await cache.incr("page-views", 5);

  const views = await cache.get("page-views");
  console.log("✓ Page views:", views);

  await cache.decr("page-views", 2);
  const updatedViews = await cache.get("page-views");
  console.log("✓ Updated page views:", updatedViews);
}

// Example 7: Batch operations
export async function batchExample() {
  console.log("\n=== Batch Operations ===");

  // Set multiple values at once
  await cache.mset(
    {
      "product:1": { name: "Laptop", price: 999 },
      "product:2": { name: "Mouse", price: 29 },
      "product:3": { name: "Keyboard", price: 79 },
    },
    7200
  );
  console.log("✓ Set multiple products");

  // Get multiple values
  const products = await cache.mget(["product:1", "product:2", "product:3"]);
  console.log("✓ Retrieved products:", products);
}

// Example 8: Pattern matching
export async function patternExample() {
  console.log("\n=== Pattern Matching ===");

  // Set some test data
  await cache.set("test:key1", "value1");
  await cache.set("test:key2", "value2");
  await cache.set("test:key3", "value3");

  // Get all keys matching pattern
  const keys = await cache.keys("test:*");
  console.log("✓ Matching keys:", keys);

  // Delete all matching keys
  const deleted = await cache.delPattern("test:*");
  console.log("✓ Deleted", deleted, "keys");
}

// Example 9: Direct Redis access
export async function directRedisExample() {
  console.log("\n=== Direct Redis Access ===");

  const redis = getRedis();

  // Use any ioredis command
  await redis.set("direct:key", "direct value");
  const value = await redis.get("direct:key");
  console.log("✓ Direct Redis value:", value);

  // Ping Redis
  const pong = await redis.ping();
  console.log("✓ Redis ping:", pong);
}

// Run all examples
export async function runAllExamples() {
  try {
    await basicCacheExample();
    await getOrSetExample();
    await customCacheExample();
    await setsExample();
    await hashesExample();
    await countersExample();
    await batchExample();
    await patternExample();
    await directRedisExample();

    console.log("\n✓ All examples completed successfully!");
  } catch (error) {
    console.error("\n✗ Error running examples:", error);
  } finally {
    // Clean up
    await closeRedis();
  }
}

// Uncomment to run examples
// runAllExamples();
