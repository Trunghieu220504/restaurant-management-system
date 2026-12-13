# Restaurant UI Review and Refresh

Report charts added on 2026-12-13: daily net-revenue bars with a gross-profit line, plus receipt composition by payment method. Charts follow the selected report period, load Recharts only on the reporting route, and respect reduced-motion preferences. Empty payment data produces an empty state rather than a fabricated ratio. Three financial-data tests and production/browser checks passed, including 320px mobile and negative profit. Screenshots: `../output/playwright/report-charts-desktop.png` and `report-charts-mobile.png` (UI fixture data).

Base: `origin/develop` at `5c9d98f`, fetched on 2026-12-13.
Branch: `feature/ui-white-green-overview`, separate worktree to preserve existing local edits.

## Agreed Design

- White page, header and sidebar; forest-green metric and chart surfaces; mint highlights.
- Four overview metrics, Monday-to-Sunday revenue chart and a compact table board.
- Two metric columns on phones, four on desktop; chart and table board align side by side on wide screens.
- Semantic occupied/free table colors, textual states, keyboard focus and reduced-motion support.
- Native React View Transitions for navigation and a moving sidebar selection; no additional animation package.

Palette: white `#ffffff`, text `#1c3327`, primary `#176a45`, metric surface `#153f32`, chart surface `#10382b`, mint `#8ce9b3`.
Typography follows the existing Segoe UI/Arial stack with Vietnamese support, tabular numeric values and fixed responsive type sizes.

## Review Findings and Changes

- The old dark sidebar and gray page did not match the requested white background; shared theme now uses white surfaces.
- The old overview emphasized close-day checklists and a large financial explanation before the visual summary. It now prioritizes the requested metrics, weekly revenue and tables; operational details remain available below.
- Live revenue is available in current develop. Preserve its distinction from collected cash, successful refunds and closed-day snapshots.
- Reporting-only managers now receive the overview as well as users with sales-day management permission. Financial reads still require the Manager role and reporting permission.
- Existing Reports summary cards now share the green visual treatment; report forms and detail tables remain readable on white.
- No backend commands, authorization rules, database schema or API contract were changed.

## Data Semantics

| UI             | Existing source                               | Meaning                                                                                       |
| -------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Revenue        | `/api/reporting/current`                      | Provisional net sales revenue of the active business day; not cash collected                  |
| Orders         | `/api/sales/orders/directory?from=...&to=...` | Filtered count of orders created on the displayed date, including existing directory statuses |
| Serving tables | `/api/seating/board`                          | Tables with an open session divided by all visible active tables                              |
| Net collected  | `/api/reporting/current`                      | Successful receipts minus successful refunds; replaces the unsupported customer metric        |
| Revenue by day | `/api/reporting/range` plus live reporting    | Closed snapshots take precedence; active-day revenue is provisional and never added twice     |

Missing days are unavailable rather than zero. Historical snapshot requests that fail do not retain stale chart values. Revenue KPI values are hidden on a failed live refresh. Negative values remain signed in the chart scale.
Customer counts, growth comparisons and reservation states require agreed business definitions and a verified data source before they can be populated.

## Validation

- TypeScript and production build passed.
- 101 unit tests passed, including date boundaries, zero versus missing values, snapshot precedence and signed chart scaling.
- ESLint: zero errors; two pre-existing warnings in `scripts/gen-api.mjs` and `src/components/ui/data-table.tsx`.
- Browser checks use intercepted API fixtures only; these do not verify SQL data, live backend integration or production deployment.
- Production browser checks passed at 1440, 768, 390 and 320px: no horizontal overflow, correct white background and green metric surfaces, working native transitions, reduced motion, focus restoration, missing/error data handling and permission revocation. No page exceptions.
- A development fixture run hit the Next.js error overlay while simulating failed API requests. The production checks subsequently passed, and the development server remains available for normal work.
- Screenshots are in `../output/playwright/overview-desktop.png`, `overview-tablet.png`, `overview-mobile.png` and `reports-desktop.png`. They contain UI fixtures, not real sales figures.
