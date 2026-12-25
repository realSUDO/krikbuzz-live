# Stage 2 — Visual Product Foundation Specification

**Status:** Revised for **Cricbuzz Pastel** Design System (v2.0)  
**Date:** 2026-12-26  
**Phase:** Stage 2 — Visual Product Foundation (`apps/web`)  
**Related:** [Constitution](../00-constitution.md) · [Product Brief](../01-product/product-brief.md) · [Requirements](../01-product/requirements.md) · [User Flows](../01-product/user-flows.md) · [Cricket Domain](../02-domain/cricket-domain.md) · [API Contracts](../03-architecture/api-contracts.md) · [Realtime Contracts](../03-architecture/realtime-contracts.md)

> **Design Pivot Note:** v1.0 used the dark green-black *Broadcast Meets Editorial* palette from `brief.md` §9. In v2.0, the project switched to the light, phone-first **Cricbuzz Pastel** visual system (`apps/web/app/globals.css`). All architectural and functional invariants (shared contracts, `Live`/`Reconnecting`/`Offline`/`Stale`, loading/empty/error states, accessibility, zero backend calls in Stage 2) remain unchanged. Update `brief.md` §9 / `00-constitution.md` (`DEC-11`) if you want this light system formally ratified as the permanent baseline.

---

## 1. Visual System — Cricbuzz Pastel

Phone-first rounded minimalism using cool blue-tinted daylight surfaces, pure white inner score boxes, generous corner radii (`rounded-2xl` / `rounded-full` pills), cerulean navy primary actions, and a soft multi-pastel card spectrum.

| Token | CSS Variable | Value | Usage |
| :--- | :--- | :--- | :--- |
| Canvas | `--background` | `#F8F9FF` | Daylight page background |
| Card | `--surface` | `#FFFFFF` | Pure white inner wells, score boxes, tables |
| Elevated | `--surface-elevated` | `#EEF1FB` | Section headers, neutral pill chips |
| Sunken | `--surface-sunken` | `#F3F5FD` | Subtle row hovers & table bands |
| Primary Ink | `--foreground` | `#0D1B2A` | Scores, headings, primary text |
| Muted Ink | `--foreground-muted` | `#3D5166` | Series labels, secondary metadata |
| Subtle Ink | `--foreground-subtle` | `#8899AA` | Micro-labels, timestamps |
| Hairline / Strong | `--border` / `--border-strong` | `#E0E5F2` / `#C8D2E8` | Structural dividers |
| Primary Accent | `--accent` (aliased as `lime`) | `#00437E` | Primary CTAs, active nav, chase emphasis |
| Live Green | `--live` / `--live-soft` | `#1A7A45` / `#D6F5E3` | Live dot, live badge |
| Wicket / Error | `--wicket` / `--wicket-soft` | `#B91C1C` / `#FFE0E9` | Wickets, moderation 422, errors |
| Boundary (4s) | `--boundary` / `--boundary-soft` | `#2D4AAB` / `#E4E6FF` | 4-run chips, adjacent prediction badge |
| Six (6s) | `--six` / `--six-soft` | `#9A6500` / `#FFF2CC` | 6-run chips |
| Secondary / Peach | `--secondary` / `--secondary-soft` | `#9A442D` / `#FFE6D6` | Open prediction card, stale state |
| Reconnecting | `--status-reconnecting` | `#9A6500` (`--pastel-butter`) | Reconnecting status badge & banner |
| Offline | `--status-offline` | `#64748B` (`#EEF1FB`) | Offline cached-data badge & banner |
| Stale | `--status-stale` | `#9A3412` (`--pastel-peach`) | Stale feed badge & banner |

### Pastel Spectrum (`bg-pastel-*`)
`sky` (`#DCEEFF`, live/featured), `periwinkle` (`#E4E6FF`, ODI/boundaries), `mint` (`#D6F5E3`, live/Test/result), `peach` (`#FFE6D6`, open predictions/upcoming/stale), `butter` (`#FFF2CC`, sixes/reconnecting), `rose` (`#FFE0E9`, wickets/live pill).

### Typography & Radii
- `Geist` (UI/headings) + `Geist_Mono` (scores, overs, run rates, `seq`, ball chips).
- `.tabular-nums` applied on all dynamic numeric displays.
- Radii: `rounded-lg` (`8–12px`) for ball chips, `rounded-xl` (`14px`) for inner wells, `rounded-2xl` (`20px`) for cards, `rounded-full` for pills, CTAs, status badges, and floating mobile nav.
- Root HTML uses light mode (`color-scheme: light`, `themeColor: "#F8F9FF"` — never `dark`).

---

