using Restaurant.Modules.Fulfillment.Application;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Shared.Contracts;

namespace Restaurant.Modules.Fulfillment.Infrastructure.Messaging;

public static class IncidentEvents
{
    public const string Decided = "fulfillment.incident_decided";

    internal static void StageDecision(FulfillmentDbContext db, IncidentDecided decision, DateTimeOffset now)
    {
        db.Set<OutboxEntry>().Add(new OutboxEntry
        {
            Id = Guid.NewGuid(),
            AggregateId = $"incident:{decision.IncidentId}",
            AggregateVersion = 1,
            Type = Decided,
            SchemaVersion = 1,
            Payload = IntegrationEventJson.SerializePayload(decision),
            OccurredAt = now.UtcDateTime,
            NextAttemptAt = now.UtcDateTime
        });
    }
}
