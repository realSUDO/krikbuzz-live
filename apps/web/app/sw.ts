import type { PrecacheEntry, RuntimeCaching, SerwistGlobalConfig } from "serwist";
import {
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  Serwist,
  StaleWhileRevalidate,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: WorkerGlobalScope;

const isBypassedRequest = ({
  request,
  url,
}: {
  request: Request;
  url: URL;
}): boolean => {
  if (request.method !== "GET") return true;
  if (request.headers.has("authorization")) return true;

  const { pathname } = url;
  if (
    pathname.startsWith("/api/") ||
    pathname === "/api" ||
    pathname.startsWith("/ws") ||
    pathname.startsWith("/serwist/") ||
    pathname === "/sw.js"
  ) {
    return true;
  }

  return false;
};

const runtimeCaching: RuntimeCaching[] = [
  // Strict deny-list: never cache API, auth, admin, mutations, WS, or SW itself.
  {
    matcher: isBypassedRequest,
    handler: new NetworkOnly(),
  },
  // Immutable Next.js build chunks & hashed static assets.
  {
    matcher: ({ sameOrigin, url: { pathname } }) =>
      sameOrigin && pathname.startsWith("/_next/static/"),
    handler: new CacheFirst({
      cacheName: "krikbuzz-next-static",
      plugins: [
        new ExpirationPlugin({
          maxEntries: 128,
          maxAgeSeconds: 60 * 60 * 24 * 30,
          maxAgeFrom: "last-used",
        }),
      ],
    }),
  },
  // App icons, favicon, and manifest.
  {
    matcher: ({ sameOrigin, url: { pathname } }) =>
      sameOrigin &&
      (pathname.startsWith("/icons/") ||
        pathname === "/favicon.ico" ||
        pathname === "/manifest.webmanifest"),
    handler: new StaleWhileRevalidate({
      cacheName: "krikbuzz-brand-assets",
      plugins: [
        new ExpirationPlugin({
          maxEntries: 32,
          maxAgeSeconds: 60 * 60 * 24 * 30,
          maxAgeFrom: "last-used",
        }),
      ],
    }),
  },
  // Same-origin App Router HTML navigations (app shell only).
  {
    matcher: ({ request, sameOrigin, url: { pathname } }) =>
      sameOrigin &&
      request.mode === "navigate" &&
      !pathname.startsWith("/api/"),
    handler: new NetworkFirst({
      cacheName: "krikbuzz-pages",
      networkTimeoutSeconds: 4,
      plugins: [
        new ExpirationPlugin({
          maxEntries: 16,
          maxAgeSeconds: 60 * 60 * 24 * 7,
        }),
      ],
    }),
  },
  // Default: never cache cross-origin calls or anything unexpected.
  {
    matcher: () => true,
    handler: new NetworkOnly(),
  },
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching,
  fallbacks: {
    entries: [
      {
        url: "/",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

serwist.addEventListeners();
