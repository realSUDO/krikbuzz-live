import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq, gt } from 'drizzle-orm';
import {
  normalizeAvatarCode,
  type AuthResponse,
  type AvatarRef,
  type PublicUser,
  type UserRole,
} from '@krikbuzz/shared';
import type { db as drizzleDb } from '../db/index.js';
import { accounts, sessions, users } from '../db/schema/index.js';
import type { BetterAuthInstance } from './index.js';

export class EmailConflictError extends Error {
  constructor(message = 'An account with this email already exists.') {
    super(message);
    this.name = 'EmailConflictError';
  }
}

export class InvalidCredentialsError extends Error {
  constructor(message = 'Invalid email or password.') {
    super(message);
    this.name = 'InvalidCredentialsError';
  }
}

export interface AuthService {
  signup(input: {
    email: string;
    password: string;
    name: string;
    image?: AvatarRef;
  }): Promise<AuthResponse>;
  login(input: { email: string; password: string }): Promise<AuthResponse>;
  validateBearerToken(token: string): Promise<PublicUser | null>;
  logout(token: string): Promise<void>;
  updateProfile?(
    userId: string,
    input: { name?: string; image?: AvatarRef },
  ): Promise<PublicUser | null>;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function toPublicUser(row: {
  id: string;
  name: string;
  email: string;
  role: string;
  image?: string | number | null;
}): PublicUser {
  const code = normalizeAvatarCode(row.image ?? null);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role === 'admin' ? 'admin' : 'fan',
    image: code ?? null,
  };
}

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === '23505';
}

type DbClient = NonNullable<typeof drizzleDb>;

/**
 * PostgreSQL-backed auth service sharing Better Auth's exact schema
 * (`users`, `sessions`, `accounts`), password crypto (`better-auth/crypto`),
 * and bearer-token session validation.
 */
export class BetterAuthService implements AuthService {
  constructor(
    private readonly db: DbClient,
    readonly auth: BetterAuthInstance,
  ) {}

  async signup(input: {
    email: string;
    password: string;
    name: string;
    image?: AvatarRef;
  }): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    const normalizedAvatar = normalizeAvatarCode(input.image ?? null) ?? null;

    const existing = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      throw new EmailConflictError();
    }

    const passwordHash = await hashPassword(input.password);
    const userId = `usr_${randomUUID()}`;
    const token = randomUUID() + randomUUID().replace(/-/g, '');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

    try {
      await this.db.transaction(async (tx) => {
        // Always force role='fan' on public signup; never trust client input.
        await tx.insert(users).values({
          id: userId,
          name,
          email,
          image: normalizedAvatar === null ? null : String(normalizedAvatar),
          emailVerified: false,
          role: 'fan',
          createdAt: now,
          updatedAt: now,
        });

        await tx.insert(accounts).values({
          id: `acc_${randomUUID()}`,
          accountId: userId,
          providerId: 'credential',
          userId,
          password: passwordHash,
          createdAt: now,
          updatedAt: now,
        });

        await tx.insert(sessions).values({
          id: `ses_${randomUUID()}`,
          userId,
          token,
          expiresAt,
          createdAt: now,
          updatedAt: now,
        });
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new EmailConflictError();
      }
      throw err;
    }

    return {
      token,
      user: { id: userId, name, email, role: 'fan', image: normalizedAvatar },
    };
  }

  async login(input: {
    email: string;
    password: string;
  }): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();

    const [userRow] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!userRow) {
      throw new InvalidCredentialsError();
    }

    const [accountRow] = await this.db
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userRow.id),
          eq(accounts.providerId, 'credential'),
        ),
      )
      .limit(1);

    if (!accountRow?.password) {
      throw new InvalidCredentialsError();
    }

    const valid = await verifyPassword({
      hash: accountRow.password,
      password: input.password,
    });

    if (!valid) {
      throw new InvalidCredentialsError();
    }

    const token = randomUUID() + randomUUID().replace(/-/g, '');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

    await this.db.insert(sessions).values({
      id: `ses_${randomUUID()}`,
      userId: userRow.id,
      token,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });

    return {
      token,
      user: toPublicUser(userRow),
    };
  }

  async validateBearerToken(token: string): Promise<PublicUser | null> {
    const trimmed = token.trim();
    if (!trimmed) return null;

    const now = new Date();
    const rows = await this.db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        image: users.image,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.token, trimmed), gt(sessions.expiresAt, now)))
      .limit(1);

    const row = rows[0];
    return row ? toPublicUser(row) : null;
  }

  async logout(token: string): Promise<void> {
    const trimmed = token.trim();
    if (!trimmed) return;
    await this.db.delete(sessions).where(eq(sessions.token, trimmed));
  }

  async updateProfile(
    userId: string,
    input: { name?: string; image?: AvatarRef },
  ): Promise<PublicUser | null> {
    const patch: {
      name?: string;
      image?: string | null;
      updatedAt: Date;
    } = {
      updatedAt: new Date(),
    };
    if (input.name !== undefined) {
      patch.name = input.name.trim();
    }
    if (input.image !== undefined) {
      const code = normalizeAvatarCode(input.image);
      patch.image = code === null || code === undefined ? null : String(code);
    }

    const [updated] = await this.db
      .update(users)
      .set(patch)
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        image: users.image,
      });

    return updated ? toPublicUser(updated) : null;
  }
}

export async function ensureSeededAdminUser(
  db: DbClient,
  email: string,
  password: string,
  name = 'Krikbuzz Admin',
): Promise<UserRole> {
  const normalized = email.trim().toLowerCase();
  const [existing] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);

  if (existing) {
    if (existing.role !== 'admin') {
      await db
        .update(users)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(eq(users.id, existing.id));
    }
    return 'admin';
  }

  const passwordHash = await hashPassword(password);
  const userId = `usr_admin_${randomUUID()}`;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      name,
      email: normalized,
      emailVerified: true,
      role: 'admin',
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(accounts).values({
      id: `acc_${randomUUID()}`,
      accountId: userId,
      providerId: 'credential',
      userId,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    });
  });

  return 'admin';
}
