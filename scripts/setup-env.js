#!/usr/bin/env node
/**
 * seeds .env.local files in each app if they don't already exist.
 * Run via: pnpm setup:env
 *
 * Add app-specific variables to the template strings below.
 * Never commit real secrets — this file only holds placeholder keys.
 */

const fs = require('fs');
const path = require('path');

const envTemplates = {
  'apps/web': [
    '# Next.js public environment variables (prefix NEXT_PUBLIC_ to expose to the browser)',
    'NEXT_PUBLIC_API_URL=http://localhost:3001',
    '',
    '# Server-only variables',
    '# DATABASE_URL=',
  ].join('\n'),

  'apps/api': [
    '# Express API',
    'PORT=3001',
    'NODE_ENV=development',
    '',
    '# Database',
    '# DATABASE_URL=',
    '',
    '# Auth',
    '# JWT_SECRET=',
  ].join('\n'),
};

const root = path.resolve(__dirname, '..');

for (const [relDir, contents] of Object.entries(envTemplates)) {
  const dir = path.join(root, relDir);
  const envFile = path.join(dir, '.env.local');

  if (!fs.existsSync(dir)) {
    console.warn(`⚠  skipping ${relDir} — directory does not exist`);
    continue;
  }

  if (fs.existsSync(envFile)) {
    console.log(`✓  ${relDir}/.env.local already exists, skipping`);
  } else {
    fs.writeFileSync(envFile, contents + '\n');
    console.log(`✔  created ${relDir}/.env.local`);
  }
}
