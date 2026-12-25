import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');

function readJson(relPath: string) {
  return JSON.parse(readFileSync(resolve(ROOT, relPath), 'utf8')) as Record<string, unknown>;
}

function readText(relPath: string) {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

describe('Stage 1 — Monorepo & ESM discipline', () => {
  it('enforces "type": "module" across root and all workspace packages', () => {
    const manifests = [
      'package.json',
      'apps/web/package.json',
      'apps/api/package.json',
      'packages/shared/package.json',
    ];

    for (const rel of manifests) {
      expect(readJson(rel).type, `${rel} must set "type": "module"`).toBe('module');
    }
  });

  it('wires @krikbuzz/shared via TypeScript paths in both apps', () => {
    for (const rel of ['apps/web/tsconfig.json', 'apps/api/tsconfig.json']) {
      expect(readText(rel)).toMatch(
        /"@krikbuzz\/shared"\s*:\s*\[\s*"\.\.\/\.\.\/packages\/shared\/src\/index\.ts"\s*\]/,
      );
    }
  });

  it('keeps ESLint flat configs and no legacy .eslintrc.* files', () => {
    expect(existsSync(resolve(ROOT, 'apps/web/eslint.config.mjs'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'apps/api/eslint.config.mjs'))).toBe(true);
    expect(existsSync(resolve(ROOT, '.eslintrc'))).toBe(false);
    expect(existsSync(resolve(ROOT, '.eslintrc.json'))).toBe(false);
    expect(existsSync(resolve(ROOT, '.eslintrc.js'))).toBe(false);
  });

  it('maintains required specs baseline and Stage 1 docker-compose services', () => {
    const requiredDocs = [
      'specs/00-constitution.md',
      'specs/01-product/product-brief.md',
      'specs/01-product/requirements.md',
      'specs/01-product/user-flows.md',
      'specs/02-domain/cricket-domain.md',
      'specs/03-architecture/database-and-erd.md',
      'specs/03-architecture/api-contracts.md',
      'specs/03-architecture/realtime-contracts.md',
      'specs/03-architecture/auth-and-roles.md',
      'specs/03-architecture/simulation-lifecycle.md',
      'specs/03-architecture/ai-strategy.md',
      'specs/03-architecture/testing-and-deployment.md',
    ];

    for (const doc of requiredDocs) {
      expect(existsSync(resolve(ROOT, doc)), `Missing spec doc: ${doc}`).toBe(true);
    }

    const compose = readText('docker-compose.yml');
    expect(compose).toMatch(/postgres/i);
    expect(compose).toMatch(/valkey/i);
  });

  it('keeps .env gitignored and provides .env.example', () => {
    const gitignore = readText('.gitignore');
    expect(gitignore).toMatch(/^\.env\*?$/m);
    expect(gitignore).toMatch(/^!\.env\.example$/m);
    expect(existsSync(resolve(ROOT, '.env.example'))).toBe(true);
  });
});