## 2. Mobile-First Architecture (`390px` Primary Target)

1. **Sticky Top Bar (`56px`):** Brand logo (`Krikbuzz`), dev `States` icon button, user avatar / `Sign in` icon.
   - Connection status pill is accessible right inside the match header / compact score strip (and visible in top bar when degraded: `Reconnecting` / `Offline` / `Stale`!).
2. **Floating Pill Bottom Navigation (`Feed | Scorecard | Fans | Ask AI`):**
   - Centered floating white pill (`rounded-full`, soft shadow, safe-area inset bottom offset).
   - Active tab shows a pastel-sky pill behind the icon and cerulean navy label.
3. **Interactive Flow Inside `Feed` Tab (Live Now → Quick Check → Upcoming & Recent → Live Match):**
   - **Section 1 — Live Now:** Featured pastel-sky live match card + secondary live cards with score, plain-English equation, CRR, crease summary, and one-tap open to ball-by-ball commentary.
   - **Section 2 — Quick Check Pulse:** Last 10 deliveries strip, 2×2/4-col pastel quick-stats bento (`Run Rate`, `Partnership`, `Top Scorer`, `Last Wicket`), `Key Moments` chips (boundaries & wickets), and inline `Predict Over 16` teaser pill.
   - **Section 3 — Upcoming & Recent Matches:** Filterable (`All | Live | T20I | ODI | Test`) pastel match cards wrapping white inner score boxes and pill equations.
   - **Unified Pastel DNA Across All Tabs:** Every panel (`Scorecard` periwinkle, `Leaderboard` butter, `Fan Chat` mint, `Ask AI` periwinkle, `Prediction` peach, `Recent Overs` / `Ball Timeline` sky) uses the same soft pastel outer container + pure white `rounded-xl` inner box + white `rounded-full` pill chrome.
   - **Other Tabs (`Scorecard`, `Fans`, `Ask AI`):** Keep `MobileScoreStrip` pinned above so Mohan never loses the live score.

---

## 3. Bigger-Screen Design Plan (`768px` → `1440px+`)

Although Krikbuzz Live is **mobile-first**, larger screens should feel deliberately designed — using the same Cricbuzz Pastel cards + white inner boxes, **never** stretched full-width mobile stacks.

### Breakpoint Progression

| Breakpoint | Width | Layout Strategy |
| :--- | :--- | :--- |
| **Phone (`base`)** | `360–639px` | Single column, `MatchFeed` discovery list → live match view, pinned `MobileScoreStrip` on detail tabs, floating bottom pill nav (`Matches \| Scorecard \| Fans \| Ask AI`). |
| **Large Phone / Small Tablet (`sm`–`md`)** | `640–1023px` | `MatchFeed` upgrades to a **2-column pastel card grid** (`sm:grid-cols-2`). `Scoreboard` crease strip becomes 3-column horizontal. ConnectionBadge appears in top bar. Floating bottom pill nav remains centered (`max-w-sm`). |
| **Laptop (`lg`)** | `1024–1279px` | Top nav replaces bottom pill (`Matches \| Live Match \| Leaderboard`). Horizontal compact **Multi-Match Ticker Strip** (`All Matches` cards condensed into scrollable pastel pills above the hero) gives instant match switching without leaving the live view. Asymmetric **12-column workspace**: `8 cols` live match centre (`RecentOvers`, `PlayerStats`, `BallTimeline`) + `4 cols` sticky right rail (`PredictionPanel`, tabbed `Board | Chat | Ask AI` dock, `CommentaryFeed`). |
| **Desktop (`xl`–`2xl`)** | `1280–1440px+` | Container capped at `max-w-[1400px]` with generous breathing room (`px-6`). **Multi-Match Ticker Strip** shows 4–5 pastel mini-cards across with zero horizontal crowding. Inside `Matches` directory view, `MatchFeed` renders a **3-column pastel card grid** (`lg:grid-cols-2 xl:grid-cols-3`) — giving live tournaments an airy editorial overview. On `Live Match`, sticky right rail (`top-[72px]`) keeps predictions + live fan dock pinned alongside the scrolling ball-by-ball timeline. |

### Desktop Wireframe (Live Match View, `1440px`)

