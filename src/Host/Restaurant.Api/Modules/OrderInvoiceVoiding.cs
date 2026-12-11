using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Billing.Infrastructure;
using Restaurant.Modules.Billing.Infrastructure.Persistence;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Fulfillment.Infrastructure.Messaging;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Contracts;
using Restaurant.Shared.Contracts;

namespace Restaurant.Api.Modules;

internal sealed class OrderInvoiceVoiding(SalesDbContext sales, BillingDbContext billing, ISalesDayGate days,
    IBillingAudit audit, IBusinessAudit orderAudit)
    : IVoidUnpaidInvoice
{
    public async Task<MoneyResult> VoidAsync(long orderId, Guid day, Guid actor, Guid key, string? reason, CancellationToken ct)
    {
        reason = reason?.Trim();
        if (orderId <= 0 || day == Guid.Empty || actor == Guid.Empty || key == Guid.Empty ||
            reason is { Length: 0 or > 400 } || reason?.Any(char.IsControl) == true)
            return new(null, "billing.input.invalid");
        await using var transaction = await sales.Database.BeginTransactionAsync(ct);
        try
        {
            var gate = await days.RequireOpenAsync(day, ct);
            if (!gate.IsOpen) return new(null, gate.ErrorCode);
            var order = await sales.Orders.FromSqlInterpolated(
                $"SELECT * FROM sales.DonHang WITH (UPDLOCK,HOLDLOCK) WHERE Id={orderId}").SingleOrDefaultAsync(ct);
            if (order is null || order.NgayBanId != day) return new(null, "sales.order.not_found");

            var connection = sales.Database.GetDbConnection();
            var dbTransaction = transaction.GetDbTransaction();
            billing.Database.SetDbConnection(connection);
            await using var billingTransaction = await billing.Database.UseTransactionAsync(dbTransaction, ct);
            var now = DateTime.UtcNow;
            if (order.TrangThai == OrderStatus.Cancelled)
                return await InvoiceSettlement.VoidUnpaidAsync(billing, orderId, day, actor, key, now, reason, ct) is { Replayed: true } replay
                    ? replay : new(null, "sales.order.not_open");
            if (order.TrangThai != OrderStatus.Open) return new(null, "sales.order.not_open");

            await sales.Entry(order).Collection(row => row.Dots).Query().Include(batch => batch.Portions).LoadAsync(ct);
            var confirmed = order.Dots.Where(batch => batch.TrangThai == BatchStatus.Confirmed)
                .SelectMany(batch => batch.Portions.Select(portion => new { batch.SoDot, Portion = portion })).ToArray();
            var portionIds = confirmed.Select(row => row.Portion.Id).ToArray();

            await using var kitchen = new FulfillmentDbContext(new DbContextOptionsBuilder<FulfillmentDbContext>().UseSqlServer(connection).Options);
            await kitchen.Database.UseTransactionAsync(dbTransaction, ct);
            // Ticket writes and the ticket creation handler acquire the same Sales order lock.
            var tickets = await kitchen.Tickets.Where(ticket => portionIds.Contains(ticket.ChiTietDonId)).ToArrayAsync(ct);
            var ticketIds = tickets.Select(ticket => ticket.Id).ToArray();
            if (tickets.Any(ticket => ticket.BatDauLuc != null || ticket.TrangThai is not (TicketStatus.New or TicketStatus.Cancelled)) ||
                await kitchen.Incidents.AnyAsync(incident => ticketIds.Contains(incident.PhieuCheBienId) && incident.TrangThai == IncidentStatus.Pending, ct))
                return new(null, "billing.invoice.preparation_started");

            var voided = await InvoiceSettlement.VoidUnpaidAsync(billing, orderId, day, actor, key, now, reason, ct);
            if (voided.Error is not null) return voided;

            foreach (var row in confirmed.Where(row => row.Portion.TrangThai != PortionStatus.Cancelled))
            {
                var cancelled = order.CancelPortion(row.SoDot, row.Portion.Id);
                if (!cancelled.Succeeded) return new(null, cancelled.Error);
            }
            var orderResult = order.Cancel(now);
            if (!orderResult.Succeeded) return new(null, orderResult.Error);
            await sales.SaveChangesAsync(ct);

            var pending = tickets.Where(ticket => ticket.TrangThai == TicketStatus.New).ToArray();
            foreach (var ticket in pending)
            {
                var result = ticket.Cancel(actor, now);
                if (!result.Succeeded) return new(null, result.Error);
            }
            await kitchen.SaveChangesAsync(ct);
            foreach (var ticket in pending) TicketEvents.Stage(kitchen, ticket, now);
            await kitchen.SaveChangesAsync(ct);
            var auditReason = reason ?? "Hủy hóa đơn chưa thu tiền";
            await audit.AppendAsync("billing.invoice.voided", "HoaDon", voided.ResourceId!.Value, actor, day, auditReason, ct);
            await orderAudit.AppendAsync(new("Sales", "sales.order.cancelled", "DonHang",
                FormattableString.Invariant($"{orderId}"), actor, day,
                FormattableString.Invariant($"MO | Hóa đơn {voided.ResourceId} | {auditReason}")), ct);
            await transaction.CommitAsync(ct);
            return voided;
        }
        catch (DbUpdateConcurrencyException) { return new(null, "billing.concurrency.conflict"); }
        catch (SqlException ex) when (ex.Number is 1205 or 51001) { return new(null, "billing.concurrency.conflict"); }
        finally { sales.ChangeTracker.Clear(); }
    }
}
