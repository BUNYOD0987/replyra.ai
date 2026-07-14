import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../drizzle/schema";

const appName = `fullstack_mono`;

// Singleton instance holders
let poolInstance: Pool | null = null;
let dbInstance: NodePgDatabase<typeof schema> | null = null;

function getPool(): Pool {
  if (!poolInstance) {
    console.log(`[${appName}] Creating new database connection pool...`);
    poolInstance = new Pool({
      // Connection parameters
      host: process.env.POSTGRES_HOST,
      port: Number(process.env.POSTGRES_PORT),
      user: process.env.POSTGRES_USER,
      password: process.env.POSTGRES_PASSWORD,
      database: process.env.POSTGRES_DB,

      // Connection pool settings
      // Увеличен для поддержки 3 workers + primary process + replication
      // Рекомендация: 20-30 соединений на worker
      max: parseInt(process.env.DB_POOL_MAX || "25"),
      // Минимум активных соединений в пуле
      min: parseInt(process.env.DB_POOL_MIN || "5"),
      // Timeout для idle соединений (10 минут)
      idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT || "600000"),
      // Timeout для получения соединения из пула (30 секунд вместо 5)
      connectionTimeoutMillis: parseInt(process.env.DB_CONNECT_TIMEOUT || "30000"),
      // Максимальное время жизни соединения (1 час для ротации)
      maxLifetimeSeconds: parseInt(process.env.DB_MAX_LIFETIME || "3600"),

      // Query timeouts для предотвращения зависших запросов
      // Таймаут на выполнение SQL запроса (30 секунд)
      statement_timeout: parseInt(process.env.DB_STATEMENT_TIMEOUT || "30000"),
      // Таймаут для транзакций в idle состоянии (5 минут)
      idle_in_transaction_session_timeout: parseInt(process.env.DB_IDLE_IN_TRANSACTION_TIMEOUT || "300000"),
      // Client-side query timeout (60 секунд)
      query_timeout: parseInt(process.env.DB_QUERY_TIMEOUT || "60000"),
      // SSL configuration
      ssl: false,

      // Allow exit on idle
      allowExitOnIdle: false,
    });

    // Connection event handlers
    // poolInstance.on("connect", () => {
    //   console.log(`[${appName}] Database connection established. Pool stats: total=${poolInstance?.totalCount}, idle=${poolInstance?.idleCount}, waiting=${poolInstance?.waitingCount}`);
    // });

    // poolInstance.on("acquire", () => {
    //   console.log(`[${appName}] Connection acquired from pool. Pool stats: total=${poolInstance?.totalCount}, idle=${poolInstance?.idleCount}, waiting=${poolInstance?.waitingCount}`);
    // });

    // poolInstance.on("error", (err) => {
    //   console.error(`[${appName}] Unexpected database error:`, err);
    //   console.error(`[${appName}] Pool stats at error: total=${poolInstance?.totalCount}, idle=${poolInstance?.idleCount}, waiting=${poolInstance?.waitingCount}`);
    // });

    // poolInstance.on("remove", () => {
    //   console.log(`[${appName}] Database connection removed from pool. Pool stats: total=${poolInstance?.totalCount}, idle=${poolInstance?.idleCount}, waiting=${poolInstance?.waitingCount}`);
    // });
  } else {
    console.log(`[${appName}] Reusing existing database connection pool`);
  }

  return poolInstance;
}

// Function to get or create Drizzle database instance
export function getDb(): NodePgDatabase<typeof schema> {
  if (!dbInstance) {
    const pool = getPool();
    dbInstance = drizzle(pool, {
      schema: schema,
    });
    console.log(`[${appName}] Created new Drizzle database instance`);
  }
  return dbInstance;
}

// Export a lazy-evaluated database instance
export const drizzleDb = getDb();

export type DrizzleDB = ReturnType<typeof getDb>;

// Function to get pool statistics
export function getPoolStats() {
  if (!poolInstance) {
    return null;
  }
  return {
    totalCount: poolInstance.totalCount,
    idleCount: poolInstance.idleCount,
    waitingCount: poolInstance.waitingCount,
  };
}

// Graceful shutdown function
export async function closePool(): Promise<void> {
  if (poolInstance) {
    console.log(`[${appName}] Closing database connection pool...`);
    console.log(`[${appName}] Final pool stats: total=${poolInstance.totalCount}, idle=${poolInstance.idleCount}, waiting=${poolInstance.waitingCount}`);
    await poolInstance.end();
    poolInstance = null;
    dbInstance = null;
    console.log(`[${appName}] Database connection pool closed`);
  }
}
