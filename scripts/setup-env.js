#!/usr/bin/env node
/**
 * Seeds the shared root `.env` from `.env.example` (if missing) and ensures
 * each app links its `.env` to the shared root `.env` for both local and prod.
 * Run via: pnpm setup:env
 *
 * Add new variables to `.env.example` (never commit real secrets).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const exampleFile = path.join(root, '.env.example');
const rootEnvFile = path.join(root, '.env');

const appEnvLinks = [
  'apps/web/.env',
  'apps/api/.env',
];

function ensureSymlink(linkPath, targetFile) {
  const relTarget = path.relative(path.dirname(linkPath), targetFile);
  const label = path.relative(root, linkPath);

  let stat = null;
  try {
    stat = fs.lstatSync(linkPath);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  if (stat) {
    if (stat.isSymbolicLink()) {
      const currentTarget = fs.readlinkSync(linkPath);
      if (currentTarget === relTarget) {
        console.log(`✓  ${label} -> ${relTarget} already linked`);
        return;
      }
      fs.unlinkSync(linkPath);
    } else {
      console.warn(`⚠  ${label} already exists as a regular file, skipping (remove it to symlink)`);
      return;
    }
  }

  const symlinkType = process.platform === 'win32' ? 'file' : undefined;
  fs.symlinkSync(relTarget, linkPath, symlinkType);
  console.log(`✔  linked ${label} -> ${relTarget}`);
}

if (!fs.existsSync(exampleFile)) {
  console.error('✖  .env.example not found in project root');
  process.exit(1);
}

if (fs.existsSync(rootEnvFile)) {
  console.log('✓  .env already exists in project root, skipping');
} else {
  fs.copyFileSync(exampleFile, rootEnvFile);
  console.log('✔  created .env in project root from .env.example');
}

for (const relLink of appEnvLinks) {
  const linkPath = path.join(root, relLink);
  const appDir = path.dirname(linkPath);
  if (!fs.existsSync(appDir)) {
    console.warn(`⚠  skipping ${relLink} — directory does not exist`);
    continue;
  }
  ensureSymlink(linkPath, rootEnvFile);

  const legacyLocal = path.join(appDir, '.env.local');
  if (fs.existsSync(legacyLocal) && !fs.lstatSync(legacyLocal).isSymbolicLink()) {
    console.warn(
      `⚠  ${path.relative(root, legacyLocal)} exists and may shadow .env — remove it once migrated to root .env`,
    );
  }
}
