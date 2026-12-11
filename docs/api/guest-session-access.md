# Guest session access and ordering

## Session boundary

Staff who have `seating.sessions.manage` issue a shared invitation with `POST /api/seating/sessions/{id}/guest-access`. The UI encodes the table locator in the path and the join code in the URL fragment. The fragment is removed before exchange. Never log the URL fragment, request body, authorization header or cookies.

New shared invitations contain 32 random bytes and a version prefix. The server stores a domain-separated SHA-256 digest. A shared code can be exchanged repeatedly until revocation or session close, subject to the table locator and business day checks. Pre-upgrade single-use invitations keep their original ten-minute expiry and consumption rules. A printed public table locator on its own only opens the read-only menu.

- `POST /api/public/guest-access/exchange` accepts tableCode and joinCode. Browser requests send a fresh UUID in X-Guest-Client and receive a Secure HttpOnly SameSite=Strict cookie scoped to /api/public. Other clients receive an opaque four-hour grant and send it with the Guest authorization scheme. The UUID only selects a cookie.
- `GET /api/public/guest-access/session` validates the grant, returns the session and grant identifiers, expiry, table name, optional configured store name and submission capability. A transfer keeps the grant on the same session. Reopening a table creates a new session. Previous codes and grants cannot enter it.
- `GET /api/public/menu` remains public. A supplied guest credential must validate. The browser guest view includes the soldOut flag for active variants. Anonymous browsing excludes unavailable variants.

## Shared draft and history

The following routes use the prefix `/api/public/guest-access`. The server derives the table and session from the grant.

| Method and path | Contract |
| --- | --- |
| GET /cart | Current revision, items and total. A session without a draft starts with the zero UUID and no items. |
| PUT /cart | Send revision, id, menuItemId, variantId, optionIds, note and quantity. A null id adds portions. An existing id sets an absolute quantity or removes the line at zero. The server validates Catalog data and returns the new draft. |
| POST /batches | Submit the cartRevision and a UUID Idempotency-Key. The UI uses the current nonempty revision. The older lines request is mutually exclusive with cartRevision and never clears the shared draft. |
| GET /batches | All guest batches for the current session and business day, newest first. Includes ordered prices, options, notes, latest kitchen state and invoice payment summary when available. Rejected and cancelled portions contribute zero. |
| GET /batches/{id} | Legacy receipt for the issuing grant only. Other grants receive 404. |
| POST /batches/{id}/cancel | Legacy endpoint. Submitted batches are read-only to guests. The owner receives 409 and foreign batches return 404. |

All new submissions are limited to 30 portions and 10 of one dish across variants. A stale revision or changed price returns 409. The client may reapply an explicitly rejected additive change once after reading the new revision. Edits require review. A retry of an accepted request with the same grant and key returns its receipt without consuming a subsequent draft.

Grant failures return 401. The IP limits per minute are 10 exchanges, 240 reads, 180 cart writes and 30 submit or cancellation requests. Exchanges also use a table limiter. Back off on 429 according to Retry-After. Guest responses use no-store.

Apply the additive Sales migration `20261211000100_GuestCarts` before enabling the new client. See [workflow](../guest-qr-ordering/SESSION_WORKFLOW.md) and [test scope](../guest-qr-ordering/TEST_REPORT.md).
