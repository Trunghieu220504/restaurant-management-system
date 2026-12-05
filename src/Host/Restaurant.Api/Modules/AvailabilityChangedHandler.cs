using Microsoft.AspNetCore.SignalR;
using Restaurant.Modules.Catalog.Contracts;
using Restaurant.Modules.Fulfillment.Application;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Identity.Application.Authentication;
using Restaurant.Shared.Contracts;

namespace Restaurant.Api.Modules;

/// <summary>What clients receive as <c>AvailabilityChanged</c>; <c>Version</c> is the flag rowversion (see the contract).</summary>
public sealed record AvailabilityPush(Guid EventId, DateTimeOffset OccurredAt, string Version, AvailabilityChanged Payload);

/// <summary>
/// Pushes a sold-out change to every connected operations screen (service, kitchen, bar) so it stops offering the item
/// at once. The menu itself is not carried here: clients that missed an event reload <c>GET /api/catalog/availability</c>.
/// </summary>
public sealed class AvailabilityChangedHandler(
    IHubContext<OperationsHub> hub, OperationsConnections connections, IIdentityAuthentication identity, TimeProvider clock)
    : IIntegrationEventHandler
{
    public string EventType => CatalogEvents.AvailabilityChanged;
    public string Consumer => "operations.signalr";

    public async Task HandleAsync(StoredIntegrationEvent message, CancellationToken cancellationToken)
    {
        if (message.Type != EventType || message.SchemaVersion != 1)
            throw new InvalidOperationException("Unsupported availability event.");
        var change = IntegrationEventJson.Read<AvailabilityChanged>(message).Payload;
        var recipients = new List<string>();
        foreach (var (id, connection) in connections.Active)
        {
            if (connection.ExpiresAt <= clock.GetUtcNow()) continue;
            // A socket stops receiving as soon as its account/session is revoked or it loses every operations role.
            var account = await identity.ValidateSessionAsync(connection.UserId, connection.SessionId, cancellationToken);
            if (account is null) continue;
            var user = OperationsHub.Principal(account);
            if (Stations.All.Any(station => OperationsAccess.CanReadStation(user, station))) recipients.Add(id);
        }
        if (recipients.Count == 0) return;
        await hub.Clients.Clients(recipients).SendAsync("AvailabilityChanged",
            new AvailabilityPush(message.EventId, message.OccurredAt, change.Version, change), cancellationToken);
    }
}
