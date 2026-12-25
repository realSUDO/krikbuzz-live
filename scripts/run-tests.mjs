import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const TESTS_DIR = join(ROOT, 'tests');
const PHASE_ARG = process.argv[2]?.trim() ?? '';

function listTestFiles(dir) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listTestFiles(full));
    } else if (/\.test\.(mjs|js|ts|mts)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results.sort();
}

function getPhaseDirs() {
  if (!existsSync(TESTS_DIR)) return [];
  return readdirSync(TESTS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => !PHASE_ARG || name === PHASE_ARG || name.startsWith(PHASE_ARG))
    .sort();
}

const phaseDirs = getPhaseDirs();
if (phaseDirs.length === 0) {
  console.error(
    PHASE_ARG
      ? `No test directory matched "${PHASE_ARG}" under tests/.`
      : 'No test directories found under tests/.',
  );
  process.exit(1);
}

const tsxBin = join(ROOT, 'apps/api/node_modules/.bin/tsx');
const hasTsx = existsSync(tsxBin);

let failed = false;

for (const phase of phaseDirs) {
  const files = listTestFiles(join(TESTS_DIR, phase));
  if (files.length === 0) {
    console.log(`\n[SKIP] ${phase} — no test files yet`);
    continue;
  }

  console.log(`\n=== Running ${phase} (${files.length} file${files.length === 1 ? '' : 's'}) ===`);

  const mjsFiles = files.filter((file) => /\.(mjs|js)$/.test(file));
  const tsFiles = files.filter((file) => /\.(ts|mts)$/.test(file));

  if (mjsFiles.length > 0) {
    const res = spawnSync(
      process.execPath,
      ['--test', ...mjsFiles.map((file) => relative(ROOT, file))],
      { cwd: ROOT, stdio: 'inherit' },
    );
    if (res.status !== 0) failed = true;
  }

  if (tsFiles.length > 0) {
    if (!hasTsx) {
      console.error(`Missing tsx binary at ${tsxBin}. Run pnpm install first.`);
      failed = true;
      continue;
    }

    const tsconfigPath =
      phase.startsWith('stage-2') || phase.startsWith('stage-6')
        ? 'apps/web/tsconfig.json'
        : 'apps/api/tsconfig.json';

    const res = spawnSync(
      tsxBin,
      ['--tsconfig', tsconfigPath, '--test', ...tsFiles.map((file) => relative(ROOT, file))],
      { cwd: ROOT, stdio: 'inherit' },
    );
    if (res.status !== 0) failed = true;
  }
}

process.exit(failed ? 1 : 0);
