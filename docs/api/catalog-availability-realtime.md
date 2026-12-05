# HIE-4.3: Sold-out flags in real time

Who sets a flag: `PUT /api/catalog/availability` (`catalog.availability.manage`) for an `ITEM`, `VARIANT`, `TOPPING` or `OPTION`
of the open business day. `GET /api/catalog/availability` returns every flag that is currently raised. Flags belong to one
business day and never carry over.

## Event

When a flag really changes (raised, or cleared after it was raised) Catalog stages `catalog.availability_changed` (schema 1)
in the **same transaction** as the flag, so the event exists if and only if the change commits. Setting the state a flag already
has, or clearing a flag that was never raised, stages nothing. Rejected requests (unknown target, wrong kind, day not open)
stage nothing.

Payload (`AvailabilityChanged` in `Restaurant.Modules.Catalog.Contracts`):
`{ businessDayId, kind, targetId, soldOut, version }`. `version` is the flag's SQL rowversion in base64; compare the decoded
eight-byte values as unsigned big-endian numbers, never as strings. The Outbox version column is an int, so the rowversion is part
of the aggregate key (`{kind}:{targetId}:{rowversionHex}`) and each real change is exactly one row.

## Realtime push

The Outbox dispatcher now also reads `catalog.Outbox`. `AvailabilityChangedHandler` sends `AvailabilityChanged`
`{eventId, occurredAt, version, payload}` on `/hubs/operations` to every connected socket whose account still has an operations
role (Staff, Manager, Kitchen, Bar). Account, session and role are checked again for each socket at send time; an Admin-only
or revoked socket receives nothing. There is no new group to join: connecting is enough.

Delivery is at least once. Deduplicate by `eventId`, and ignore a push whose `version` is not newer than the one already applied
for the same `targetId`. Offline or reconnecting clients reload `GET /api/catalog/availability` (no new snapshot endpoint).

## What a flag does and does not do

- **New orders:** Sales prices every new batch through `IMenuPricing`, which rejects a sold-out item, variant, topping or option
  (`catalog.item.sold_out`, `catalog.variant.sold_out`, `catalog.option.sold_out`). The anonymous and guest menu hide them.
- **Already confirmed portions:** a flag never changes an order, portion, ticket or invoice. When the kitchen finds that a confirmed
  dish cannot be made, it reports an incident on its ticket (`docs/api/fulfillment-incidents.md`); a manager then decides.

## Deployment

Apply the new Catalog migration `AddCatalogOutbox` (one new table `catalog.Outbox`, no change to existing data) before enabling
`Outbox__Enabled=true`; the dispatcher polls `catalog.Outbox` and logs an error each cycle until the table exists.
Rollback: stop the dispatcher or disable `Outbox__Enabled`; the migration can be reverted with `Down`, which only drops the table.
Keep one API instance until a shared SignalR backplane exists (same limit as `fulfillment-realtime.md`).

Frontend integration (staff, kitchen, bar and QR screens) remains the frontend owners' work.
