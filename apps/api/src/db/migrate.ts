import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { closeDatabasePool, db } from './index.js';

function resolveMigrationsFolder(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    // When running from TS source: apps/api/src/db -> apps/api/drizzle
    path.resolve(currentDir, '../../drizzle'),
    // When running from compiled JS: apps/api/dist/apps/api/src/db -> apps/api/drizzle
    path.resolve(currentDir, '../../../../../drizzle'),
    // Fallback relative to working directory
    path.resolve(process.cwd(), 'apps/api/drizzle'),
    path.resolve(process.cwd(), 'drizzle'),
  ];

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'meta/_journal.json'))) {
      return dir;
    }
  }

  throw new Error(
    `Could not locate Drizzle migrations folder. Checked: ${candidates.join(', ')}`,
  );
}

async function runMigrations(): Promise<void> {
  if (!db) {
    throw new Error('DATABASE_URL must be configured to run migrations.');
  }

  const migrationsFolder = resolveMigrationsFolder();
  console.log(`Applying Drizzle migrations from ${migrationsFolder}...`);
  await migrate(db, { migrationsFolder });
  console.log('Database migrations applied successfully.');
}

runMigrations()
  .then(async () => {
    await closeDatabasePool();
  })
  .catch(async (err) => {
    console.error('Migration failed:', err);
    await closeDatabasePool();
    process.exit(1);
  });
