using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Restaurant.Modules.Billing.Infrastructure;
using Restaurant.Modules.Billing.Infrastructure.Persistence;
using Restaurant.Modules.Reporting.Application;
using Restaurant.Modules.SalesDay.Infrastructure.Persistence;
using Restaurant.Shared.SqlServer;

namespace Restaurant.Api.Modules;

internal sealed class CurrentDayKpisReader(SalesDayDbContext days, BillingDbContext billing) : ICurrentDayKpis
{
    public async Task<CurrentDayKpis?> ReadAsync(CancellationToken ct)
    {
        var id = await days.Days.AsNoTracking().Where(d => d.ActiveSlot == 1).Select(d => (Guid?)d.Id).SingleOrDefaultAsync(ct);
        if (id is null) return null;
        await using var tx = await days.Database.BeginTransactionAsync(ct);
        // Day writers take Shared locks. Hold Exclusive while reading all financial totals,
        // so a payment/adjustment or day close cannot split this response across commits.
        await BusinessDayLock.AcquireAsync(days.Database.GetDbConnection(), tx.GetDbTransaction(), id.Value,
            BusinessDayLockMode.Exclusive, cancellationToken: ct);
        var day = await days.Days.AsNoTracking().SingleOrDefaultAsync(d => d.Id == id && d.ActiveSlot == 1, ct);
        if (day is null) return null;
        var totals = await BillingDayTotals.ReadAsync(billing, day.Id, ct);
        var methods = totals.Methods.OrderBy(m => m.Method)
            .Select(m => new CashMovement(m.Method, m.Receipts, m.Refunds, m.Receipts - m.Refunds)).ToArray();
        var receipts = methods.Sum(m => m.Receipts);
        var refunds = methods.Sum(m => m.Refunds);
        return new(day.Id, day.BusinessDate, day.Status, DateTimeOffset.UtcNow,
            totals.Charges, totals.Adjustments, totals.Waivers, totals.Charges + totals.Adjustments - totals.Waivers,
            receipts, refunds, receipts - refunds, methods);
    }
}
