using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Billing.Infrastructure;
using Restaurant.Modules.Billing.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Contracts;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Infrastructure;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Contracts;
using Restaurant.Shared.Contracts;

namespace Restaurant.Api.Modules;

internal sealed class OrderClosing(SalesDbContext sales, ISalesDayGate days, IOrderSettlement settlement, IBusinessAudit audit) : ICloseOrder
{
    public async Task<MoneyResult> CloseAsync(long orderId, Guid day, CancellationToken ct)
    {
        await using var tx = await sales.Database.BeginTransactionAsync(ct);
        try
        {
            var gate = await days.RequireOpenAsync(day, ct);
            if (!gate.IsOpen) return new(null, gate.ErrorCode);
            var order = await sales.Orders.FromSqlInterpolated(
                $"SELECT * FROM sales.DonHang WITH (UPDLOCK,HOLDLOCK) WHERE Id={orderId}").SingleOrDefaultAsync(ct);
            if (order is null || order.NgayBanId != day) return new(null, "sales.order.not_found");
            if (order.TrangThai == OrderStatuses.Closed) return new(orderId, Replayed: true);
            if (order.TrangThai != OrderStatuses.Open) return new(null, "sales.order.not_open");
            var state = await settlement.GetStateAsync(orderId, ct);
            if (state is { PendingBatchCount: > 0 }) return new(null, SalesErrors.OrderHasPendingBatches);
            if (state is null || !state.IsSettled) return new(null, SalesErrors.OrderProcessingIncomplete);

            var confirmed = await SalesCloseChecks.ConfirmedPortionsAsync(sales, day, orderId, ct);
            var options = new DbContextOptionsBuilder<BillingDbContext>().UseSqlServer(sales.Database.GetDbConnection()).Options;
            await using var billing = new BillingDbContext(options);
            await billing.Database.UseTransactionAsync(tx.GetDbTransaction(), ct);
            var now = DateTime.UtcNow;
            var error = await InvoiceSettlement.CloseAsync(billing, orderId, day, confirmed, now, ct);
            if (error != null) return new(null, error);
            var closed = order.Close(now);
            if (!closed.Succeeded) return new(null, closed.Error);
            await sales.SaveChangesAsync(ct);
            await audit.AppendAsync(new("Sales", "sales.order.closed", "DonHang",
                order.Id.ToString(System.Globalization.CultureInfo.InvariantCulture), BusinessDayId: day), ct);
            await tx.CommitAsync(ct);
            return new(orderId);
        }
        catch (DbUpdateConcurrencyException) { return new(null, SalesErrors.OrderChanged); }
        catch (TimeoutException) { return new(null, SalesErrors.OrderChanged); }
        catch (SqlException ex) when (ex.Number is 1205 or 1222 or 51001) { return new(null, SalesErrors.OrderChanged); }
        finally { sales.ChangeTracker.Clear(); }
    }
}
