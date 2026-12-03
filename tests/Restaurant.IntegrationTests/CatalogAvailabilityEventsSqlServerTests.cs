using System.Buffers.Binary;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Restaurant.Api.Modules;
using Restaurant.Modules.Catalog.Application;
using Restaurant.Modules.Catalog.Contracts;
using Restaurant.Modules.Catalog.Domain;
using Restaurant.Modules.Catalog.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Domain;
using Restaurant.Modules.SalesDay.Infrastructure.Persistence;
using Restaurant.Shared.Contracts;
using Restaurant.Shared.SqlServer;
using Xunit;

namespace Restaurant.IntegrationTests;

/// <summary>HIE-4.3: a sold-out flag change is published through the Catalog Outbox, once per real change.</summary>
public sealed class CatalogAvailabilityEventsSqlServerTests : IAsyncLifetime
{
    private ServiceProvider services = null!;
    private readonly string database = "RestaurantCatalogEvents_" + Guid.NewGuid().ToString("N");
    private readonly Guid day = Guid.NewGuid();
    private readonly Guid actor = Guid.NewGuid();

    public async Task InitializeAsync()
    {
        var supplied = Environment.GetEnvironmentVariable("IDENTITY_TEST_SQLSERVER");
        if (string.IsNullOrWhiteSpace(supplied)) return;
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Restaurant"] = new SqlConnectionStringBuilder(supplied) { InitialCatalog = database }.ConnectionString
        }).Build();
        services = new ServiceCollection().AddSingleton<IConfiguration>(config).AddLogging().AddRestaurantModules().BuildServiceProvider();
        await using var scope = services.CreateAsyncScope();
        var days = scope.ServiceProvider.GetRequiredService<SalesDayDbContext>();
        await days.Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<CatalogDbContext>().Database.MigrateAsync();
        days.Add(new BusinessDay { Id = day, BusinessDate = new(2026, 11, 30), OpenedBy = actor, OpenedAt = DateTimeOffset.UtcNow, RequestKey = Guid.NewGuid() });
        await days.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        if (services is null) return;
        await using (var scope = services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<CatalogDbContext>();
            Assert.Equal(database, db.Database.GetDbConnection().Database);
            await db.Database.EnsureDeletedAsync();
        }
        await services.DisposeAsync();
    }

    [SqlServerFact]
    public async Task Each_real_flip_of_item_variant_topping_and_option_stages_one_event_and_nothing_else_does()
    {
        var (item, variant, topping, option) = await CreateMenuAsync();
        var targets = new[] { ("ITEM", item), ("VARIANT", variant), ("TOPPING", topping), ("OPTION", option) };
        await using var scope = services.CreateAsyncScope();
        var availability = scope.ServiceProvider.GetRequiredService<IMenuAvailability>();
        var db = scope.ServiceProvider.GetRequiredService<CatalogDbContext>();
        var expected = 0;
        foreach (var (kind, target) in targets)
        {
            // Clearing a flag that was never raised changes nothing, so it announces nothing.
            Assert.Null(await availability.SetAsync(new(day, kind, target, false), actor, default));
            Assert.Equal(expected, await CountEventsAsync(db));

            Assert.Null(await availability.SetAsync(new(day, kind, target, true), actor, default));
            var sold = await LastEventAsync(db);
            Assert.Equal(++expected, await CountEventsAsync(db));
            Assert.Equal((day, kind, target, true), (sold.BusinessDayId, sold.Kind, sold.TargetId, sold.SoldOut));

            // Repeating the current state is not a change.
            Assert.Null(await availability.SetAsync(new(day, kind, target, true), actor, default));
            Assert.Equal(expected, await CountEventsAsync(db));

            Assert.Null(await availability.SetAsync(new(day, kind, target, false), actor, default));
            var restored = await LastEventAsync(db);
            Assert.Equal(++expected, await CountEventsAsync(db));
            Assert.False(restored.SoldOut);
            Assert.True(Rowversion(restored) > Rowversion(sold), "A later change of the same flag carries a larger version.");
        }

        // Rejected requests leave no event behind.
        Assert.Equal("catalog.target.not_found", await availability.SetAsync(new(day, "TOPPING", option, true), actor, default));
        Assert.Equal("catalog.target.not_found", await availability.SetAsync(new(day, "ITEM", Guid.NewGuid(), true), actor, default));
        Assert.Equal("catalog.input.invalid", await availability.SetAsync(new(day, "DRINK", item, true), actor, default));
        Assert.Equal(expected, await CountEventsAsync(db));

        // Nothing can be announced for a day that is no longer open.
        var days = scope.ServiceProvider.GetRequiredService<SalesDayDbContext>();
        await days.Days.ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, "DA_CHOT").SetProperty(x => x.ActiveSlot, (int?)null));
        Assert.Equal("salesday.day.not_open", await availability.SetAsync(new(day, "ITEM", item, true), actor, default));
        Assert.Equal(expected, await CountEventsAsync(db));
    }

    [SqlServerFact]
    public async Task Replaying_a_flag_keeps_the_actor_and_version_of_the_real_change()
    {
        var (item, variant, topping, option) = await CreateMenuAsync();
        await using var scope = services.CreateAsyncScope();
        var availability = scope.ServiceProvider.GetRequiredService<IMenuAvailability>();
        var db = scope.ServiceProvider.GetRequiredService<CatalogDbContext>();
        var retryActor = Guid.NewGuid();
        var targets = new[] { ("ITEM", item), ("VARIANT", variant), ("TOPPING", topping), ("OPTION", option) };
        foreach (var (kind, target) in targets)
            Assert.Null(await availability.SetAsync(new(day, kind, target, false), retryActor, default));
        Assert.Equal(0, await db.Set<HetMon>().CountAsync());
        Assert.Equal(0, await db.Set<HetBienThe>().CountAsync());
        Assert.Equal(0, await db.Set<HetTuyChon>().CountAsync());

        foreach (var (kind, target) in targets)
        {
            Assert.Null(await availability.SetAsync(new(day, kind, target, true), actor, default));
            Assert.Null(await availability.SetAsync(new(day, kind, target, true), retryActor, default));
        }
        var itemFlag = await db.Set<HetMon>().AsNoTracking().SingleAsync();
        var variantFlag = await db.Set<HetBienThe>().AsNoTracking().SingleAsync();
        var choiceFlags = await db.Set<HetTuyChon>().AsNoTracking().ToListAsync();
        Assert.Equal(actor, itemFlag.NguoiCapNhatId);
        Assert.Equal(actor, variantFlag.NguoiCapNhatId);
        Assert.All(choiceFlags, flag => Assert.Equal(actor, flag.NguoiCapNhatId));
        Assert.Equal(4, await CountEventsAsync(db));
        var last = await LastEventAsync(db);
        Assert.Equal(Rowversion(last), BinaryPrimitives.ReadUInt64BigEndian(choiceFlags.Single(flag => flag.TuyChonId == option).Version));
    }

    [SqlServerFact]
    public async Task Concurrent_identical_changes_announce_the_flip_only_once()
    {
        var (item, _, _, _) = await CreateMenuAsync();
        var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(async _ =>
        {
            await using var scope = services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<IMenuAvailability>()
                .SetAsync(new(day, "ITEM", item, true), actor, default);
        }));
        // Under heavy contention SQL Server may pick a deadlock victim; it must report a retryable conflict, never a half change.
        Assert.All(results, error => Assert.True(error is null || error == CatalogErrors.ConcurrencyConflict));
        Assert.Contains(results, error => error is null);
        await using var check = services.CreateAsyncScope();
        var db = check.ServiceProvider.GetRequiredService<CatalogDbContext>();
        Assert.Equal(1, await CountEventsAsync(db));
    }

    [SqlServerFact]
    public async Task Staged_events_are_delivered_by_the_shared_dispatcher_in_the_catalog_schema()
    {
        var (item, _, _, _) = await CreateMenuAsync();
        await using var scope = services.CreateAsyncScope();
        var availability = scope.ServiceProvider.GetRequiredService<IMenuAvailability>();
        Assert.Null(await availability.SetAsync(new(day, "ITEM", item, true), actor, default));
        Assert.Null(await availability.SetAsync(new(day, "ITEM", item, false), actor, default));

        var delivered = new List<StoredIntegrationEvent>();
        var connectionString = scope.ServiceProvider.GetRequiredService<IConfiguration>().GetConnectionString("Restaurant");
        var dispatcher = new OutboxDispatcher(async ct =>
        {
            var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(ct);
            return connection;
        }, "catalog", (message, _) =>
        {
            delivered.Add(new StoredIntegrationEvent(message.EventId, message.AggregateId, message.AggregateVersion,
                message.Type, message.SchemaVersion, message.Payload, message.OccurredAt, message.Attempts));
            return Task.CompletedTask;
        }, new OutboxDispatcherOptions(), TimeProvider.System);

        Assert.Equal(2, await dispatcher.RunOnceAsync(default));
        Assert.Equal(0, await dispatcher.RunOnceAsync(default));
        Assert.All(delivered, message =>
        {
            Assert.Equal(CatalogEvents.AvailabilityChanged, message.Type);
            Assert.Equal(1, message.SchemaVersion);
            Assert.Equal(item, IntegrationEventJson.Read<AvailabilityChanged>(message).Payload.TargetId);
        });
        Assert.Equal([true, false], delivered.OrderBy(x => x.OccurredAt)
            .Select(x => IntegrationEventJson.Read<AvailabilityChanged>(x).Payload.SoldOut));
    }

    private async Task<(Guid Item, Guid Variant, Guid Topping, Guid Option)> CreateMenuAsync()
    {
        await using var scope = services.CreateAsyncScope();
        var catalog = scope.ServiceProvider.GetRequiredService<ICatalogMenu>();
        var group = (await catalog.CreateGroupAsync(new("Trà", 1), default)).Value!;
        var item = (await catalog.CreateItemAsync(new(group.Id, "TRA", "Trà", "BAR", new("STD", "Ly", 10000)), default)).Value!;
        var choices = new List<Guid>();
        foreach (var kind in new[] { "TOPPING", "TUY_CHON" })
        {
            var optionGroup = (await catalog.CreateOptionGroupAsync(new(kind, kind), default)).Value!;
            choices.Add((await catalog.CreateOptionAsync(optionGroup.Id, new("Thêm", 2000), default)).Value!.Id);
        }
        return (item.Id, item.Variants.Single().Id, choices[0], choices[1]);
    }

    private static Task<int> CountEventsAsync(CatalogDbContext db) =>
        db.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM catalog.Outbox").SingleAsync();

    private static async Task<AvailabilityChanged> LastEventAsync(CatalogDbContext db)
    {
        var payload = await db.Database.SqlQueryRaw<string>(
            "SELECT TOP 1 Payload AS [Value] FROM catalog.Outbox ORDER BY OccurredAt DESC").SingleAsync();
        return JsonSerializer.Deserialize<AvailabilityChanged>(payload, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
    }

    private static ulong Rowversion(AvailabilityChanged change) => BinaryPrimitives.ReadUInt64BigEndian(Convert.FromBase64String(change.Version));
}
