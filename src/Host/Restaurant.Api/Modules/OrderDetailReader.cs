using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Infrastructure.Persistence;

namespace Restaurant.Api.Modules;

internal sealed class OrderDetailReader(SalesDbContext sales) : IOrderDetailContext
{
    public async Task<OrderDetailContext?> ReadAsync(long orderId, CancellationToken ct)
    {
        var rows = await sales.Database.SqlQuery<DetailRow>($"""
            SELECT u.UserName AS Staff, t.Ten AS CurrentTable, p.Id AS PortionId, ticket.TrangThai AS Status
            FROM sales.DonHang o
            LEFT JOIN [identity].AspNetUsers u ON u.Id = o.NguoiTaoId
            LEFT JOIN seating.PhienSuDung s ON s.Id = o.PhienSuDungId AND s.DongLuc IS NULL
            LEFT JOIN seating.Ban t ON t.Id = s.BanHienTaiId
            LEFT JOIN sales.DotGoiMon b ON b.DonHangId = o.Id
            LEFT JOIN sales.ChiTietDon p ON p.DotGoiMonId = b.Id AND p.TrangThai = 'DA_XAC_NHAN'
            OUTER APPLY (
                SELECT TOP (1) f.TrangThai FROM fulfillment.PhieuCheBien f
                WHERE f.ChiTietDonId = p.Id ORDER BY f.Lan DESC
            ) ticket
            WHERE o.Id = {orderId}
            """).ToListAsync(ct);
        var first = rows.FirstOrDefault();
        return first is null ? null : new(first.Staff, first.CurrentTable,
            rows.Where(x => x.PortionId.HasValue && x.Status is not null)
                .Select(x => new OrderPortionProgress(x.PortionId!.Value, x.Status!)).ToArray());
    }

    private sealed record DetailRow(string? Staff, string? CurrentTable, long? PortionId, string? Status);
}
