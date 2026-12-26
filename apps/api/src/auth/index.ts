import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer } from 'better-auth/plugins';
import type { db as drizzleDb } from '../db/index.js';
import { parseAllowedOrigins } from '../http/cors.js';
import {
  accounts,
  sessions,
  users,
  verifications,
} from '../db/schema/index.js';

type DbClient = NonNullable<typeof drizzleDb>;

export function createBetterAuthInstance(db: DbClient) {
  const secret =
    process.env.BETTER_AUTH_SECRET ||
    'dev-only-insecure-better-auth-secret-change-in-env-32b';

  if (!process.env.BETTER_AUTH_SECRET && process.env.NODE_ENV === 'production') {
    throw new Error('BETTER_AUTH_SECRET must be set in production.');
  }

  const baseURL =
    process.env.BETTER_AUTH_URL ??
    process.env.APP_URL ??
    `http://localhost:${process.env.PORT ?? 3001}`;

  const trustedOrigins = [
    ...new Set([
      baseURL.replace(/\/+$/, ''),
      ...parseAllowedOrigins(process.env.APP_URL),
      ...parseAllowedOrigins(process.env.BETTER_AUTH_TRUSTED_ORIGINS),
      ...parseAllowedOrigins(process.env.CORS_ORIGIN).filter((o) => o !== '*'),
    ]),
  ];

  return betterAuth({
    secret,
    baseURL,
    trustedOrigins,
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
      autoSignIn: true,
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: false,
          defaultValue: 'fan',
          input: false,
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24,
    },
    plugins: [bearer()],
  });
}

export type BetterAuthInstance = ReturnType<typeof createBetterAuthInstance>;
