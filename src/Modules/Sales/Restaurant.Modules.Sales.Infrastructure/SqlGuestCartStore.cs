using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Shared.Contracts;

namespace Restaurant.Modules.Sales.Infrastructure;

public sealed class SqlGuestCartStore(SalesDbContext db, IBusinessAudit audit) : IGuestCartStore
{
    private sealed record Row(Guid Revision, string Items);

    public async Task<GuestCart> ReadAsync(long sessionId, CancellationToken ct)
    {
        var row = await db.Database.SqlQuery<Row>($"""
            SELECT Revision, Items FROM sales.GioHangKhach WHERE PhienSuDungId={sessionId}
            """).SingleOrDefaultAsync(ct);
        return row is null ? GuestCart.Empty : new(row.Revision, JsonSerializer.Deserialize<CartItem[]>(row.Items)!);
    }

    public async Task SaveAsync(GuestSalesSession session, GuestCart before, GuestCart after, string action,
        Guid? item, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null) throw new InvalidOperationException("Cart write outside a transaction.");
        var json = JsonSerializer.Serialize(after.Items);
        var affected = before.Revision == Guid.Empty
            ? await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO sales.GioHangKhach(PhienSuDungId,Revision,Items)
                VALUES ({session.SessionId},{after.Revision},{json})
                """, ct)
            : await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE sales.GioHangKhach SET Revision={after.Revision}, Items={json}, UpdatedAt=SYSUTCDATETIME()
                WHERE PhienSuDungId={session.SessionId} AND Revision={before.Revision}
                """, ct);
        if (affected != 1) throw new DbUpdateConcurrencyException("Guest cart changed.");
        static int Count(GuestCart cart, Guid? id) => cart.Items.Where(x => id == null || x.Id == id).Sum(x => x.Quantity);
        var reason = $"session={session.SessionId} table={session.TableId} guest={session.GrantId} item={item} " +
            $"qty={Count(before, item)}->{Count(after, item)} total={before.Total}->{after.Total}";
        await audit.AppendAsync(new("Sales", action, "GioHangKhach",
            session.SessionId.ToString(System.Globalization.CultureInfo.InvariantCulture),
            BusinessDayId: session.BusinessDayId, Reason: reason, ResolveActor: false), ct);
    }
}
