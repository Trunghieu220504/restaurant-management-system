using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Restaurant.Api.Modules;
using Restaurant.Modules.Audit.Infrastructure.Persistence;
using Restaurant.Modules.Billing.Infrastructure.Persistence;
using Restaurant.Modules.Catalog.Contracts;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Contracts;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Domain;
using Restaurant.Modules.SalesDay.Infrastructure.Persistence;
using Restaurant.Modules.Seating.Infrastructure.Persistence;
using Restaurant.Shared.Contracts;
using Xunit;

namespace Restaurant.IntegrationTests;

/// <summary>
/// A portion cancelled in Sales must leave the kitchen/bar queue, and every event the Outbox publishes must have a consumer
/// (the dispatcher fails and parks a message without one).
/// </summary>
public sealed class PortionCancelledSqlServerTests : IAsyncLifetime
{
    private const string CancelledEvent = "sales.portion.cancelled";
    private readonly string database = "RestaurantPortionCancelTest_" + Guid.NewGuid().ToString("N");
    private readonly Guid actor = Guid.NewGuid();
    private readonly Guid day = Guid.NewGuid();
    private ServiceProvider? services;
    private ServiceCollection? registered;

    public async Task InitializeAsync()
    {
        var supplied = Environment.GetEnvironmentVariable("IDENTITY_TEST_SQLSERVER");
        if (string.IsNullOrWhiteSpace(supplied)) return;
        var connection = new SqlConnectionStringBuilder(supplied) { InitialCatalog = database }.ConnectionString;
        var registrations = new ServiceCollection();
        registered = registrations;
        registrations.AddSingleton<IConfiguration>(new ConfigurationBuilder().AddInMemoryCollection(
            new Dictionary<string, string?> { ["ConnectionStrings:Restaurant"] = connection }).Build());
        registrations.AddLogging().AddRestaurantModules();
        registrations.AddSingleton<IMenuPricing>(new NoPricing());
        services = registrations.BuildServiceProvider();
        await using var scope = services.CreateAsyncScope();
        var days = scope.ServiceProvider.GetRequiredService<SalesDayDbContext>();
        await days.Database.MigrateAsync();
        await BusinessAuditTestSupport.MigrateAsync(connection);
        await scope.ServiceProvider.GetRequiredService<SalesDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<BillingDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<SeatingDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<FulfillmentDbContext>().Database.MigrateAsync();
        days.Days.Add(new BusinessDay
        {
            Id = day,
            BusinessDate = new(2026, 12, 5),
            OpenedAt = DateTimeOffset.UtcNow,
            OpenedBy = actor,
            RequestKey = Guid.NewGuid()
        });
        await days.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        if (services is null) return;
        await using (var scope = services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SalesDbContext>();
            if (db.Database.GetDbConnection().Database != database ||
                !database.StartsWith("RestaurantPortionCancelTest_", StringComparison.Ordinal))
                throw new InvalidOperationException();
            SqlConnection.ClearAllPools();
            await db.Database.EnsureDeletedAsync();
        }
        await services.DisposeAsync();
    }

    [SqlServerFact]
    public async Task Cancelling_a_portion_cancels_its_open_tickets_and_keeps_served_history()
    {
        var cases = new[] { TicketStatus.New, TicketStatus.InProgress, TicketStatus.Ready, TicketStatus.Served };
        foreach (var status in cases)
        {
            var portionId = await PersistPortionAsync("T" + status);
            var ticketId = await PersistTicketAsync(portionId, status);

            await HandleAsync(Cancelled(portionId));

            await using var read = Fulfillment();
            var ticket = await read.Tickets.AsNoTracking().SingleAsync(x => x.Id == ticketId);
            Assert.Equal(status == TicketStatus.Served ? TicketStatus.Served : TicketStatus.Cancelled, ticket.TrangThai);
        }
    }

