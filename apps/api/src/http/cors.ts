export type CorsResolution = {
  allowOrigin: string | null;
  varyOrigin: boolean;
};

export function parseAllowedOrigins(raw?: string): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function resolveCorsOrigin(
  requestOrigin: string | undefined,
  configuredRaw: string | undefined,
  isProduction: boolean,
): CorsResolution {
  const configured = parseAllowedOrigins(configuredRaw);

  // Explicit wildcard (only recommended outside production)
  if (configured.includes('*')) {
    return { allowOrigin: '*', varyOrigin: false };
  }

  // No explicit config: permissive in dev/test, same-origin-only (no ACAO) in prod
  if (configured.length === 0) {
    return isProduction
      ? { allowOrigin: null, varyOrigin: false }
      : { allowOrigin: '*', varyOrigin: false };
  }

  if (!requestOrigin) {
    return { allowOrigin: null, varyOrigin: true };
  }

  const normalized = requestOrigin.trim().replace(/\/+$/, '');
  if (configured.includes(normalized)) {
    return { allowOrigin: normalized, varyOrigin: true };
  }

  return { allowOrigin: null, varyOrigin: true };
}
