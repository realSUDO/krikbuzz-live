import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');

describe('Stage 2 / Stage 6.5 — Dual-theme visual system', () => {
  const css = readFileSync(resolve(ROOT, 'apps/web/app/globals.css'), 'utf8');
  const layout = readFileSync(resolve(ROOT, 'apps/web/app/layout.tsx'), 'utf8');

  it('defines light soft-pastel editorial and responsive dark OLED/charcoal tokens', () => {
    const requiredTokens = [
      'color-scheme: light',
      'color-scheme: dark',
      '--background:        #FAFBFD',
      '--surface:           #FFFFFF',
      '--surface-elevated:  #F1F4F9',
      '--foreground:        #111827',
      '--accent:            #0F4C81',
      'html[data-theme="dark"]',
      '--background:        #050706',
      '--background:        #101513',
      '--accent:            #A3E635',
      '--live:',
      '--wicket:',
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

  it('configures dual-theme viewport colors, no-flash init script, and skip link in layout.tsx', () => {
    expect(layout).toMatch(/Krikbuzz Live/);
    expect(layout).toMatch(/prefers-color-scheme:\s*light/);
    expect(layout).toMatch(/prefers-color-scheme:\s*dark/);
    expect(layout).toMatch(/krikbuzz-theme-init/);
    expect(layout).toMatch(/suppressHydrationWarning/);
    expect(layout).toMatch(/href="#main-content"/);
    expect(layout).toMatch(/Skip to match centre/);
  });
});