```text
┌────────────────────────────────────────────────────────────────────────┐
│ [K] Krikbuzz   Matches   Live Match*   Leaderboard    [Live] [Sl] [In] │  TopNav (56px, sticky)
├────────────────────────────────────────────────────────────────────────┤
│ [AUS v IND · 142/4 (14.3)*] [SA v ENG · 241/5] [MI v RCB · 7:30PM] ... │  Compact Pastel Ticker
├────────────────────────────────────────────────────────────────────────┤
│ [MatchHeader: T20 · IND vs AUS · Venue · Toss]   [1st AUS | 2nd IND*]  │
│ [Pastel-Sky Scoreboard Hero: 142/4 (14.3)  |  White Chase Equation Card]│
│ [Striker* 9(3)       | Non-Striker 42(23)       | Bowler Starc 1-38]   │
├──────────────────────────────────────────┬─────────────────────────────┤
│ 8 cols (Main Broadcast Column)           │ 4 cols (Sticky Right Rail)  │
│                                          │                             │
│ ┌─ Recent Overs (white card + pills) ──┐ │ ┌─ PredictionPanel (Peach)┐ │
│ │ OV 12 | OV 13 | OV 14 | OV 15 (sky)  │ │ │ [0-5]  [6-10*]  [11+]   │ │
│ └──────────────────────────────────────┘ │ │ [Lock Prediction CTA]   │ │
│                                          │ └─────────────────────────┘ │
│ ┌─ PlayerStats (Batting | Bowling) ────┐ │ ┌─ Community Dock (White) ┐ │
│ │ Compact / Full toggle                │ │ │ [Board | Chat | Ask AI] │ │
│ └──────────────────────────────────────┘ │ └─────────────────────────┘ │
│                                          │ ┌─ AI Commentary Desk ────┐ │
│ ┌─ BallTimeline + Inline Commentary ───┐ │ │ Latest 4 async notes    │ │
│ │ All | 4s & 6s | Wickets              │ │ └─────────────────────────┘ │
│ └──────────────────────────────────────┘ │                             │
└──────────────────────────────────────────┴─────────────────────────────┘
```

### Desktop Design Principles (for Stage 2 & Beyond)
1. **Pastel fills for grouping & hierarchy, white for data:** Large data tables (`PlayerStats`, `BallTimeline`, `LeaderboardTable`) stay crisp white (`bg-white`) for maximum scanning speed, while hero/action containers (`Scoreboard` sky, `PredictionPanel` peach, `MatchFeed` cards across the pastel spectrum) carry the personality.
2. **No squeezed mobile cards at `1440px`:** `MatchFeed` shifts `1 col → 2 cols (sm) → 3 cols (xl)` and keeps `Scoreboard` crease bar 3-column horizontal.
3. **One-click context switching:** Clicking any live card in `MatchFeed` (or the desktop ticker strip) navigates directly into the live match centre while keeping navigation chrome stable.
4. **Sticky right rail without clipping:** `lg:sticky lg:top-[72px]` only when the rail fits comfortably, or independent rail section scrolling inside capped containers (`max-h-[340px]`) so nothing is unreachable on shorter laptops (`768px` height).
5. **Stage 3+ Readiness:** Future multi-match `/matches/[id]` routing maps cleanly onto this exact `MatchFeed` → `Live Match` split.

---

## 4. Stage 2 Functional Requirements (Updated)

- **S2-FR-01:** Light **Cricbuzz Pastel** semantic CSS tokens in `globals.css`, zero leftover dark root classes in `layout.tsx`, and zero hardcoded amber/peach hexes bypassing semantic tokens in components.
- **S2-FR-02:** All 8 UI primitives + 11 match-centre components (`MatchFeed`, `MatchHeader`, `Scoreboard`, `PlayerStats`, `RecentOvers`, `BallTimeline`, `CommentaryFeed`, `PredictionPanel`, `LeaderboardTable`, `FanChat`, `AskMatchPanel`).
- **S2-FR-03:** Single source of truth for the featured `demo` match (`AUS vs IND · 142/4 (14.3)`) shared between `MatchFeed` and the live match centre.
- **S2-FR-04:** Interactive `MatchFeed` cards supporting `Loading`, `Empty`, `Error` states, status/format filters, and clicking into the live match view on both mobile and desktop.
- **S2-FR-05:** Mobile `Matches` tab lets users both browse `MatchFeed` AND tap into the live ball-by-ball feed + one-handed `PredictionPanel`, with a clear back button.
- **S2-FR-06:** Desktop includes a `Matches` directory view (`grid-cols-2 xl:grid-cols-3`), a compact pastel **Multi-Match Ticker Strip** above the live match centre, and a balanced `8/4` broadcast workspace.
- **S2-FR-07:** Explicit connection states (`Live`, `Reconnecting`, `Offline`, `Stale`) with non-live states surfaced visibly even on narrow `390px` mobile screens.
- **S2-FR-08:** Zero backend wiring (`fetch`, `WebSocket`, `EventSource`), XSS-safe text rendering, full keyboard/ARIA basics, clean `pnpm test`, `pnpm lint`, and `pnpm build`.
