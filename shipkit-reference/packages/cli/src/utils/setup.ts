import { execSync } from 'child_process';
import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import type { SetupData, DatabaseConfig, AdminUserData } from '../types.js';

type StatusCallback = (message: string) => void;

/**
 * Generate .env content for database configuration
 */
function generateEnvContent(dbConfig: DatabaseConfig): string {
  return `# Database Configuration
POSTGRES_HOST=${dbConfig.host}
POSTGRES_PORT=${dbConfig.port}
POSTGRES_USER=${dbConfig.user}
POSTGRES_PASSWORD=${dbConfig.password}
POSTGRES_DB=${dbConfig.database}

# Better Auth
BETTER_AUTH_SECRET=${generateSecret()}
BETTER_AUTH_URL=http://localhost:3001
`;
}

/**
 * Generate a random secret for Better Auth
 */
function generateSecret(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < 32; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/**
 * Create .env files in required directories
 */
async function createEnvFiles(dbConfig: DatabaseConfig, onStatus: StatusCallback): Promise<void> {
  const envContent = generateEnvContent(dbConfig);

  // Root directory (detect from cwd or use standard path)
  const rootDir = process.cwd().includes('packages/cli')
    ? join(process.cwd(), '..', '..')
    : process.cwd();

  const envPaths = [
    join(rootDir, 'apps', 'api', '.env'),
    join(rootDir, 'packages', 'db', '.env'),
    join(rootDir, 'packages', 'auth', '.env'),
  ];

  for (const envPath of envPaths) {
    const dir = dirname(envPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(envPath, envContent, 'utf-8');
  }

  onStatus(`Created .env files in apps/api, packages/db, packages/auth`);
}

/**
 * Run database push using drizzle-kit
 */
async function runDatabasePush(onStatus: StatusCallback): Promise<void> {
  const rootDir = process.cwd().includes('packages/cli')
    ? join(process.cwd(), '..', '..')
    : process.cwd();

  const dbDir = join(rootDir, 'packages', 'db');

  try {
    execSync('bunx drizzle-kit push', {
      cwd: dbDir,
      stdio: 'pipe',
      encoding: 'utf-8',
    });

    onStatus('Database schema pushed successfully');
  } catch (error) {
    throw new Error(`Failed to push database schema: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Create admin user using Better Auth API with proper password hashing
 */
async function createAdminUser(
  adminData: AdminUserData,
  dbConfig: DatabaseConfig,
  onStatus: StatusCallback
): Promise<void> {
  // Set environment variables for database connection
  process.env.POSTGRES_HOST = dbConfig.host;
  process.env.POSTGRES_PORT = dbConfig.port;
  process.env.POSTGRES_USER = dbConfig.user;
  process.env.POSTGRES_PASSWORD = dbConfig.password;
  process.env.POSTGRES_DB = dbConfig.database;

  // Dynamic import to use fresh env vars
  const { getDb, closePool, eq } = await import('@workspace/db');
  const { auth, user } = await import('@workspace/auth');

  try {
    // Step 1: Create user via Better Auth API (handles proper scrypt password hashing)
    const result = await auth.api.signUpEmail({
      body: {
        email: adminData.email,
        password: adminData.password,
        name: adminData.name,
      },
    });

    if (!result || !result.user) {
      throw new Error('Failed to create user via Better Auth API');
    }

    onStatus(`User created: ${adminData.email}`);

    // Step 2: Update user role to admin
    const db = getDb();
    await db.update(user)
      .set({
        role: 'admin',
        emailVerified: true
      })
      .where(eq(user.id, result.user.id));

    onStatus('Admin role assigned');

  } catch (error: any) {
    // Handle Better Auth specific errors
    if (error?.message?.includes('already exists') || error?.status === 422) {
      throw new Error(`User with email ${adminData.email} already exists`);
    }
    throw error;
  } finally {
    // Close database connection
    await closePool();
  }
}

/**
 * Main setup function
 * Creates .env files, runs migrations, and creates admin user
 */
export async function runSetup(setupData: SetupData, onStatus: StatusCallback): Promise<void> {
  try {
    // Step 1: Create .env files
    await createEnvFiles(setupData.db, onStatus);

    // Step 2: Run database push
    await runDatabasePush(onStatus);

    // Step 3: Create admin user
    await createAdminUser(setupData.admin, setupData.db, onStatus);

  } catch (error) {
    throw error;
  }
}
