using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Billing.Domain;
using Restaurant.Modules.Billing.Infrastructure.Persistence;

namespace Restaurant.Modules.Billing.Infrastructure;

public sealed partial class BillingLedger
{
    public Task<MoneyResult> SetDiscountAsync(long invoiceId, SetInvoiceDiscount request, Guid actor, Guid key, CancellationToken ct)
    {
        if (request.Mode is not ("PERCENT" or "VND") ||
            request.Value < 0 || request.Value > MaxMoney || request.Base < 0 ||
            string.IsNullOrWhiteSpace(request.Version) ||
            (request.Mode == "PERCENT"
                ? request.Value > 100 || decimal.Round(request.Value, 2) != request.Value
                : decimal.Truncate(request.Value) != request.Value))
            return Task.FromResult(new MoneyResult(null, Invalid));

        return WriteAsync(invoiceId, request.BusinessDayId, actor, key, new { op = "invoice.discount", request }, async (invoice, bill) =>
        {
            if (invoice.NgayBanLapId != request.BusinessDayId) return new(null, "billing.invoice.day_mismatch");
            if (bill.Payments.Any(payment => payment.Status is "THANH_CONG" or "CHO_XAC_NHAN") || bill.Waivers.Count > 0)
                return new(null, "billing.invoice.discount_locked");
            if (bill.Version != request.Version || bill.DiscountBase != request.Base)
                return new(null, "billing.invoice.changed");

            var amount = request.Mode == "PERCENT"
                ? decimal.Round(bill.DiscountBase * (request.Value / 100), 0, MidpointRounding.AwayFromZero)
                : request.Value;
            if (amount > bill.DiscountBase || amount > MaxMoney) return new(null, Excess);
            var mode = request.Value == 0 ? null : request.Mode;
            if (invoice.KieuGiamGia == mode && invoice.GiaTriGiamGia == request.Value && invoice.SoTienGiamGia == amount)
                return new(invoice.Id);

            await InvoiceDiscountChanges.ApplyAsync(db, invoice, mode, request.Value, amount,
                actor, key, "Giảm giá hóa đơn", ct);
            await db.SaveChangesAsync(ct);
            await DocumentAsync(invoice, null, actor, request.BusinessDayId, ct);
            await audit.AppendAsync("billing.invoice.discount_changed", "HoaDon", invoice.Id, actor, request.BusinessDayId, null, ct);
            return new(invoice.Id);
        }, ct);
    }
}

internal static class InvoiceDiscountChanges
{
    internal static async Task ApplyAsync(BillingDbContext db, HoaDon invoice, string? mode,
        decimal value, decimal amount, Guid actor, Guid key, string reason, CancellationToken ct)
    {
        var delta = invoice.SoTienGiamGia - amount;
        if (delta != 0)
            db.Add(new DieuChinhNghiaVu
            {
                HoaDonId = invoice.Id,
                NgayBanId = invoice.NgayBanLapId,
                SoTien = delta,
                LyDo = reason,
                NguoiDuyetId = actor,
                KhoaYeuCau = key,
                TaoLuc = DateTime.UtcNow
            });
        await db.Set<HoaDon>().Where(row => row.Id == invoice.Id).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.KieuGiamGia, mode)
            .SetProperty(row => row.GiaTriGiamGia, value)
            .SetProperty(row => row.SoTienGiamGia, amount), ct);
        invoice.KieuGiamGia = mode;
        invoice.GiaTriGiamGia = value;
        invoice.SoTienGiamGia = amount;
    }
}
