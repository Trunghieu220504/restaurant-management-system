using Restaurant.Modules.Catalog.Application;
using Restaurant.Modules.Catalog.Contracts;
using Restaurant.Modules.Catalog.Infrastructure.Persistence;
using Restaurant.Shared.Contracts;

namespace Restaurant.Modules.Catalog.Infrastructure.Messaging;

internal static class AvailabilityEvents
{
    /// <summary>
    /// Stages <see cref="CatalogEvents.AvailabilityChanged"/> in the open transaction. Save the flag first to obtain its SQL
    /// rowversion, stage this row, then commit the same transaction: the event exists if and only if the flag change commits.
    /// </summary>
    public static void Stage(CatalogDbContext db, AvailabilityChange change, byte[] flagVersion, DateTimeOffset occurredAt)
    {
        if (db.Database.CurrentTransaction is null || flagVersion.Length != 8)
            throw new InvalidOperationException("A persisted flag and its active transaction are required.");
        var payload = new AvailabilityChanged(change.BusinessDayId, change.Kind, change.TargetId, change.SoldOut,
            Convert.ToBase64String(flagVersion));
        db.Set<OutboxEntry>().Add(new OutboxEntry
        {
            Id = Guid.NewGuid(),
            // The Outbox version column is an int and cannot hold a SQL bigint rowversion, so the rowversion goes into the
            // unique key instead. Each real change of a flag therefore stages exactly one event.
            AggregateId = $"{change.Kind}:{change.TargetId:N}:{Convert.ToHexString(flagVersion)}",
            AggregateVersion = 1,
            Type = CatalogEvents.AvailabilityChanged,
            SchemaVersion = 1,
            Payload = IntegrationEventJson.SerializePayload(payload),
            OccurredAt = occurredAt.UtcDateTime,
            NextAttemptAt = occurredAt.UtcDateTime
        });
    }
}
