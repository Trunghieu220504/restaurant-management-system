using Restaurant.Shared.Contracts;

namespace Restaurant.Api.Modules;

/// <summary>
/// Consumes an event no module needs to react to. The Outbox dispatcher treats a message without any handler as a failure
/// (retry, then park), so an event that is published for future consumers must still be acknowledged explicitly. Use this only
/// after checking that no module has state to update; a module that does needs a real handler.
/// </summary>
public sealed class AcknowledgedEventHandler(string eventType) : IIntegrationEventHandler
{
    public const string ConsumerName = "host.acknowledged";

    public string EventType { get; } = !string.IsNullOrWhiteSpace(eventType)
        ? eventType : throw new ArgumentException("An event type is required.", nameof(eventType));

    public string Consumer => ConsumerName;

    public Task HandleAsync(StoredIntegrationEvent message, CancellationToken cancellationToken) => Task.CompletedTask;
}
