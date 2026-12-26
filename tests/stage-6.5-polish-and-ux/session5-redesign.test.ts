import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");

describe("Stage 6.5 Session 5 — Authentic Cricket UI Redesign & Dual Theme", () => {
  it("implements light editorial + OLED mobile dark + charcoal-forest desktop dark tokens", () => {
    const css = readFileSync(resolve(ROOT, "apps/web/app/globals.css"), "utf8");
    const manifest = readFileSync(
      resolve(ROOT, "apps/web/app/manifest.ts"),
      "utf8"
    );
    const appShell = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/app-shell.tsx"),
      "utf8"
    );

    expect(css).toContain("#FAFBFD");
    expect(css).toContain("#EEF5FC");
    expect(css).toContain("#FCF1EB");
    expect(css).toContain("#ECF7F1");
    expect(css).toContain("#0F1419");
    expect(css).toContain("#182028");
    expect(css).toContain("#60A5FA");
    expect(css).toContain("#34D399");
    expect(manifest).toContain('background_color: "#FAFBFD"');
    expect(manifest).toContain('theme_color: "#0F4C81"');
    // ThemeToggle moved into ProfileMenu sidebar — verify theme switching lives there
    const profileMenu = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/profile-menu.tsx"),
      "utf8"
    );
    expect(profileMenu, "ProfileMenu should have a theme switch control").toContain('role="switch"');
    expect(profileMenu, "ProfileMenu should track dark mode state").toContain("isDark");
    expect(appShell).not.toContain('href="/admin"');
    // 4-tab labeled floating pill mobile nav using transform-free fixed wrapper
    expect(appShell).toContain("pointer-events-none fixed inset-x-0 bottom-0");
    expect(appShell).toContain("grid-cols-4");
    expect(appShell).toContain("shortLabel");
    expect(appShell).not.toContain("-translate-x-1/2");
    // YouTube-Live expandable pinned score player on mobile (no separate Scorecard tab)
    expect(appShell).toContain('id="mobile-scorecard-drawer"');
    expect(appShell).toContain("aria-expanded={expanded}");
    // Mobile PWA shows live status badge without sm-only hiding
    expect(appShell).not.toMatch(/hidden sm:block.*ConnectionBadge/s);
  });

  it("eliminates desktop duplicate panels and splits mobile Live vs Predictions/Leaderboard", () => {
    const matchCentre = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/match-centre.tsx"),
      "utf8"
    );
    expect(matchCentre).toContain("setMobileShowLiveDetail(next === \"feed\")");
    expect(matchCentre).toContain("setMobileScorecardExpanded(false)");
    expect(matchCentre).toContain('mobileTab === "predict"');
    expect(matchCentre).toContain("Upcoming Matches");
    expect(matchCentre).toContain('idPrefix="desktop-main"');
    expect(matchCentre).not.toContain('id="rail-panel-leaderboard"');
    expect(matchCentre).not.toContain('mobileTab === "scorecard"');
  });

  it("removes duplicate CommentaryFeed desk, adds End-of-Over banners, and shows partnership + FoW", () => {
    const matchCentre = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/match-centre.tsx"),
      "utf8"
    );
    const timeline = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/ball-timeline.tsx"),
      "utf8"
    );
    const stats = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/player-stats.tsx"),
      "utf8"
    );
    const feed = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/match-feed.tsx"),
      "utf8"
    );
    const commentary = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/commentary-feed.tsx"),
      "utf8"
    );

    // P1-05: no duplicate AI Commentary Desk widget in MatchCentre
    expect(matchCentre).not.toContain("CommentaryFeed");
    // P2-06: full MatchHero only shown on desktop Live Match tab
    expect(matchCentre).toMatch(/const showDesktopHero = desktopTab === "match"/);
    // P1-06: authentic End-of-Over summary banner + Partnership & Fall of Wickets in scorecard
    expect(timeline).toContain("End of Over");
    expect(stats).toContain("Partnership:");
    expect(stats).toContain("Fall of Wickets");
    // P2-02: zero seq # developer jargon leaks in fan UI
    expect(feed).not.toMatch(/seq #/);
    expect(commentary).not.toMatch(/#\{ball\.seq\}/);
  });

  it("contains zero hardcoded white/pastel hex backgrounds in core UI components", () => {
    for (const rel of [
      "apps/web/components/ui/badge.tsx",
      "apps/web/components/ui/button.tsx",
      "apps/web/components/match-centre/scoreboard.tsx",
      "apps/web/components/match-centre/prediction-panel.tsx",
    ]) {
      const src = readFileSync(resolve(ROOT, rel), "utf8");
      expect(src, `${rel} should not hardcode bg-white`).not.toMatch(/\bbg-white\b/);
      expect(src, `${rel} should not hardcode light pastel hex`).not.toMatch(
        /#(FFF2CC|EBF0FB|FFE6D6|FFD9C5|FFD0DB)/i
      );
    }
  });
});
