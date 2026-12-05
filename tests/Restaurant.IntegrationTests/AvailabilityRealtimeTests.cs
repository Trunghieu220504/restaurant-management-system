using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Restaurant.Api.Modules;
using Restaurant.Modules.Catalog.Contracts;
using Restaurant.Modules.Identity.Application.Authentication;
using Restaurant.Shared.Contracts;
using Xunit;

namespace Restaurant.IntegrationTests;

/// <summary>HIE-4.3: the host turns a stored availability event into a SignalR push for operations screens.</summary>
public sealed class AvailabilityRealtimeTests
{
    private static readonly Guid Day = Guid.NewGuid();
    private static readonly Guid Target = Guid.NewGuid();

    [Fact]
    public async Task Connected_operations_screen_receives_the_change_once_and_stops_after_losing_its_role()
    {
        var identity = new OperationsHubTests.IdentityStub();
        using var original = new ApiFactory();
        using var factory = original.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddSingleton<IIdentityAuthentication>(identity)));
        var token = factory.Services.GetRequiredService<IAccessTokenIssuer>().Issue(identity.UserId, identity.SessionId,
            ["Kitchen"], DateTime.UtcNow, DateTime.UtcNow.AddMinutes(5));
        var client = factory.Server.CreateWebSocketClient();
        client.ConfigureRequest = request => request.Headers.Authorization = "Bearer " + token;
        using var socket = await client.ConnectAsync(new Uri("ws://localhost/hubs/operations"), default);
        await OperationsHubTests.Send(socket, "{\"protocol\":\"json\",\"version\":1}");
        Assert.Equal("{}", await OperationsHubTests.Receive(socket));
        // SignalR answers the handshake before OnConnectedAsync registers the socket, so wait for the registration.
        var connections = factory.Services.GetRequiredService<OperationsConnections>();
        for (var attempt = 0; attempt < 100 && connections.Active.IsEmpty; attempt++) await Task.Delay(50);
        Assert.False(connections.Active.IsEmpty, "The socket was never registered by the hub.");

        await using var scope = factory.Services.CreateAsyncScope();
        var handler = ActivatorUtilities.CreateInstance<AvailabilityChangedHandler>(scope.ServiceProvider);
        Assert.Equal(CatalogEvents.AvailabilityChanged, handler.EventType);
        var message = Stored(soldOut: true);
        await handler.HandleAsync(message, default);

        using var received = JsonDocument.Parse(await OperationsHubTests.Receive(socket));
        Assert.Equal("AvailabilityChanged", received.RootElement.GetProperty("target").GetString());
        var push = received.RootElement.GetProperty("arguments")[0];
        Assert.Equal(message.EventId, push.GetProperty("eventId").GetGuid());
        Assert.Equal("AAAAAAAAAAE=", push.GetProperty("version").GetString());
        var payload = push.GetProperty("payload");
        Assert.Equal((Day, "ITEM", Target, true), (payload.GetProperty("businessDayId").GetGuid(),
            payload.GetProperty("kind").GetString(), payload.GetProperty("targetId").GetGuid(), payload.GetProperty("soldOut").GetBoolean()));

        // An Admin has no operational access: the socket must not receive anything after the role is revoked.
        identity.Roles = ["Admin"];
        await handler.HandleAsync(Stored(soldOut: false), default);
        await OperationsHubTests.Send(socket, "{\"type\":1,\"invocationId\":\"2\",\"target\":\"JoinStation\",\"arguments\":[\"BEP\"]}");
        using var completion = JsonDocument.Parse(await OperationsHubTests.Receive(socket));
        Assert.Equal(3, completion.RootElement.GetProperty("type").GetInt32());
        Assert.Equal("2", completion.RootElement.GetProperty("invocationId").GetString());
        socket.Abort();
    }

    [Fact]
    public async Task Handler_rejects_an_unknown_schema_so_the_dispatcher_retries_instead_of_dropping_it()
    {
        using var factory = new ApiFactory();
        await using var scope = factory.Services.CreateAsyncScope();
        var handler = ActivatorUtilities.CreateInstance<AvailabilityChangedHandler>(scope.ServiceProvider);
        await Assert.ThrowsAsync<InvalidOperationException>(() => handler.HandleAsync(Stored(soldOut: true) with { SchemaVersion = 2 }, default));
    }

    [Fact]
    public void Dispatcher_handler_is_registered_for_the_catalog_event()
    {
        using var factory = new ApiFactory();
        using var scope = factory.Services.CreateScope();
        Assert.Contains(scope.ServiceProvider.GetServices<IIntegrationEventHandler>(),
            handler => handler is AvailabilityChangedHandler && handler.EventType == CatalogEvents.AvailabilityChanged);
    }

    private static StoredIntegrationEvent Stored(bool soldOut) => new(Guid.NewGuid(), $"ITEM:{Target:N}:0000000000000001", 1,
        CatalogEvents.AvailabilityChanged, 1,
        IntegrationEventJson.SerializePayload(new AvailabilityChanged(Day, "ITEM", Target, soldOut, "AAAAAAAAAAE=")),
        DateTimeOffset.UtcNow, 1);
}
