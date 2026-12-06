using Microsoft.AspNetCore.SignalR;
using Restaurant.Modules.Fulfillment.Application;
using Restaurant.Modules.Fulfillment.Infrastructure.Messaging;
using Restaurant.Modules.Identity.Application.Authentication;
using Restaurant.Shared.Contracts;

namespace Restaurant.Api.Modules;

public sealed class IncidentDecidedHandler(
    IHubContext<OperationsHub> hub, OperationsConnections connections, IIdentityAuthentication identity, TimeProvider clock)
    : IIntegrationEventHandler
{
    public string EventType => IncidentEvents.Decided;
    public string Consumer => "operations.signalr";

    public async Task HandleAsync(StoredIntegrationEvent message, CancellationToken cancellationToken)
    {
        if (message.Type != EventType || message.SchemaVersion != 1)
            throw new InvalidOperationException("Unsupported incident decision event.");

        var decision = IntegrationEventJson.Read<IncidentDecided>(message).Payload;
        var stationGroup = OperationsConnections.Station(decision.Station);
        var recipients = new List<string>();
        foreach (var (id, connection) in connections.Active)
        {
            if (connection.ExpiresAt <= clock.GetUtcNow() ||
                !connection.Groups.ContainsKey(stationGroup) && !connection.Groups.ContainsKey(OperationsConnections.Serving)) continue;

            var account = await identity.ValidateSessionAsync(connection.UserId, connection.SessionId, cancellationToken);
            if (account is not null && OperationsAccess.CanReadStation(OperationsHub.Principal(account), decision.Station))
                recipients.Add(id);
        }

        if (recipients.Count > 0)
            await hub.Clients.Clients(recipients).SendAsync("IncidentDecided",
                new { message.EventId, message.OccurredAt, Payload = decision }, cancellationToken);
    }
}
