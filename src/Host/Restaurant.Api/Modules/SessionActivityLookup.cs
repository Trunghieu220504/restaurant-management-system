using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.Seating.Application;

namespace Restaurant.Api.Modules;

internal sealed class SessionActivityLookup(SalesDbContext sales) : ISessionActivityLookup
{
    public async Task<IReadOnlySet<long>> ConfirmedSessionIdsAsync(IReadOnlyCollection<long> sessionIds, CancellationToken ct)
    {
        if (sessionIds.Count == 0) return new HashSet<long>();
        var ids = sessionIds.ToArray();
        // A confirmed visit stays in use until Seating closes or transfers its session, even after payment.
        var confirmed = await sales.Orders.AsNoTracking()
            .Where(order => order.PhienSuDungId.HasValue && ids.Contains(order.PhienSuDungId.Value) &&
                order.Dots.Any(batch => batch.TrangThai == BatchStatus.Confirmed && batch.Portions.Any()))
            .Select(order => order.PhienSuDungId!.Value).Distinct().ToArrayAsync(ct);
        return confirmed.ToHashSet();
    }
}
