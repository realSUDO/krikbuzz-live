import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');

describe('Stage 2 — Broadcast Meets Editorial visual system', () => {
  const css = readFileSync(resolve(ROOT, 'apps/web/app/globals.css'), 'utf8');
  const layout = readFileSync(resolve(ROOT, 'apps/web/app/layout.tsx'), 'utf8');

  it('defines all semantic CSS variables for surfaces, type, lime, wicket, and connection states', () => {
    const requiredTokens = [
      '--background: #070d0a',
      '--surface: #0d1612',
      '--surface-elevated: #13201a',
      '--surface-sunken: #09110d',
      '--foreground: #f2efe7',
      '--accent-lime: #b7f34d',
      '--wicket: #ef4444',
      '--boundary:',
      '--six:',
      '--status-reconnecting:',
      '--status-offline:',
      '--status-stale:',
    ];

    for (const token of requiredTokens) {
      expect(css, `Missing semantic CSS token: ${token}`).toContain(token);
    }
  });

  it('maps tokens into Tailwind v4 @theme inline, enforces tabular numerals and reduced motion', () => {
    expect(css).toMatch(/@theme inline\s*\{/);
    expect(css).toMatch(/font-variant-numeric:\s*tabular-nums/);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(css).toMatch(/:focus-visible/);
    expect(css).toMatch(/overflow-x:\s*clip/);
  });

  it('configures dark editorial metadata, viewport themeColor, and skip link in layout.tsx', () => {
    expect(layout).toMatch(/Krikbuzz Live/);
    expect(layout).toMatch(/themeColor:\s*"#070d0a"/);
    expect(layout).toMatch(/href="#main-content"/);
    expect(layout).toMatch(/Skip to match centre/);
  });
});
