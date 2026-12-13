# Restaurant OS 3.5: Audit and Implementation

Base: merged PR #204, develop `0827993`. Reference: the user-supplied `restaurant-os-3-5-floating-cart.html` and the accompanying redesign request. Prototype code is design data, not executable business logic.

## Audit

Next.js 16 App Router, React 19, TypeScript, Tailwind 4, TanStack Query, Zod, Lucide, Recharts and native React View Transitions are already present. No second animation framework is needed: native transitions preserve ticket identity, while Web Animations and CSS handle grouped content arrival, counters, drawers and feedback.

| Surface | Existing behavior and authority | Design work |
| --- | --- | --- |
| `/login` | Identity login, password visibility, errors | Keep functional form and existing restaurant photograph; align typography/focus |
| `/`, `/reports` | Manager financial guards; live provisional vs closed snapshots | Grouped entrance, actual-value counters, readable charts and occupation progress |
| `/tables` | Sessions, transfer, close, QR invitation, catalog administration | Shared density, tactile table actions, accessible drawers |
| `/orders`, create/work/detail/invoice | Retained drafts, versioned batches, validation, billing | Distinct menu/cart split, sticky cart on wide screens, compact controls and semantic states |
| `/service`, `/kitchen`, `/bar` | Snapshot, SignalR, versions, HTTP commands | Larger dish names and station actions, clear notes and connection state |
| `/menu`, `/availability` | Catalog and per-day selling status | Consistent surfaces, photos, inputs and sold-out controls |
| `/inventory` | Catalog, purchase, counts, approvals, adjustments | Compact data/form layout, semantic states and dark contrast |
| `/sales-day`, `/exceptions`, `/billing-audit` | Closing blockers, incident decisions, financial audit | Scannable checklist, table regions and dialogs |
| `/staff`, `/profile`, `/profile/password`, `/more` | Permission-driven account administration | Explicit Admin identity; no implicit restaurant permissions |
| `/guest`, `/guest/[tableCode]` | QR grant, server cart revision, idempotency, rate limit, historical batches | Separate editorial digital menu, real photos, floating cart, bottom sheet, independent appearance |
| 403/404/errors | Existing recovery links and error boundaries | Shared accessible focus/type; no fake successful states |
| `/dev/*` | Development-only demos | Excluded from production redesign |

Backend contracts were checked in IdentityCatalog, SalesEndpoints, FulfillmentEndpoints and OperationsHub. Staff confirms guest batches before portions enter BEP/BAR. Ticket start/ready require station permission; deliver requires serve permission. Financial actions and closing remain in their current permission/role boundaries. QR changes continue to include the server cart revision and existing request keys.

Issues found: flat full-page fades; no floating cart; QR menu resembles a list with a full-page cart; internal account administration labeled as Manager; inconsistent typography, corner radii and sticky cart behavior; some literal color values do not follow dark tokens. No data source exists for invented reservations, customer totals or preparation forecasts.

## Design Foundation

Internal palette: porcelain `#ffffff`, mist `#edf4ef`, forest `#18362b`, emerald `#235b40`, mint `#8ae7b2`, champagne `#d7b879`. Dark base `#081713`, surface `#142b24`, text `#e7f3ec`. Guest uses ivory `#f5f2e9`, porcelain `#fffdf7` and champagne `#9d743c`. Blue signals information; amber pending; red errors. Text stays opaque above translucent chrome.

Use one Vietnamese-capable sans family with local fallbacks; the guest editorial title uses a restrained serif. Spacing follows 4/8/12/16/24/32/40/48px. Operational sections are unframed; repeated items and actual tools can have 8px corners. Sidebar/header use restrained translucent lighting; KDS and financial content prioritize contrast.

Internal layout: sidebar | toolbar + page title / primary work / secondary work. POS: menu | options and draft. Guest: compact restaurant identity / food image band / search and categories / dishes, with a corner cart above the bottom navigation. No prototype role switch or mock workflow is copied.

Motion: title then grouped content, capped staggering; counters reveal only verified numeric data. Route changes replay, API polling does not replay the entire workspace. OS reduced motion and the stored toggle cancel optional animations. Financial amounts remain accessible as final actual values during visual interpolation.

## Permission Matrix

The actual claims and backend checks continue to decide access; role-oriented navigation does not grant permissions.