    [SqlServerFact]
    public async Task Cancelling_a_portion_publishes_the_ticket_change_and_audits_it_once_even_when_redelivered()
    {
        var portionId = await PersistPortionAsync("AUDIT");
        var ticketId = await PersistTicketAsync(portionId, TicketStatus.InProgress);
        var message = Cancelled(portionId);

        await HandleAsync(message);
        await HandleAsync(message);

        await using var read = Fulfillment();
        var changed = await read.Database.SqlQueryRaw<string>(
            "SELECT Payload AS [Value] FROM fulfillment.Outbox WHERE Type='fulfillment.ticket_changed' AND AggregateId LIKE {0}",
            $"ticket:{ticketId}:%").ToArrayAsync();
        var single = Assert.Single(changed);
        Assert.Contains(TicketStatus.Cancelled, single);
        Assert.Equal(1, await read.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM fulfillment.Inbox").SingleAsync());
        await using var audit = new AuditDbContext(new DbContextOptionsBuilder<AuditDbContext>().UseSqlServer(
            services!.GetRequiredService<IConfiguration>().GetConnectionString("Restaurant"),
            sql => sql.MigrationsHistoryTable("__EFMigrationsHistory", "audit")).Options);
        var row = Assert.Single(await audit.Entries.AsNoTracking().Where(x => x.Action == "fulfillment.ticket.cancelled").ToArrayAsync());
        Assert.Equal(ticketId.ToString(), row.EntityId);
        Assert.Equal(actor, row.ActorId);
        Assert.Equal(day, row.BusinessDayId);
        Assert.Equal("Khách đổi ý", row.Reason);
    }

    [SqlServerFact]
    public async Task Cancelling_a_remade_portion_cancels_only_the_live_attempt_and_rejects_its_waiting_incident()
    {
        var portionId = await PersistPortionAsync("REMAKE");
        await using var db = Fulfillment();
        var first = PhieuCheBien.CreateInitial(portionId, Restaurant.Modules.Fulfillment.Domain.Stations.Kitchen, DateTime.UtcNow).Value!;
        db.Tickets.Add(first);
        await db.SaveChangesAsync();
        var spoiled = SuCoMon.Report(first.Id, "Burnt", actor, Guid.NewGuid(), DateTime.UtcNow).Value!;
        db.Incidents.Add(spoiled);
        await db.SaveChangesAsync();
        Assert.True(spoiled.Decide(IncidentDecision.Remake, "Remake it", actor, DateTime.UtcNow).Succeeded);
        var remake = first.ResolveIncident(spoiled, actor, DateTime.UtcNow).Value!;
        db.Tickets.Add(remake);
        await db.SaveChangesAsync();
        Assert.True(remake.Start(actor, DateTime.UtcNow).Succeeded);
        var waiting = SuCoMon.Report(remake.Id, "Wrong dish again", actor, Guid.NewGuid(), DateTime.UtcNow).Value!;
        db.Incidents.Add(waiting);
        await db.SaveChangesAsync();

        await HandleAsync(Cancelled(portionId));

        await using var read = Fulfillment();
        Assert.Equal(TicketStatus.Failed, (await read.Tickets.AsNoTracking().SingleAsync(x => x.Id == first.Id)).TrangThai);
        Assert.Equal(TicketStatus.Cancelled, (await read.Tickets.AsNoTracking().SingleAsync(x => x.Id == remake.Id)).TrangThai);
        var closed = await read.Incidents.AsNoTracking().SingleAsync(x => x.Id == waiting.Id);
        Assert.Equal(IncidentStatus.Rejected, closed.TrangThai);
        Assert.Equal(actor, closed.NguoiDuyetId);
        Assert.Equal(IncidentStatus.Approved, (await read.Incidents.AsNoTracking().SingleAsync(x => x.Id == spoiled.Id)).TrangThai);
    }

    [SqlServerFact]
    public async Task A_portion_without_a_ticket_is_acknowledged_without_creating_one()
    {
        var portionId = await PersistPortionAsync("NOTICKET");

        await HandleAsync(Cancelled(portionId));

        await using var read = Fulfillment();
        Assert.Empty(await read.Tickets.AsNoTracking().Where(x => x.ChiTietDonId == portionId).ToArrayAsync());
        Assert.Equal(1, await read.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM fulfillment.Inbox").SingleAsync());
    }

    [SqlServerFact]
    public async Task The_event_written_by_the_sales_command_is_understood_by_the_handler()
    {
        var portionId = await PersistPortionAsync("CONTRACT");
        var ticketId = await PersistTicketAsync(portionId, TicketStatus.New);
        await using var scope = services!.CreateAsyncScope();
        var sales = scope.ServiceProvider.GetRequiredService<SalesDbContext>();
        var portion = await sales.Portions.AsNoTracking().SingleAsync(x => x.Id == portionId);

        var error = await scope.ServiceProvider.GetRequiredService<IStaffPortions>().ChangeAsync(portionId,
            new(Convert.ToBase64String(portion.Version), null, "Khách đổi ý"), true, actor, default);

        Assert.Null(error);
        var payload = await sales.Database.SqlQueryRaw<string>(
            "SELECT Payload AS [Value] FROM sales.Outbox WHERE Type={0}", CancelledEvent).SingleAsync();
        await HandleAsync(new StoredIntegrationEvent(Guid.NewGuid(), "order:contract", 1, CancelledEvent, 1, payload, DateTimeOffset.UtcNow, 1));
        await using var read = Fulfillment();
        Assert.Equal(TicketStatus.Cancelled, (await read.Tickets.AsNoTracking().SingleAsync(x => x.Id == ticketId)).TrangThai);
    }

    [SqlServerFact]
    public async Task A_malformed_or_unsupported_message_fails_instead_of_being_dropped()
    {
        var portionId = await PersistPortionAsync("BAD");
        var payload = IntegrationEventJson.SerializePayload(new PortionChanged(portionId, 1, Guid.Empty, day, "x"));

        await Assert.ThrowsAsync<InvalidOperationException>(() => HandleAsync(
            new StoredIntegrationEvent(Guid.NewGuid(), "order:1", 1, CancelledEvent, 1, payload, DateTimeOffset.UtcNow, 1)));
        await Assert.ThrowsAsync<InvalidOperationException>(() => HandleAsync(
            new StoredIntegrationEvent(Guid.NewGuid(), "order:1", 1, CancelledEvent, 2, payload, DateTimeOffset.UtcNow, 1)));
    }

    [Fact]
    public void Every_event_a_module_outbox_publishes_has_a_registered_handler()
    {
        using var factory = new ApiFactory();
        using var scope = factory.Services.CreateScope();
        var types = scope.ServiceProvider.GetServices<IIntegrationEventHandler>().Select(x => x.EventType).ToArray();

        string[] published =
        [
            "sales.batch_confirmed", CancelledEvent, "sales.portion.edited", "salesday.day.closed",
            "fulfillment.ticket_changed", CatalogEvents.AvailabilityChanged
        ];
        Assert.All(published, type => Assert.Contains(type, types));
        Assert.Equal(types.Length, types.Distinct().Count());
    }

    [Fact]
    public async Task The_acknowledging_handler_completes_without_side_effects_and_needs_an_event_type()
    {
        var handler = new AcknowledgedEventHandler("salesday.day.closed");

        await handler.HandleAsync(new StoredIntegrationEvent(Guid.NewGuid(), "day:1", 1, "salesday.day.closed", 1, "{}", DateTimeOffset.UtcNow, 1), default);

        Assert.Equal("salesday.day.closed", handler.EventType);
        Assert.Throws<ArgumentException>(() => new AcknowledgedEventHandler(" "));
    }

    /// <summary>Builds the registered handler for the message type; only that one, so unrelated host handlers need no setup.</summary>
    private async Task HandleAsync(StoredIntegrationEvent message)
    {
        await using var scope = services!.CreateAsyncScope();
        var handlerType = registered!
            .Where(x => x.ServiceType == typeof(IIntegrationEventHandler) && x.ImplementationType is not null)
            .Select(x => x.ImplementationType!)
            .Single(x => x.Name == "PortionCancelledHandler");
        var handler = (IIntegrationEventHandler)ActivatorUtilities.CreateInstance(scope.ServiceProvider, handlerType);
        Assert.Equal(message.Type, handler.EventType);
        await handler.HandleAsync(message, default);
    }

    private StoredIntegrationEvent Cancelled(long portionId) => new(Guid.NewGuid(), "order:1", 1, CancelledEvent, 1,
        IntegrationEventJson.SerializePayload(new PortionChanged(portionId, 1, actor, day, "Khách đổi ý")), DateTimeOffset.UtcNow, 1);

    private async Task<long> PersistPortionAsync(string code)
    {
        await using var sales = new SalesDbContext(new DbContextOptionsBuilder<SalesDbContext>().UseSqlServer(
            services!.GetRequiredService<IConfiguration>().GetConnectionString("Restaurant"),
            sql => sql.MigrationsHistoryTable("__EFMigrationsHistory", "sales")).Options);
        var order = DonHang.Create(code, OrderTypes.Takeaway, day, null, null, null, actor, DateTime.UtcNow).Value!;
        order.AddBatch(BatchSource.Staff, null, actor, Guid.NewGuid(),
            [new NewPortion(Guid.NewGuid(), Guid.NewGuid(), "Soup", "Bowl", 50000, "BEP", null)], DateTime.UtcNow);
        sales.Add(order);
        await sales.SaveChangesAsync();
        return order.Dots.Single().Portions.Single().Id;
    }

    private async Task<long> PersistTicketAsync(long portionId, string status)
    {
        await using var db = Fulfillment();
        var ticket = PhieuCheBien.CreateInitial(portionId, Restaurant.Modules.Fulfillment.Domain.Stations.Kitchen, DateTime.UtcNow).Value!;
        if (status != TicketStatus.New) Assert.True(ticket.Start(actor, DateTime.UtcNow).Succeeded);
        if (status is TicketStatus.Ready or TicketStatus.Served) Assert.True(ticket.MarkReady(actor, DateTime.UtcNow).Succeeded);
        if (status == TicketStatus.Served) Assert.True(ticket.Deliver(actor, DateTime.UtcNow).Succeeded);
        db.Tickets.Add(ticket);
        await db.SaveChangesAsync();
        return ticket.Id;
    }

    private FulfillmentDbContext Fulfillment() => new(new DbContextOptionsBuilder<FulfillmentDbContext>().UseSqlServer(
        services!.GetRequiredService<IConfiguration>().GetConnectionString("Restaurant"),
        sql => sql.MigrationsHistoryTable("__EFMigrationsHistory", "fulfillment")).Options);

    private sealed class NoPricing : IMenuPricing
    {
        public Task<MenuPricingResult> PriceAsync(MenuPricingRequest request, CancellationToken ct) =>
            throw new NotSupportedException();
    }
}
