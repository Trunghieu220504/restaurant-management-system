# Four Role Workspaces

Implemented on `feature/ui-white-green-overview`, initially based on `5c9d98f` and rebased onto fetched `origin/develop` at `03fcc95` before publication. The original checkout and its local changes were preserved.

## Design Mapping

Reference: the user-supplied `restaurant-os-3-2-roles.html`. Its markup and scripts were treated as prototype design data. Production uses the existing React components, API contracts and permissions.

White is the default canvas, with green primary actions and summary surfaces. Dark appearance and motion preferences are saved locally for all roles. OS reduced motion takes precedence. Shared navigation uses native React View Transitions; station tickets share a transition when their actual status changes. Drawers retain keyboard focus and return it to the initiating control.

| Role | Main workspace | Supporting workflows |
| --- | --- | --- |
| Manager | Revenue, orders, occupied tables, real net collected and weekly chart | Day operations, order directory, menu, inventory, exception approvals and report charts |
| Staff | Tables grouped by area, real ready-dish preview and quick actions | Create orders, confirm batches, serve portions and enter stock counts according to permissions |
| Kitchen | `/kitchen`, BEP tickets in New / In Progress / Ready columns | Focus mode, ticket-specific incidents, station availability and stock counts |
| Bar | `/bar`, BAR tickets in New / In Progress / Ready columns | Focus mode, ticket-specific incidents, station availability and stock counts |

On smaller screens, station status buttons select the visible column. Desktop shows all three columns, and focus mode expands the usable board. Kitchen and Bar processing screens do not offer delivery or financial controls. The legacy Bar `/kitchen` entry remains compatible.

The desktop navigation collapse control added in PR #203 is retained, with expanded navigation as the default for the new reference layout. Unrelated guest-menu, date-field and current-day KPI changes from develop are preserved.

## Data and Commands

- Financial figures retain existing Manager and reporting guards. No customer count, reservations, growth figures or artificial sales data were added.
- Fulfillment still uses server snapshots, SignalR recovery, version fences and request keys. Successful responses move tickets; disconnected processing commands remain disabled.
- Availability uses the existing business-day PUT command. Each station sees its own active items and assigned option groups. Closed days, failed reads, menu refreshes and pending writes disable changes.
- Incident drawers use the existing reporting and approval panel. Selected tickets are prefilled, without bypassing candidate validation.
- Exception links open existing inventory, billing and refund flows. Backend authorization and database schema were not changed.

## Verification

- Production build and TypeScript passed; 107 unit tests passed.
- ESLint: zero errors; two pre-existing warnings in the API generator and shared data table.
- The full web formatting check passed with repository EditorConfig settings. Generated Playwright CLI snapshots are excluded from formatting. `git diff --check` passed.
- Playwright production checks covered all four roles at 1440, 768, 390 and 320px, plus dark appearance at 1440/390px. No horizontal overflow or page exceptions.
- Verified theme persistence, motion preferences, mobile menu focus, incident selection and focus restoration, start/ready/deliver command bodies, station isolation, availability commands, closed-day disabling, stock-count access, empty/error states and staff report restrictions.
- Report charts passed period filtering, tooltip, signed profit, 60/40 receipts, zero receipts, empty/error data and responsive checks.
- After rebasing onto `03fcc95`: build with refresh enabled, 107 unit tests, full formatting, lint and API client sync passed. The full production browser run passed 105/106 cases; the remaining report case passed separately after its fixture and resize timing were corrected. No application code changed between those successful runs.

Browser data was intercepted for UI validation. These checks do not prove SQL or real API/SignalR integration. The initial local build had session refresh disabled; the post-rebase production build uses `NEXT_PUBLIC_IDENTITY_REFRESH_ENABLED=true`, matching Web CI. Publication targets `develop` without merging or deploying.

## Review Artifacts

- Preview: `http://127.0.0.1:3201/login`
- [Manager, light](reviews/assets/four-role-workspaces/manager-light.png)
- [Staff, light](reviews/assets/four-role-workspaces/staff-light.png)
- [Kitchen, light](reviews/assets/four-role-workspaces/kitchen-light.png)
- [Bar, dark](reviews/assets/four-role-workspaces/bar-dark.png)
- [Report charts](reviews/assets/four-role-workspaces/report-charts.png)
- Scripts: `../../output/playwright/role-workspaces-check.js` and `report-charts-check.js`.

Before deployment, validate the same role permissions and write workflows against a running backend with real restaurant data.
