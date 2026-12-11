using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Restaurant.Modules.Audit.Contracts;
using Restaurant.Modules.Audit.Infrastructure;
using Restaurant.Modules.Audit.Infrastructure.Persistence;
using Restaurant.Modules.Identity.Infrastructure.Persistence;
using Restaurant.Modules.Seating.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Shared.Contracts;

namespace Restaurant.Api.Modules;

public sealed class BusinessAudit(IServiceProvider services, IHttpContextAccessor http, TimeProvider clock) : IBusinessAudit
{
    public async Task AppendAsync(BusinessAuditEntry entry, CancellationToken cancellationToken)
    {
        DbContext owner = entry.SourceModule switch
        {
            "Identity" => services.GetRequiredService<IdentityDbContext>(),
            "Seating" => services.GetRequiredService<SeatingDbContext>(),
            "Sales" => services.GetRequiredService<SalesDbContext>(),
            "Billing" => services.GetRequiredService<Restaurant.Modules.Billing.Infrastructure.Persistence.BillingDbContext>(),
            "Fulfillment" => services.GetRequiredService<FulfillmentDbContext>(),
            _ => throw new ArgumentException("Unsupported audit producer.", nameof(entry))
        };
        var transaction = owner.Database.CurrentTransaction?.GetDbTransaction()
            ?? throw new InvalidOperationException("Business audit requires the producer's active transaction.");
        var actor = entry.ActorId;
        if (entry.ResolveActor && actor is null && Guid.TryParse(http.HttpContext?.User.FindFirst("sub")?.Value, out var caller)) actor = caller;
        var day = entry.BusinessDayId;
        if (day is null && owner is FulfillmentDbContext fulfillment && long.TryParse(entry.EntityId, out var id))
        {
            var ticketId = entry.EntityType == "SuCoMon"
                ? await fulfillment.Incidents.Where(x => x.Id == id).Select(x => x.PhieuCheBienId).SingleAsync(cancellationToken) : id;
            var portion = await fulfillment.Tickets.Where(x => x.Id == ticketId).Select(x => x.ChiTietDonId).SingleAsync(cancellationToken);
            await using var sales = new SalesDbContext(new DbContextOptionsBuilder<SalesDbContext>().UseSqlServer(transaction.Connection!).Options);
            await sales.Database.UseTransactionAsync(transaction, cancellationToken);
            day = await (from p in sales.Portions
                         join batch in sales.Batches on p.DotGoiMonId equals batch.Id
                         join order in sales.Orders on batch.DonHangId equals order.Id
                         where p.Id == portion
                         select (Guid?)order.NgayBanId).SingleAsync(cancellationToken);
        }
        await using var audit = new AuditDbContext(new DbContextOptionsBuilder<AuditDbContext>().UseSqlServer(transaction.Connection!).Options);
        await audit.Database.UseTransactionAsync(transaction, cancellationToken);
        var context = await SessionContextAsync(owner, entry, cancellationToken);
        var detail = context is null ? entry.Reason : (context + " " + entry.Reason).TrimEnd();
        var reason = detail is null ? null : new string(detail.Where(c => !char.IsControl(c)).Take(512).ToArray());
        await new AuditLog(audit, clock).AppendAsync(new AuditEntry(Guid.NewGuid(), clock.GetUtcNow(), actor,
            actor is null ? "System" : entry.SourceModule, entry.Action, entry.EntityType, entry.EntityId, day, reason), cancellationToken);
    }

    private sealed record SessionContext(long SessionId, long TableId, long OrderId, long? PortionId, Guid? GuestId);

    // Append only bounded identifiers and transitions. Keep the producer's existing action
    // and transaction so reporting and replay semantics remain unchanged.
    private static async Task<string?> SessionContextAsync(DbContext owner, BusinessAuditEntry entry, CancellationToken ct)
    {
        var action = entry.Action switch
        {
            "sales.batch.added" => "ORDER_SUBMITTED state=NONE->CHO_XAC_NHAN",
            "sales.batch.confirmed" => "ORDER_CONFIRMED state=CHO_XAC_NHAN->DA_XAC_NHAN",
            "sales.batch.rejected" => "ORDER_REJECTED state=CHO_XAC_NHAN->DA_TU_CHOI",
            "sales.batch.cancelled" => "ORDER_CANCELLED state=CHO_XAC_NHAN->DA_HUY",
            "sales.order.cancelled" => "ORDER_CANCELLED state=MO->HUY",
            "sales.portion.cancelled" or "fulfillment.ticket.cancelled" => "ITEM_CANCELLED",
            "billing.cash.collected" or "billing.transfer.confirmed" => "PAYMENT_COMPLETED",
            _ when entry.Action.StartsWith("fulfillment.ticket.", StringComparison.Ordinal) => "ITEM_STATUS_CHANGED",
            _ => null
        };
        if (action is null || !long.TryParse(entry.EntityId, out var id)) return null;
        // Some deployments run Billing or Sales in isolation during initial provisioning.
        if (!await owner.Database.SqlQueryRaw<int>("""
            SELECT 1 AS [Value] WHERE OBJECT_ID('seating.PhienSuDung') IS NOT NULL
                AND OBJECT_ID('sales.DonHang') IS NOT NULL
            """).AnyAsync(ct)) return null;
        long? portion = null;
        long? order = null;
        long? batch = null;
        if (entry.EntityType == "PhieuCheBien")
            portion = await owner.Database.SqlQuery<long>($"SELECT ChiTietDonId AS [Value] FROM fulfillment.PhieuCheBien WHERE Id={id}").SingleAsync(ct);
        else if (entry.EntityType == "ThanhToan")
            order = await owner.Database.SqlQuery<long>($"""
                SELECT h.DonHangId AS [Value] FROM billing.ThanhToan t JOIN billing.HoaDon h ON h.Id=t.HoaDonId WHERE t.Id={id}
                """).SingleOrDefaultAsync(ct);
        else if (entry.EntityType == "ChiTietDon") portion = id;
        else if (entry.EntityType == "DotGoiMon") batch = id;
        else if (entry.EntityType == "DonHang") order = id;
        else return null;
        var row = await owner.Database.SqlQuery<SessionContext>($"""
            SELECT s.Id AS SessionId,s.BanHienTaiId AS TableId,d.Id AS OrderId,p.Id AS PortionId,b.QuyenTruyCapKhachId AS GuestId
            FROM sales.DonHang d JOIN seating.PhienSuDung s ON s.Id=d.PhienSuDungId
            LEFT JOIN sales.DotGoiMon b ON b.DonHangId=d.Id AND (b.Id={batch} OR {portion} IS NOT NULL)
            LEFT JOIN sales.ChiTietDon p ON p.DotGoiMonId=b.Id AND p.Id={portion}
            WHERE d.Id={order} OR b.Id={batch} OR p.Id={portion}
            """).SingleOrDefaultAsync(ct);
        if (row is null) return null;
        return $"{action} session={row.SessionId} table={row.TableId} order={row.OrderId}" +
            (row.PortionId is { } item ? $" item={item}" : "") + (row.GuestId is { } guest ? $" guest={guest}" : "");
    }
}