| Capability | Manager | Staff | Kitchen | Bar | Admin | Guest |
| --- | --- | --- | --- | --- | --- | --- |
| Financial reports / day closing | Existing Manager claims | No implicit access | No | No | No implicit access | No |
| Sessions / orders / batch confirmation | Existing operational claims | Existing operational claims | No implicit access | No implicit access | No implicit access | Server QR cart; pending requests only |
| Process BEP tickets | Only if granted | Only if granted | Kitchen claim | No | Only if granted | Read own order progress |
| Process BAR tickets | Only if granted | Only if granted | No | Bar claim | Only if granted | Read own order progress |
| Deliver portions | Serve claim | Serve claim | No implicit access | No implicit access | No implicit access | No |
| Availability / enter counts | Existing claims | Existing claims | Existing claims | Existing claims | Only if granted | Read selling state |
| Approve incidents / refunds / counts | Existing approval claims | No implicit access | No | No | No implicit access | No |
| Account administration | Subordinate-account claim | No | No | No | Identity account/role claims | No |

## Implemented Changes

- Shared local font, semantic surfaces, restrained translucent chrome, consistent control geometry, focus and responsive padding across all production dashboard routes.
- Grouped title/content entrance on navigation, financial counters with accessible actual values, animated report charts, table-occupation ring and existing native navigation/ticket continuity.
- POS menu/draft layout and desktop cart positioning. Category controls and dish tiles use separate selectors; mobile summary follows the form instead of sticking over inputs.
- Explicit Admin presentation and mobile account navigation without financial permissions.
- Separate Guest Atelier menu using the existing image component and configured restaurant/table names. Independent persisted guest appearance and motion preferences.
- Floating Cart and accessible Bottom Sheet sharing the existing server cart. Quantity editing supports current item/batch limits; variants, options, notes, revision conflicts and submission remain in the original API flow.
- Readable error feedback inside the modal, proper pending/error/information guest state colors, safe-area positioning and focus restoration.

No backend, database, API schema, authorization, query key, idempotency, validation or CI workflow was changed. No JavaScript library was added. The only new runtime asset dependency is the self-hosted Inter font with its OFL license.

## Validation Log

- `npm test -- --reporter=dot --maxWorkers=2`: **111/111** unit tests passed. New financial-counter tests cover interrupted refresh, removed source/permission and reduced motion. Admin navigation is covered as well.
- Production build with `NEXT_PUBLIC_IDENTITY_REFRESH_ENABLED=true`: passed, including TypeScript.
- `npm run lint`: zero errors, the two existing API-generator/data-table warnings remain.
- `npm run format:check`, `npm run gen:api:check`, `git diff --check`: passed.
- Complete production browser suite: **106/106 passed**, zero skipped/flaky. Following the last POS selector/footer refinement, **8/8 focused POS/payment/draft/responsive regressions** passed.
- Four operating roles, Admin, POS and Guest QR were inspected at **320, 360, 390, 430, 768, 1024, 1280, 1366, 1440 and 1920px**. Dark appearance was checked at phone and desktop sizes. No page-level horizontal overflow in those checks.
- Guest supplemental checks: real image rendering, server cart quantity/total, topping/note/quantity, theme persistence, focus return, pending batch submission, safe insets, reduced motion and stale-revision rejection passed; no page exceptions.
- Operating-role supplemental checks: isolated station snapshots, start/ready/deliver payloads, ticket-prefilled incidents, focus mode, availability command, closed-day disabling, count access and empty/error recovery passed; no unexpected API paths or page exceptions.
- Admin supplemental checks: list/editor, long account label, responsive themes and absence of financial reads passed. POS draft remained present across resizing and theme changes.
- Instrumented navigation verified stagger delays of 0/55ms, a native navigation transition, replay on revisiting a route, no workspace replay on identity/API focus refresh, and no active animation after switching motion off.

Browser checks intercept API/SignalR fixtures. They prove frontend behavior against the contracts, not SQL persistence or a real distributed restaurant deployment. Expected 409/503 responses are deliberately tested and are distinct from application page exceptions. No production deployment has been performed.

## Review Findings Resolved

| Area | Evidence and correction |
| --- | --- |
| 320px guest layout | Found 4px category overflow; removed the conflicting negative margin at the smallest breakpoint |
| Guest header | Verified sticky position with safe insets while resizing a scrolled menu |
| Floating-cart obstruction | Reserved a footer lane above navigation and a separate menu scroll region so the cart cannot cover a dish action; verified content bounds against the cart at ten widths |
| Guest safe-area frame | Removed the duplicate sticky inset after introducing a fixed-height guest frame; retained correct header position under simulated device insets |
| Dark guest notice | Replaced its old hardcoded text color with the guest primary token |
| Modal errors | Moved cart failure feedback into the sheet so the active modal exposes the error |
| Financial motion | An interrupted reveal could restore an older display; now the latest actual value always replaces it, covered by tests |
| POS controls | Visual screenshot caught dish sizing on category buttons and weak selected contrast; scoped the rule to dish tiles |
| Mobile draft | Removed the inner sticky summary that could precede/cover form content |
| Motion test timing | Geometry is measured after stagger finishes; layout assertions are retained |
| Test locators | Existing cart-tab selectors now use exact accessible names alongside the new Floating Cart |

