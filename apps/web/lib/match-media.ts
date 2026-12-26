/**
 * Local offline-ready stadium thumbnails for fixtures in apps/api/src/db/fixtures.ts.
 * Kept strictly in apps/web/public/images/stadiums/ so PWA works offline with zero hotlinks.
 */
const STADIUM_BY_KEYWORD: Array<{ match: string; src: string }> = [
  { match: "wankhede", src: "/images/stadiums/wankhede.jpg" },
  { match: "mumbai", src: "/images/stadiums/wankhede.jpg" },
  { match: "newlands", src: "/images/stadiums/newlands.jpg" },
  { match: "cape town", src: "/images/stadiums/newlands.jpg" },
  { match: "gaddafi", src: "/images/stadiums/gaddafi.jpg" },
  { match: "lahore", src: "/images/stadiums/gaddafi.jpg" },
  { match: "melbourne", src: "/images/stadiums/mcg.jpg" },
  { match: "mcg", src: "/images/stadiums/mcg.jpg" },
  { match: "chinnaswamy", src: "/images/stadiums/chinnaswamy.jpg" },
  { match: "bengaluru", src: "/images/stadiums/chinnaswamy.jpg" },
  { match: "eden park", src: "/images/stadiums/eden-park.jpg" },
  { match: "auckland", src: "/images/stadiums/eden-park.jpg" },
];

export function getMatchThumbnailSrc(venue?: string | null): string {
  const normalized = (venue ?? "").toLowerCase();
  for (const entry of STADIUM_BY_KEYWORD) {
    if (normalized.includes(entry.match)) return entry.src;
  }
  return "/images/stadiums/wankhede.jpg";
}
