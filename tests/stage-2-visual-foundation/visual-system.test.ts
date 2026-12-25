import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');

describe('Stage 2 — Cricbuzz Pastel visual system', () => {
  const css = readFileSync(resolve(ROOT, 'apps/web/app/globals.css'), 'utf8');
  const layout = readFileSync(resolve(ROOT, 'apps/web/app/layout.tsx'), 'utf8');

  it('defines light daylight surfaces, cerulean navy accent, pastel spectrum, and status tokens', () => {
    const requiredTokens = [
      'color-scheme: light',
      '--background:        #F8F9FF',
      '--surface:           #FFFFFF',
      '--surface-elevated:  #EEF1FB',
      '--surface-sunken:    #F3F5FD',
      '--foreground:        #0D1B2A',
      '--accent:            #00437E',
      '--pastel-sky:        #DCEEFF',
      '--pastel-periwinkle: #E4E6FF',
      '--pastel-mint:       #D6F5E3',
      '--pastel-peach:      #FFE6D6',
      '--pastel-butter:     #FFF2CC',
      '--pastel-rose:       #FFE0E9',
      '--live:              #1A7A45',
      '--wicket:            #B91C1C',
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
    expect(css).toContain('--color-pastel-sky:');
    expect(css).toContain('font-variant-numeric: tabular-nums');
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(css).toMatch(/:focus-visible/);
    expect(css).toMatch(/overflow-x:\s*clip/);
  });

  it('configures light theme metadata, viewport themeColor, and skip link in layout.tsx', () => {
    expect(layout).toMatch(/Krikbuzz Live/);
    expect(layout).toMatch(/themeColor:\s*"#F8F9FF"/);
    expect(layout).toMatch(/colorScheme:\s*"light"/);
    expect(layout).not.toMatch(/className=.*\bdark\b/);
    expect(layout).toMatch(/href="#main-content"/);
    expect(layout).toMatch(/Skip to match centre/);
  });
});
