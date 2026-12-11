using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Infrastructure.Persistence;

namespace Restaurant.Modules.Sales.Infrastructure;

internal sealed class OrderQueries(SalesDbContext db) : IOrderQueries
{
    public async Task<OpenOrdersPage> ReadOpenAsync(int page, int pageSize, CancellationToken ct)
    {
        if (page is < 0 or > 10000 || pageSize is < 1 or > 100) throw new ArgumentOutOfRangeException(nameof(page));
        var query = db.Orders.AsNoTracking().Where(o => o.TrangThai == OrderStatus.Open);
        var total = await query.CountAsync(ct);
        var orders = await WithBatches(query.OrderByDescending(o => o.Id).Skip(page * pageSize).Take(pageSize))
            .AsSplitQuery().ToListAsync(ct);
        return new(orders.Select(o => new OpenOrder(o.Id, o.MaDon, o.Loai, o.NgayBanId, o.PhienSuDungId,
            o.NhanBanLucTao, o.TenKhach, ToBatches(o))).ToArray(), total);
    }

    public Task<OrderDetailView?> FindAsync(long orderId, CancellationToken ct) =>
        FindAsync(db.Orders.Where(o => o.Id == orderId), ct);

    public Task<OrderDetailView?> FindOpenBySessionAsync(long sessionId, CancellationToken ct) =>
        FindAsync(db.Orders.Where(o => o.PhienSuDungId == sessionId && o.TrangThai == OrderStatus.Open), ct);

    private static async Task<OrderDetailView?> FindAsync(IQueryable<DonHang> query, CancellationToken ct)
    {
        var order = await WithBatches(query.AsNoTracking()).AsSingleQuery().SingleOrDefaultAsync(ct);
        if (order is null) return null;

        return new(new OrderView(order.Id, order.MaDon, order.Loai, order.NgayBanId, order.PhienSuDungId,
            order.NhanBanLucTao, order.TenKhach, order.TrangThai,
            new DateTimeOffset(order.TaoLuc, TimeSpan.Zero), order.SoDienThoaiKhach, order.GhiChu), ToBatches(order));
    }

    private static IQueryable<DonHang> WithBatches(IQueryable<DonHang> orders) =>
        orders.Include(o => o.Dots).ThenInclude(b => b.Portions).ThenInclude(p => p.Options);

    private static OpenOrderBatch[] ToBatches(DonHang order) => order.Dots.OrderBy(batch => batch.SoDot).Select(batch =>
    {
        var portions = batch.Portions.Select(p => new PortionView(p.Id, p.TenMonChot, p.TenBienTheChot, p.TramChot, p.GhiChu,
            p.GiaMonChot + p.Options.Sum(option => option.GiaCongChot), p.Options.Select(option => option.TenTuyChonChot).ToArray(),
            p.TrangThai)).ToArray();
        return new OpenOrderBatch(batch.Id, batch.SoDot, batch.TrangThai,
            portions.Where(p => p.Status != PortionStatus.Cancelled).Sum(p => p.UnitPrice), portions);
    }).ToArray();
}
