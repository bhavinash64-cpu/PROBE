import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema.js';

export * from './schema.js';

export function getDb(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to connect to Neon PostgreSQL.');
  }
  const sql = neon(databaseUrl);
  return drizzle(sql, { schema });
}

export type ProbeDb = ReturnType<typeof getDb>;
