using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Contracts;
using Restaurant.Shared.Contracts;

namespace Restaurant.Api.Modules;

internal sealed class CancelPendingOrder(IOrderStore orders, SalesDbContext sales, ISalesDayGate days,
    IBusinessAudit audit, TimeProvider clock) : ICancelPendingOrder
{
    public async Task<ServiceResult<OrderCancellationView>> CancelAsync(long orderId, Guid actor, CancelOrderRequest request, CancellationToken ct)
    {
        var reason = request.Reason?.Trim();
        if (orderId <= 0 || actor == Guid.Empty || reason is null or { Length: 0 or > 400 } || reason.Any(char.IsControl))
            return Fail(SalesErrors.InputInvalid);
        await using var tx = await orders.BeginAsync(ct);
        try
        {
            var dayId = await tx.FindBusinessDayAsync(orderId, ct);
            if (dayId is null) return Fail(SalesErrors.OrderNotFound);
            var gate = await days.RequireOpenAsync(dayId.Value, ct);
            if (!gate.IsOpen) return Fail(gate.ErrorCode ?? SalesDayErrorCodes.DayNotOpen);
            var order = await tx.LockOrderAsync(orderId, ct);
            if (order is null) return Fail(SalesErrors.OrderNotFound);
            if (order.TrangThai != OrderStatus.Open) return Fail(SalesErrors.OrderNotOpen);

            var invoiceExists = await sales.Database.SqlQuery<long>($"""
                SELECT Id AS [Value] FROM billing.HoaDon WHERE DonHangId = {orderId}
                """).AnyAsync(ct);
            if (invoiceExists) return Fail(SalesErrors.OrderHasInvoice);

            var estimate = order.Dots.SelectMany(x => x.Portions).Where(x => x.TrangThai != PortionStatus.Cancelled)
                .Sum(x => (decimal)x.GiaMonChot + x.Options.Sum(option => (decimal)option.GiaCongChot));
            var result = order.Cancel(clock.GetUtcNow().UtcDateTime);
            if (!result.Succeeded) return Fail(result.Error!);

            await tx.SaveAsync(ct);
            await audit.AppendAsync(new("Sales", "sales.order.cancelled", "DonHang",
                FormattableString.Invariant($"{orderId}"), actor, dayId,
                FormattableString.Invariant($"MO | {estimate} VND | {reason}")), ct);
            await tx.CommitAsync(ct);
            return ServiceResult<OrderCancellationView>.Ok(new(order.Id, order.TrangThai));
        }
        catch (StoreConflictException) { return Fail(SalesErrors.OrderChanged); }
        catch (SqlException ex) when (ex.Number is 1205 or 1222) { return Fail(SalesErrors.OrderChanged); }
    }

    private static ServiceResult<OrderCancellationView> Fail(string code) => ServiceResult<OrderCancellationView>.Fail(code);
}
