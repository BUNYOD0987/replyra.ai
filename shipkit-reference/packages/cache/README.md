# @workspace/cache

Redis-based caching package for the monorepo.

## Installation

This package is part of the monorepo and is automatically available to all workspace packages.

```bash
bun add @workspace/cache
```

## Configuration

Set the following environment variables:

```bash
# Required
REDIS_HOST=localhost
REDIS_PORT=6379

# Optional
REDIS_PASSWORD=your_password
REDIS_DB=0
REDIS_TLS=false

# Connection settings
REDIS_MAX_RETRIES=3
REDIS_CONNECT_TIMEOUT=10000
REDIS_KEEPALIVE=30000
```

## Usage

### Basic Usage

```typescript
import { cache } from "@workspace/cache";

// Set a value (default TTL: 1 hour)
await cache.set("user:123", { name: "John", email: "john@example.com" });

// Set with custom TTL (in seconds)
await cache.set("session:abc", { userId: 123 }, 600); // 10 minutes

// Get a value
const user = await cache.get("user:123");

// Delete a value
await cache.del("user:123");

// Check if key exists
const exists = await cache.has("user:123");
```

### Get or Set Pattern

```typescript
// Get from cache or fetch and cache the result
const user = await cache.getOrSet(
  `user:${userId}`,
  async () => {
    // This function only runs if cache miss
    return await db.users.findById(userId);
  },
  3600 // TTL in seconds
);
```

### Custom Cache Instance

```typescript
import { createCache } from "@workspace/cache";

// Create a cache instance with custom options
const userCache = createCache({
  prefix: "users",
  ttl: 7200, // 2 hours default TTL
});

await userCache.set("123", { name: "John" });
const user = await userCache.get("123");
```

### Working with Sets

```typescript
// Add to set
await cache.sadd("online-users", "user1", "user2");

// Get all members
const users = await cache.smembers("online-users");

// Check membership
const isOnline = await cache.sismember("online-users", "user1");

// Remove from set
await cache.srem("online-users", "user1");
```

### Working with Lists

```typescript
// Push to list (right)
await cache.rpush("notifications", "notification1", "notification2");

// Push to list (left)
await cache.lpush("notifications", "urgent-notification");

// Get range
const notifications = await cache.lrange("notifications", 0, 10);
```

### Working with Hashes

```typescript
// Set hash field
await cache.hset("user:123:profile", "name", "John");

// Get hash field
const name = await cache.hget("user:123:profile", "name");

// Get all hash fields
const profile = await cache.hgetall("user:123:profile");

// Delete hash field
await cache.hdel("user:123:profile", "name");
```

### Batch Operations

```typescript
// Set multiple values
await cache.mset({
  "user:1": { name: "John" },
  "user:2": { name: "Jane" },
}, 3600);

// Get multiple values
const users = await cache.mget(["user:1", "user:2"]);
```

### Pattern Matching

```typescript
// Get all keys matching pattern
const userKeys = await cache.keys("user:*");

// Delete all keys matching pattern
await cache.delPattern("session:*");

// Clear all cache
await cache.clear();
```

### Counters

```typescript
// Increment
await cache.incr("page-views"); // +1
await cache.incr("page-views", 5); // +5

// Decrement
await cache.decr("available-slots"); // -1
await cache.decr("available-slots", 3); // -3
```

### Direct Redis Access

```typescript
import { redis, getRedis } from "@workspace/cache";

// Use singleton instance
await redis.ping();

// Or get instance
const client = getRedis();
await client.set("key", "value");
```

### Graceful Shutdown

```typescript
import { closeRedis } from "@workspace/cache";

// In your shutdown handler
process.on("SIGTERM", async () => {
  await closeRedis();
  process.exit(0);
});
```

## API Reference

### CacheService Methods

- `set<T>(key, value, ttl?)` - Set a value
- `get<T>(key)` - Get a value
- `del(key)` - Delete one or more keys
- `has(key)` - Check if key exists
- `ttl(key)` - Get remaining TTL
- `expire(key, seconds)` - Set expiration
- `incr(key, amount?)` - Increment counter
- `decr(key, amount?)` - Decrement counter
- `keys(pattern?)` - Get matching keys
- `delPattern(pattern)` - Delete matching keys
- `clear()` - Clear all cache
- `getOrSet<T>(key, fetcher, ttl?)` - Get or set pattern
- `mset(entries, ttl?)` - Set multiple values
- `mget<T>(keys)` - Get multiple values
- `sadd(key, ...members)` - Add to set
- `smembers(key)` - Get set members
- `srem(key, ...members)` - Remove from set
- `sismember(key, member)` - Check set membership
- `rpush(key, ...values)` - Push to list (right)
- `lpush(key, ...values)` - Push to list (left)
- `lrange(key, start?, stop?)` - Get list range
- `hset(key, field, value)` - Set hash field
- `hget<T>(key, field)` - Get hash field
- `hgetall<T>(key)` - Get all hash fields
- `hdel(key, ...fields)` - Delete hash fields

## License

MIT
