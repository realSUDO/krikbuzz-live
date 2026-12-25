// Shared TypeScript contracts between web and api

export type ApiResponse<T> = {
  data: T;
  error?: string;
};

export type HealthResponse = {
  status: 'ok' | 'degraded';
};