## Design Review

| Criterion | Review result |
| --- | --- |
| Aesthetics / consistency | Actual food photos, restrained emerald chrome, distinct guest identity; screenshot review completed |
| Layout / hierarchy | Internal operations, POS split, KDS columns and guest bottom sheet each retain a workflow-specific structure |
| Typography / contrast | Self-hosted Inter, readable 22px KDS names, tabular figures and explicit state text; both themes inspected |
| Motion | Group reveal, chart/ring/counter, drawer and cart feedback implemented with cancellation/reduced motion |
| Responsive / role experience | Ten viewport widths checked for operating roles, Admin, POS and guest |
| Performance / accessibility | No new JS framework; native dialogs and focus return; keyboard controls and named icon actions; accessible actual financial values |

This is an evidence-based review, not a numerical claim of production readiness. Large real datasets, assistive-technology sessions and performance on low-end hardware still need deployment-context evaluation.

## Files and Integration

Added:

- `web/src/app/experience.css`
- `web/src/components/workspace-motion.tsx` and `.test.tsx`
- `web/src/features/guest/floating-cart.tsx`
- `web/src/features/guest/guest-atelier.css`
- `web/public/fonts/InterVariable.woff2` and `Inter-LICENSE.txt`
- `design-system/restaurant-os-35/MASTER.md`
- This audit and `docs/reviews/assets/restaurant-os-35/` evidence.

Updated:

- App layout/shell and workspace appearance controls.
- Workspace role navigation and its tests.
- Restaurant overview and report charts.
- POS order composer.
- Guest menu, checkout/editor and order history.
- Existing responsive, UAT and week-five production tests for the additional cart control.

No application files were deleted. Existing guest test snapshots are restored after verification; curated before/after images are kept under the new evidence directory.

The full path inventory is in [restaurant-os-35-files.md](restaurant-os-35-files.md).

Run the existing frontend commands from `web`: `npm ci`, then `npm run dev -- --hostname 127.0.0.1 --port 3201`. Keep the current API proxy/authentication environment values. Build with identity refresh enabled for the same behavior as CI. Use a valid QR issued by the backend to test a real table session; there is no production demo bypass.

The local preview does not seed accounts or restaurant data.

Verified local preview: `http://127.0.0.1:3201/login` (HTTP 200). A real backend and valid table QR are required to exercise actual restaurant data. Review this implementation on `feature/restaurant-os-35-experience`, targeting `develop`.

## Image Evidence

All sample names/figures in these images are isolated UI fixtures, not real restaurant transactions.

| Surface | Before | After |
| --- | --- | --- |
| Manager | [Previous overview](reviews/assets/restaurant-os-35/before-manager.png) | [New overview](reviews/assets/restaurant-os-35/manager-light.png) |
| Kitchen | [Previous station](reviews/assets/restaurant-os-35/before-kitchen.png) | [New station](reviews/assets/restaurant-os-35/kitchen-light.png) |
| Guest menu | [Previous QR menu](reviews/assets/restaurant-os-35/before-guest-menu.png) | [Guest Atelier](reviews/assets/restaurant-os-35/guest-menu-mobile.png) |
| Guest cart | [Previous cart](reviews/assets/restaurant-os-35/before-guest-cart.png) | [Floating cart sheet](reviews/assets/restaurant-os-35/guest-cart-sheet.png) |

Additional evidence: [Staff](reviews/assets/restaurant-os-35/staff-light.png), [Bar dark](reviews/assets/restaurant-os-35/bar-dark.png), [Admin](reviews/assets/restaurant-os-35/admin-light.png), [POS desktop](reviews/assets/restaurant-os-35/pos-desktop.png), [POS mobile](reviews/assets/restaurant-os-35/pos-mobile.png), [Guest dark](reviews/assets/restaurant-os-35/guest-menu-dark.png).

Complete viewport captures and executable verification scripts are in the parent workspace `output/playwright/os35-*`. This includes the supplied prototype screenshot, route-motion instrumentation and JSON regression results.
