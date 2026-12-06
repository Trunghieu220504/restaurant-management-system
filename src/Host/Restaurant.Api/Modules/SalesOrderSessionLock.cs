using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.Seating.Contracts;
using Restaurant.Modules.Seating.Infrastructure;

namespace Restaurant.Api.Modules;

internal sealed class SalesOrderSessionLock(SalesDbContext sales) : IOrderSessionLock
{
    public Task<SessionCheckResult> LockOpenAsync(long sessionId, CancellationToken ct) =>
        SeatingSessionLookup.LockOpenAsync(sales.Database.CurrentTransaction!.GetDbTransaction(), sessionId, ct);
}
