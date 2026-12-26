import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');
const WEB_DIR = resolve(ROOT, 'apps/web');

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe('Stage 2 — Components, states, offline isolation & accessibility', () => {
  it('provides spec, plan, all UI primitives, and all 10 domain components', () => {
    const requiredFiles = [
      'specs/04-stage-2-visual-foundation/spec.md',
      'specs/04-stage-2-visual-foundation/plan.md',
      'apps/web/components/ui/button.tsx',
      'apps/web/components/ui/badge.tsx',
      'apps/web/components/ui/card.tsx',
      'apps/web/components/ui/input.tsx',
      'apps/web/components/ui/tabs.tsx',
      'apps/web/components/ui/skeleton.tsx',
      'apps/web/components/ui/separator.tsx',
      'apps/web/components/ui/avatar.tsx',
      'apps/web/components/match-centre/app-shell.tsx',
      'apps/web/components/match-centre/connection-status.tsx',
      'apps/web/components/match-centre/state-views.tsx',
      'apps/web/components/match-centre/match-feed.tsx',
      'apps/web/components/match-centre/match-header.tsx',
      'apps/web/components/match-centre/scoreboard.tsx',
      'apps/web/components/match-centre/player-stats.tsx',
      'apps/web/components/match-centre/recent-overs.tsx',
      'apps/web/components/match-centre/ball-timeline.tsx',
      'apps/web/components/match-centre/commentary-feed.tsx',
      'apps/web/components/match-centre/prediction-panel.tsx',
      'apps/web/components/match-centre/leaderboard-table.tsx',
      'apps/web/components/match-centre/fan-chat.tsx',
      'apps/web/components/match-centre/ask-match-panel.tsx',
      'apps/web/components/match-centre/match-centre.tsx',
    ];

    for (const rel of requiredFiles) {
      expect(existsSync(resolve(ROOT, rel)), `Missing Stage 2 artifact: ${rel}`).toBe(true);
    }
  });

  it('isolates live API/WebSocket calls to lib/ and prevents unsafe HTML injection', () => {
    const allowedNetworkFiles = new Set([
      join(WEB_DIR, 'lib/live-match-client.ts'),
      join(WEB_DIR, 'lib/use-live-match.ts'),
    ]);
    const files = [
      ...collectSourceFiles(join(WEB_DIR, 'app')),
      ...collectSourceFiles(join(WEB_DIR, 'components')),
      ...collectSourceFiles(join(WEB_DIR, 'lib')),
    ];

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      if (!allowedNetworkFiles.has(file)) {
        expect(content, `Unexpected fetch() outside lib client in ${file}`).not.toMatch(/\bfetch\s*\(/);
        expect(content, `Unexpected WebSocket outside live hook in ${file}`).not.toMatch(/new\s+WebSocket\s*\(/);
      }
      expect(content, `Unexpected EventSource in ${file}`).not.toMatch(/\bEventSource\b/);
      expect(content, `Unsafe dangerouslySetInnerHTML in ${file}`).not.toMatch(
        /dangerouslySetInnerHTML/,
      );
    }
  });

  it('supports all connection states, view states, mobile tabs, and prediction buckets', () => {
    const conn = readFileSync(
      resolve(WEB_DIR, 'components/match-centre/connection-status.tsx'),
      'utf8',
    );
    for (const state of ['Live', 'Reconnecting', 'Offline', 'Stale']) {
      expect(conn, `Missing connection state: ${state}`).toContain(`label: "${state}"`);
    }

    const shell = readFileSync(
      resolve(WEB_DIR, 'components/match-centre/app-shell.tsx'),
      'utf8',
    );
    for (const label of ['Feed', 'Live Match', 'Leaderboard', 'Fans', 'Ask AI']) {
      expect(shell, `Missing nav label: ${label}`).toContain(`"${label}"`);
    }

    const feed = readFileSync(
      resolve(WEB_DIR, 'components/match-centre/match-feed.tsx'),
      'utf8',
    );
    expect(feed).toContain('Live Now');
    expect(feed).toContain('Quick Check');
    expect(feed).toContain('Upcoming & Recent');

    const prediction = readFileSync(
      resolve(WEB_DIR, 'components/match-centre/prediction-panel.tsx'),
      'utf8',
    );
    for (const bucket of ['0-5', '6-10', '11+']) {
      expect(prediction, `Missing prediction bucket: ${bucket}`).toContain(`"${bucket}"`);
    }
    expect(prediction, 'Mobile bucket buttons must have >=44px touch target').toMatch(
      /min-h-\[(4[4-9]|[5-9]\d)px\]/,
    );
  });

  it('prevents raw JSX comment text and hardcoded stale amber/peach hex drift', () => {
    const matchCentreFiles = collectSourceFiles(join(WEB_DIR, 'components/match-centre'));
    for (const file of matchCentreFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content, `Hardcoded amber/peach hex in ${file}`).not.toMatch(
        /#(FEF3C7|FCD34D|FDEFD8|F5C98A)/i,
      );
      expect(content, `Raw unbraced JSX comment in ${file}`).not.toMatch(
        /^\s{10,}\/\*.*\*\/\s*$/m,
      );
    }
  });

  it('preserves keyboard, ARIA live region, and modal accessibility primitives', () => {
    const tabs = readFileSync(resolve(WEB_DIR, 'components/ui/tabs.tsx'), 'utf8');
    expect(tabs).toMatch(/role="tablist"/);
    expect(tabs).toMatch(/role="tab"/);
    expect(tabs).toMatch(/ArrowRight/);
    expect(tabs).toMatch(/ArrowLeft/);

    const header = readFileSync(
      resolve(WEB_DIR, 'components/match-centre/match-header.tsx'),
      'utf8',
    );
    expect(header).toMatch(/ArrowRight/);
    expect(header).toMatch(/ArrowLeft/);

    const modal = readFileSync(
      resolve(WEB_DIR, 'components/match-centre/auth-modal.tsx'),
      'utf8',
    );
    expect(modal).toMatch(/role="dialog"/);
    expect(modal).toMatch(/aria-modal="true"/);
    expect(modal).toMatch(/Escape/);

    const matchCentre = readFileSync(
      resolve(WEB_DIR, 'components/match-centre/match-centre.tsx'),
      'utf8',
    );
    expect(matchCentre).toMatch(/aria-live="polite"/);
    expect(matchCentre).toMatch(/id="main-content"/);

    // Verify every major panel uses its whisper-soft pastel rainbow tone without nested box soup
    for (const [rel, tone] of [
      ['components/match-centre/player-stats.tsx', 'tone="periwinkle"'],
      ['components/match-centre/leaderboard-table.tsx', 'tone="butter"'],
      ['components/match-centre/fan-chat.tsx', 'tone="mint"'],
      ['components/match-centre/ask-match-panel.tsx', 'tone="periwinkle"'],
      ['components/match-centre/recent-overs.tsx', 'tone="sky"'],
      ['components/match-centre/ball-timeline.tsx', 'tone="sky"'],
      ['components/match-centre/commentary-feed.tsx', 'tone="periwinkle"'],
      ['components/match-centre/prediction-panel.tsx', 'tone="peach"'],
    ] as const) {
      const src = readFileSync(resolve(WEB_DIR, rel), 'utf8');
      expect(src, `${rel} should use soft pastel Card ${tone}`).toContain(tone);
    }
    const leaderboard = readFileSync(
      resolve(WEB_DIR, 'components/match-centre/leaderboard-table.tsx'),
      'utf8',
    );
    expect(leaderboard, 'Leaderboard must never render user emails').not.toMatch(/\.email/);
  });
});
