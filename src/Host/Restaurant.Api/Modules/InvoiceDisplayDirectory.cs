using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Identity.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.Seating.Contracts;

namespace Restaurant.Api.Modules;

internal sealed class InvoiceDisplayDirectory(SalesDbContext sales, IdentityDbContext identity, ISessionLookup seating)
    : IInvoiceDisplayDirectory
{
    public async Task<InvoiceDisplay> FindAsync(long orderId, Guid? createdBy, Guid? collectedBy, CancellationToken ct)
    {
        var order = await sales.Orders.AsNoTracking().Where(row => row.Id == orderId)
            .Select(row => new { row.PhienSuDungId, row.NhanBanLucTao }).SingleOrDefaultAsync(ct);
        var table = order?.NhanBanLucTao;
        if (order?.PhienSuDungId is { } sessionId)
            table = (await seating.CheckOpenAsync(sessionId, ct)).Session?.TableLabel ?? table;

        var names = await identity.Users.AsNoTracking().Where(user => user.Id == createdBy || user.Id == collectedBy)
            .ToDictionaryAsync(user => user.Id, user => user.UserName, ct);
        return new(table,
            createdBy.HasValue ? names.GetValueOrDefault(createdBy.Value) : null,
            collectedBy.HasValue ? names.GetValueOrDefault(collectedBy.Value) : null);
    }
}
