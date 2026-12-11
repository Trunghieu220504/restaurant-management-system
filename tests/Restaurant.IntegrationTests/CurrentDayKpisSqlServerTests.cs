using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Restaurant.Modules.Billing.Domain;
using Restaurant.Modules.Billing.Infrastructure.Persistence;
using Restaurant.Modules.Reporting.Application;
using Restaurant.Modules.SalesDay.Infrastructure.Persistence;
using Xunit;

namespace Restaurant.IntegrationTests;

public sealed class CurrentDayKpisSqlServerTests : DayLedgerSqlFixture
{
    [SqlServerFact]
    public async Task Current_totals_separate_revenue_and_successful_cash_flow_by_execution_day()
    {
        await using var scope = services!.CreateAsyncScope();
        var p = scope.ServiceProvider;
        var db = p.GetRequiredService<BillingDbContext>();
        var reader = p.GetRequiredService<ICurrentDayKpis>();
        var empty = (await reader.ReadAsync(default))!;
        Assert.Equal(day, empty.DayId);
        Assert.Equal(0, empty.NetRevenue);
        Assert.Equal(0, empty.NetCollected);
        Assert.Equal(2, empty.Methods.Count);

        var previous = Guid.NewGuid();
        var invoice = new HoaDon { DonHangId = 1, MaHoaDon = "CURRENT", NgayBanLapId = day, TaoLuc = DateTime.UtcNow };
        var oldInvoice = new HoaDon { DonHangId = 2, MaHoaDon = "PREVIOUS", NgayBanLapId = previous, TaoLuc = DateTime.UtcNow };
        db.AddRange(invoice, oldInvoice);
        await db.SaveChangesAsync();
        db.AddRange(new DongHoaDon { HoaDonId = invoice.Id, ChiTietDonId = 1, TenMonChot = "Tea", ThanhTienGoc = 100 },
            new DongHoaDon { HoaDonId = oldInvoice.Id, ChiTietDonId = 2, TenMonChot = "Coffee", ThanhTienGoc = 200 });
        db.Add(new DieuChinhNghiaVu { HoaDonId = oldInvoice.Id, NgayBanId = day, SoTien = -10, LyDo = "Old invoice adjustment", NguoiDuyetId = actor, TaoLuc = DateTime.UtcNow, KhoaYeuCau = Guid.NewGuid() });
        db.Add(new MienThu { HoaDonId = invoice.Id, NgayBanId = day, SoTien = 5, LyDo = "Waiver", NguoiDuyetId = actor, TaoLuc = DateTime.UtcNow, KhoaYeuCau = Guid.NewGuid() });
        ThanhToan Payment(Guid executionDay, long invoiceId, string method, string status, decimal amount) => new()
        {
            HoaDonId = invoiceId,
            NgayBanId = executionDay,
            PhuongThuc = method,
            TrangThai = status,
            SoTien = amount,
            TienKhachDua = method == "TIEN_MAT" ? amount + 10 : null,
            TienThua = method == "TIEN_MAT" ? 10 : null,
            NguoiThuId = actor,
            TaoLuc = DateTime.UtcNow,
            KhoaYeuCau = Guid.NewGuid()
        };
        var oldPayment = Payment(previous, oldInvoice.Id, "TIEN_MAT", "THANH_CONG", 200);
        db.AddRange(oldPayment, Payment(day, invoice.Id, "TIEN_MAT", "THANH_CONG", 60),
            Payment(day, invoice.Id, "CHUYEN_KHOAN", "THANH_CONG", 20),
            Payment(day, invoice.Id, "CHUYEN_KHOAN", "CHO_XAC_NHAN", 40),
            Payment(day, invoice.Id, "CHUYEN_KHOAN", "HUY", 99));
        await db.SaveChangesAsync();
        foreach (var status in new[] { "THANH_CONG", "CHO_DOI_SOAT", "DA_DUYET" })
            db.Add(new HoanTien
            {
                ThanhToanId = oldPayment.Id,
                NgayBanId = day,
                SoTien = 15,
                PhuongThuc = "TIEN_MAT",
                TrangThai = status,
                LyDo = "Refund on current day",
                NguoiDeNghiId = actor,
                TaoLuc = DateTime.UtcNow,
                KhoaYeuCau = Guid.NewGuid()
            });
        await db.SaveChangesAsync();

        var current = (await reader.ReadAsync(default))!;
        Assert.Equal(100, current.Charges);
        Assert.Equal(-10, current.Adjustments);
        Assert.Equal(5, current.Waivers);
        Assert.Equal(85, current.NetRevenue);
        Assert.Equal(80, current.Receipts);
        Assert.Equal(15, current.Refunds);
        Assert.Equal(65, current.NetCollected);
        Assert.Equal(45, current.Methods.Single(m => m.Method == "TIEN_MAT").Net);
        Assert.Equal(20, current.Methods.Single(m => m.Method == "CHUYEN_KHOAN").Net);
        var closedReport = await p.GetRequiredService<IBusinessReports>().ReadAsync(current.BusinessDate, current.BusinessDate, default);
        Assert.Empty(closedReport.Days);
        var days = p.GetRequiredService<SalesDayDbContext>();
        await days.Days.Where(d => d.Id == day).ExecuteUpdateAsync(s => s.SetProperty(d => d.Status, "CHO_CHOT"));
        Assert.Equal("CHO_CHOT", (await reader.ReadAsync(default))!.Status);
        await days.Days.Where(d => d.Id == day).ExecuteUpdateAsync(s => s.SetProperty(d => d.Status, "DA_CHOT").SetProperty(d => d.ActiveSlot, (int?)null));
        Assert.Null(await reader.ReadAsync(default));
    }
}
