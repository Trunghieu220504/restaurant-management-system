# Restaurant OS 3.5 Design System

The source reference is the approved `restaurant-os-3-5-floating-cart.html`. Existing modules and API contracts remain authoritative. This document describes implemented design choices, not additional product features.

## Color

| Token / purpose | Light | Dark |
| --- | --- | --- |
| Working canvas | `#edf4ef`, white content | `#081713` |
| Surface | `#ffffff` | `#142b24` |
| Primary / action | `#235b40` | `#8ae7b2` |
| Primary text | `#18362b` | `#e7f3ec` |
| Muted text | `#54685a` | `#afc6b9` |
| Border | `#d5e2d9` | `#365246` |
| Information | blue | pale blue on dark blue |
| Pending | amber | champagne on dark amber |
| Error | red | pale red on dark red |

Guest surfaces use ivory `#f5f2e9`, porcelain `#fffdf7`, champagne `#9d743c`, emerald `#235b40`; dark guest canvas is `#101a15`. Labels accompany all business-state colors. Amounts stay in their semantic financial definitions; colors do not imply unverified trends.

## Typography and Geometry

- Self-hosted Inter variable, weight 100–900, `font-display: swap`, Vietnamese glyph support. Fallback: Segoe UI, Arial, sans-serif. The OFL license accompanies the asset.
- Guest menu banner title: Georgia serif, 28px mobile / 34px wider screens. Internal pages: 25px mobile / 28px wider screens. Operational headings stay 15–22px; KDS dish names 22px.
- Financial and quantity values use tabular numerals. No viewport-scaled typography or negative tracking.
- Spacing scale: 4, 8, 12, 16, 24, 32, 40, 48px. Desktop work padding 24px, mobile 12px. Guest padding 12–32px.
- Operational tools and repeated cards: 8px corners; controls: 6px. Sections use grid and separators. No decorative hero is added to the internal workspace.
- Internal chrome is lightly translucent with continuous surface lighting; KDS surfaces are opaque. There are no decorative floating lights or simulated information panels.

## Layout and Components

| Context | Layout |
| --- | --- |
| Manager | KPI row, chart + table occupancy, visible operational tasks |
| Staff tables | Area grids with serving and quick actions |
| POS | Menu/options and draft side by side on desktop; normal document flow on mobile; outer draft can stay sticky on desktop |
| Kitchen / Bar | Three station columns on wide screens; selected status on small screens; focus mode |
| Admin | Account list, search, editor and role commands; permission checks remain unchanged |
| Guest QR | Restaurant/table identity, real menu photo, categories, food grid, bottom navigation and corner cart |
| Forms / audit / inventory | Existing forms and table regions with shared spacing, color, control and focus tokens |

Floating Cart reads the existing server cart. Its badge and total only claim known data after loading. Click opens an accessible native dialog. Quantity, note, options, removal and submission use the existing revision/idempotency flow. It sits above the bottom navigation and accounts for safe insets. Dialog errors remain readable inside the modal.

The guest menu scrolls in a bounded content region above a reserved footer lane. The cart has stable 68px desktop / 64px mobile height and cannot overlap dish controls; closing a cart sheet preserves the menu position, while changing the main tab resets that tab's scroll position.

## Motion

| Pattern | Implementation |
| --- | --- |
| Navigation identity and ticket movement | Existing React View Transitions |
| Title and grouped initial content | Web Animations, 380ms, 55ms stagger capped at five groups |
| Financial counter | 850ms, final actual accessible value, no replay on data refresh |
| Revenue / receipt chart | Recharts, 850ms |
| Table occupancy | CSS conic progress using actual occupied/visible tables |
| Guest dishes | 380ms, 45–135ms stagger |
| Drawer / sheet | 280ms transform/opacity |
| Cart feedback | 320ms after confirmed quantity increase |
| Theme / hover | 160–180ms |

Route content observation stops after 1.8 seconds. Existing nodes are tracked so API or SignalR refresh does not restart the whole screen. OS reduced motion and stored controls cancel optional movement. Financial updates, changed permissions and errors replace the displayed value immediately; they do not wait for animation.

## Accessibility and Performance

Native buttons, labels, dialogs and tables are retained. Touch controls are at least 44px; keyboard outlines are explicit. Dialogs restore the initiating focus and contain scrolling. Guest forms use 16px input type on small screens. Theme preferences are separated between guest and internal surfaces.

No new JavaScript dependency was added. Recharts remains lazy-loaded on Reports. Font files are local. Product images continue through the existing image-source validation and fallback component. Long dish grids retain content visibility; no continuous decorative animation or pointer-tracking loop is introduced.

Sources: `web/src/app/experience.css`, `web/src/features/guest/guest-atelier.css`, `web/src/components/workspace-motion.tsx`, and the pre-existing role/theme/components.
