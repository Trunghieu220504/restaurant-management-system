using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Restaurant.Api.Modules;
using Restaurant.Modules.Fulfillment.Application;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Fulfillment.Infrastructure.Messaging;
using Restaurant.Modules.Identity.Application.Authentication;
using Restaurant.Shared.Contracts;
using Xunit;

namespace Restaurant.IntegrationTests;

public sealed class IncidentDecisionRealtimeTests
{
    [Theory]
    [InlineData("Kitchen", Stations.Kitchen, true)]
    [InlineData("Kitchen", Stations.Bar, false)]
    [InlineData("Bar", Stations.Bar, true)]
    [InlineData("Bar", Stations.Kitchen, false)]
    [InlineData("Staff", Stations.Kitchen, true)]
    [InlineData("Manager", Stations.Bar, true)]
    public async Task Decision_reaches_the_ticket_station_and_serving_roles(string role, string station, bool receives)
    {
        var identity = new OperationsHubTests.IdentityStub { Roles = [role] };
        using var original = new ApiFactory();
        using var factory = original.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddSingleton<IIdentityAuthentication>(identity)));
        var now = DateTime.UtcNow;
        var token = factory.Services.GetRequiredService<IAccessTokenIssuer>()
            .Issue(identity.UserId, identity.SessionId, [role], now, now.AddMinutes(5));
        var client = factory.Server.CreateWebSocketClient();
        client.ConfigureRequest = request => request.Headers.Authorization = "Bearer " + token;
        using var socket = await client.ConnectAsync(new Uri("ws://localhost/hubs/operations"), default);
        await OperationsHubTests.Send(socket, """{"protocol":"json","version":1}""");
        Assert.Equal("{}", await OperationsHubTests.Receive(socket));

        var ownStation = role == "Bar" ? Stations.Bar : Stations.Kitchen;
        await OperationsHubTests.Send(socket, $$"""{"type":1,"invocationId":"ready","target":"JoinStation","arguments":["{{ownStation}}"]}""");
        Assert.DoesNotContain("error", await OperationsHubTests.Receive(socket));

        await using var scope = factory.Services.CreateAsyncScope();
        var handler = Assert.Single(scope.ServiceProvider.GetServices<IIntegrationEventHandler>(),
            item => item.EventType == IncidentEvents.Decided);
        var decision = new IncidentDecided(3, 59, station, IncidentDecision.Remake, "Prepare again", 60);
        var message = new StoredIntegrationEvent(Guid.NewGuid(), "incident:3", 1, handler.EventType, 1,
            IntegrationEventJson.SerializePayload(decision), now, 1);
        await handler.HandleAsync(message, default);

        if (receives)
        {
            using var received = JsonDocument.Parse(await OperationsHubTests.Receive(socket));
            Assert.Equal("IncidentDecided", received.RootElement.GetProperty("target").GetString());
            var push = received.RootElement.GetProperty("arguments")[0];
            Assert.Equal(message.EventId, push.GetProperty("eventId").GetGuid());
            Assert.Equal(60, push.GetProperty("payload").GetProperty("remakeTicketId").GetInt64());
            identity.Roles = ["Admin"];
            await handler.HandleAsync(message with { EventId = Guid.NewGuid() }, default);
        }

        await OperationsHubTests.Send(socket, $$"""{"type":1,"invocationId":"finished","target":"JoinStation","arguments":["{{ownStation}}"]}""");
        using var completion = JsonDocument.Parse(await OperationsHubTests.Receive(socket));
        Assert.Equal("finished", completion.RootElement.GetProperty("invocationId").GetString());
        socket.Abort();
    }
}
