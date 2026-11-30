using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Restaurant.Modules.Audit.Infrastructure.Persistence;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Modules.Inventory.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Infrastructure.Persistence;
using Xunit;

namespace Restaurant.IntegrationTests;

/// <summary>
/// HIE-6.2: the hot-query indexes of the data design (docs/superpowers/specs/2026-11-05-database-revised-design.md,
/// section 6) must stay in the EF model. A missing index would only show up as a slow query under load, so it is pinned here.
/// The model is built without opening a connection. See docs/hot-query-indexes.md for what each index serves.
/// </summary>
public sealed class HotQueryIndexTests
{
    private const string PendingOnly = "[ProcessedAt] IS NULL";

    [Fact]
    public void Sales_serves_batches_by_order_and_portions_by_batch()
    {
        var model = ModelOf<SalesDbContext>();
        Assert.Contains(IndexesOf(model, "sales", "DotGoiMon"), x => x.Columns.SequenceEqual(["DonHangId", "SoDot"]) && x.Unique);
        Assert.Contains(IndexesOf(model, "sales", "DotGoiMon"), x => x.Columns.SequenceEqual(["TrangThai"]));
        Assert.Contains(IndexesOf(model, "sales", "ChiTietDon"), x => x.Columns.SequenceEqual(["DotGoiMonId"]));
        Assert.Contains(IndexesOf(model, "sales", "DonHang"), x => x.Columns.SequenceEqual(["NgayBanId", "TrangThai"]));
    }

    [Fact]
    public void Fulfillment_serves_the_station_queue_and_the_pending_incident_list()
    {
        var model = ModelOf<FulfillmentDbContext>();
        Assert.Contains(IndexesOf(model, "fulfillment", "PhieuCheBien"), x => x.Columns.SequenceEqual(["TramChot", "TrangThai", "TaoLuc"]));
        Assert.Contains(IndexesOf(model, "fulfillment", "SuCoMon"),
            x => x.Columns.SequenceEqual(["BaoLuc"]) && x.Filter == "[TrangThai] = 'CHO_DUYET'");
    }

    [Fact]
    public void Audit_serves_the_history_of_one_subject_in_time_order()
    {
        var model = ModelOf<AuditDbContext>();
        Assert.Contains(IndexesOf(model, "audit", "NhatKy"),
            x => x.Columns.SequenceEqual(["EntityType", "EntityId", "OccurredAtUtc", "EventId"]));
    }

    [Fact]
    public void Inventory_keeps_one_count_per_ingredient_and_day_and_finds_purchases_by_day_and_status()
    {
        var model = ModelOf<InventoryDbContext>();
        Assert.Contains(IndexesOf(model, "inventory", "KiemKeTon"), x => x.Columns.SequenceEqual(["NgayBanId", "NguyenLieuId"]) && x.Unique);
        Assert.Contains(IndexesOf(model, "inventory", "PhieuNhap"), x => x.Columns.SequenceEqual(["NgayBanId", "TrangThai"]));
    }

    [Theory]
    [InlineData(typeof(SalesDbContext), "sales")]
    [InlineData(typeof(FulfillmentDbContext), "fulfillment")]
    [InlineData(typeof(SalesDayDbContext), "salesday")]
    public void Every_publishing_module_polls_only_its_unprocessed_outbox_rows(Type context, string schema)
    {
        var model = ModelOf(context);
        Assert.Contains(IndexesOf(model, schema, "Outbox"), x => x.Columns.SequenceEqual(["NextAttemptAt"]) && x.Filter == PendingOnly);
    }

    private static IModel ModelOf<TContext>() where TContext : DbContext => ModelOf(typeof(TContext));

    private static IModel ModelOf(Type contextType)
    {
        var options = (DbContextOptions)Activator.CreateInstance(typeof(DbContextOptions<>).MakeGenericType(contextType))!;
        var builder = (DbContextOptionsBuilder)Activator.CreateInstance(typeof(DbContextOptionsBuilder<>).MakeGenericType(contextType))!;
        // Building the model never connects; the server name is only a placeholder for the SQL Server provider.
        using var context = (DbContext)Activator.CreateInstance(contextType,
            SqlServerDbContextOptionsExtensions.UseSqlServer(builder, "Server=model-only;Database=model-only").Options)!;
        return context.GetService<IDesignTimeModel>().Model;
    }

    private static IEnumerable<(string[] Columns, bool Unique, string? Filter)> IndexesOf(IModel model, string schema, string table) =>
        model.GetEntityTypes()
            .Where(entity => entity.GetSchema() == schema && entity.GetTableName() == table)
            .SelectMany(entity => entity.GetIndexes())
            .Select(index => (index.Properties.Select(property => property.Name).ToArray(), index.IsUnique, index.GetFilter()));
}
