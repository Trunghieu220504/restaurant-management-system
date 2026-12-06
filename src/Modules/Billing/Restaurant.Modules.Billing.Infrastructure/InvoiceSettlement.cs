using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Billing.Domain;
using Restaurant.Modules.Billing.Infrastructure.Persistence;

namespace Restaurant.Modules.Billing.Infrastructure;

public static class InvoiceSettlement
{
    public static async Task<MoneyResult> VoidUnpaidAsync(BillingDbContext db, long orderId, Guid day, Guid actor,
        Guid key, DateTime now, string? reason, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null) throw new InvalidOperationException("Invoice void requires a transaction.");
        await BillingStore.LockAsync(db, $"billing:key:{key:N}", ct);
        // Requests from older clients keep their original fingerprint.
        var fingerprint = reason is null
            ? BillingStore.Fingerprint(new { op = "invoice.void", orderId, day, actor })
            : BillingStore.Fingerprint(new { op = "invoice.void", orderId, day, actor, reason });
        var request = await db.Set<BillingRequest>().AsNoTracking().SingleOrDefaultAsync(x => x.Key == key, ct);
        if (request is not null)
            return request.Fingerprint == fingerprint
                ? new(request.ResourceId, Replayed: true)
                : new(null, "billing.idempotency.conflict");
        var invoice = await db.Set<HoaDon>().FromSqlInterpolated(
            $"SELECT * FROM billing.HoaDon WITH (UPDLOCK,HOLDLOCK) WHERE DonHangId={orderId}").SingleOrDefaultAsync(ct);
        if (invoice is null) return new(null, "billing.invoice.not_found");
        if (invoice.NgayBanLapId != day) return new(null, "billing.invoice.day_mismatch");
        if (invoice.HuyLuc is not null) return new(invoice.Id, Replayed: true);
        if (invoice.DongLuc is not null) return new(null, "billing.invoice.closed");

        var bill = await BillingStore.ReadAsync(db, invoice, ct);
        if (bill.Payments.Any(payment => payment.Status is "THANH_CONG" or "CHO_XAC_NHAN"))
            return new(null, "billing.invoice.payment_exists");
        if (bill.Obligation > 999999999999999999m) return new(null, "billing.amount.exceeds_available");
        if (bill.Obligation > 0)
            db.Add(new DieuChinhNghiaVu
            {
                HoaDonId = invoice.Id,
                NgayBanId = day,
                SoTien = -bill.Obligation,
                LyDo = reason ?? "Hủy hóa đơn chưa thu tiền",
                NguoiDuyetId = actor,
                KhoaYeuCau = key,
                TaoLuc = now
            });
        invoice.DongLuc = now;
        invoice.HuyLuc = now;
        db.Add(new BillingRequest { Key = key, Fingerprint = fingerprint, InvoiceId = invoice.Id, ResourceId = invoice.Id });
        await db.SaveChangesAsync(ct);
        return new(invoice.Id);
    }

    public static async Task<string?> CloseAsync(BillingDbContext db, long orderId, Guid day,
        IReadOnlyList<long> confirmed, DateTime now, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null) throw new InvalidOperationException("Order closing requires a transaction.");
        await BillingStore.LockAsync(db, $"billing:order:{orderId}", ct);
        var invoice = await db.Set<HoaDon>().FromSqlInterpolated(
            $"SELECT * FROM billing.HoaDon WITH (UPDLOCK,HOLDLOCK) WHERE DonHangId={orderId}").SingleOrDefaultAsync(ct);
        if (invoice is null) return confirmed.Count == 0 ? null : "billing.invoice.missing_charges";
        if (invoice.NgayBanLapId != day) return "billing.invoice.day_mismatch";
        var bill = await BillingStore.ReadAsync(db, invoice, ct);
        if (confirmed.Except(bill.Lines.Select(l => l.PortionId)).Any()) return "billing.invoice.missing_charges";
        if (bill.Reserved != 0) return "billing.transfer.pending";
        if (await (from refund in db.Set<HoanTien>()
                   join payment in db.Set<ThanhToan>() on refund.ThanhToanId equals payment.Id
                   where payment.HoaDonId == invoice.Id && refund.TrangThai != "THANH_CONG" &&
                         refund.TrangThai != "TU_CHOI" && refund.TrangThai != "HUY"
                   select refund.Id).AnyAsync(ct)) return "billing.refund.pending";
        if (bill.NetCollected != bill.Obligation) return "billing.invoice.unsettled";
        invoice.DongLuc ??= now;
        await db.SaveChangesAsync(ct);
        return null;
    }
}
