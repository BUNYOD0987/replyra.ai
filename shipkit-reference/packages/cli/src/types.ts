export type Mode = 'setup' | 'exit';

export interface ModeOption {
  label: string;
  value: Mode;
  description: string;
}

export interface DatabaseConfig {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
}

export interface AdminUserData {
  name: string;
  email: string;
  password: string;
}

export interface SetupData {
  db: DatabaseConfig;
  admin: AdminUserData;
}

export interface SetupResult {
  success: boolean;
  message: string;
  error?: Error;
}
