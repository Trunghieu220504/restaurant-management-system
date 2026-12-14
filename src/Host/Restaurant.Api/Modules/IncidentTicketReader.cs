using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Fulfillment.Application;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Fulfillment.Infrastructure.Messaging;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Application;
using Restaurant.Modules.SalesDay.Contracts;

namespace Restaurant.Api.Modules;

public sealed class IncidentTicketReader(FulfillmentDbContext fulfillment, SalesDbContext sales, IBusinessDays days) : IIncidentTickets
{
    public async Task<IReadOnlyList<TicketView>> ReadAsync(IReadOnlyCollection<string> stations, long? orderId, CancellationToken ct)
    {
        var day = await days.CurrentAsync(ct);
        if (day?.Status != SalesDayStatuses.Open) return [];

        var portions = await (from portion in sales.Portions.AsNoTracking()
                              join batch in sales.Batches on portion.DotGoiMonId equals batch.Id
                              join order in sales.Orders on batch.DonHangId equals order.Id
                              where order.NgayBanId == day.Id && order.TrangThai == OrderStatus.Open &&
                                    (!orderId.HasValue || order.Id == orderId.Value) &&
                                    portion.TrangThai == PortionStatus.Confirmed
                              select portion.Id).ToArrayAsync(ct);
        var tickets = await fulfillment.Tickets.AsNoTracking()
            .Where(ticket => portions.Contains(ticket.ChiTietDonId) && stations.Contains(ticket.TramChot) &&
                ticket.TrangThai != TicketStatus.Cancelled && ticket.TrangThai != TicketStatus.Failed &&
                !fulfillment.Tickets.Any(remake => remake.PhieuGocId == ticket.Id) &&
                !fulfillment.Incidents.Any(incident =>
                    incident.PhieuCheBienId == ticket.Id && incident.TrangThai == IncidentStatus.Pending))
            .OrderBy(ticket => ticket.TaoLuc).ThenBy(ticket => ticket.Id)
            .ToArrayAsync(ct);
        return await TicketDescriptions.EnrichAsync(tickets.Select(TicketEvents.View), sales, ct);
    }
}
