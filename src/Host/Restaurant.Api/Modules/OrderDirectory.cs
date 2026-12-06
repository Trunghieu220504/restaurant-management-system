using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Infrastructure.Persistence;

namespace Restaurant.Api.Modules;

/// <summary>Read projection for the register. Settlement and authorization remain in the existing command handlers.</summary>
internal sealed class OrderDirectory(SalesDbContext sales) : IOrderDirectory
{
    public async Task<OrderDirectoryPage> SearchAsync(OrderDirectoryFilter filter, CancellationToken ct)
    {
        var q = SearchPattern(filter.Query);
        var staff = SearchPattern(filter.Staff);
        var from = UtcBoundary(filter.From);
        var until = UtcBoundary(filter.To?.AddDays(1));
        var offset = filter.Page * filter.PageSize;

        // Keep page, facets and financial aggregates in one database round trip. Percent and underscore in
        // operator input are literal characters. All user values, including sort keys, are SQL parameters.
        var rows = await sales.Database.SqlQuery<DirectoryRow>($"""
            WITH Base AS (
                SELECT o.Id, o.MaDon AS Code, o.Loai AS Type, o.TaoLuc AS CreatedAt, o.TenKhach AS CustomerName,
                    COALESCE(t.Ten, o.NhanBanLucTao) AS TableLabel, u.UserName AS Staff, o.TrangThai AS OrderStatus
                FROM sales.DonHang o
                LEFT JOIN seating.PhienSuDung s ON s.Id = o.PhienSuDungId AND s.DongLuc IS NULL
                LEFT JOIN seating.Ban t ON t.Id = s.BanHienTaiId
                LEFT JOIN [identity].AspNetUsers u ON u.Id = o.NguoiTaoId
                WHERE ({filter.Type} IS NULL OR o.Loai = {filter.Type})
                  AND ({from} IS NULL OR o.TaoLuc >= {from})
                  AND ({until} IS NULL OR o.TaoLuc < {until})
                  AND ({staff} IS NULL OR u.UserName COLLATE Latin1_General_100_CI_AI LIKE {staff} ESCAPE '~')
                  AND ({q} IS NULL OR o.MaDon LIKE {q} ESCAPE '~'
                    OR o.TenKhach COLLATE Latin1_General_100_CI_AI LIKE {q} ESCAPE '~'
                    OR o.SoDienThoaiKhach LIKE {q} ESCAPE '~'
                    OR COALESCE(t.Ten, o.NhanBanLucTao) COLLATE Latin1_General_100_CI_AI LIKE {q} ESCAPE '~')
            ), Amounts AS (
                SELECT o.*, invoice.Id AS InvoiceId, invoice.HuyLuc, portions.ItemCount, portions.IncompleteCount,
                    COALESCE(portions.Estimate, 0) AS Estimate, pending.HasPending,
                    COALESCE(lines.Original, 0) + COALESCE(adjustments.Amount, 0) - COALESCE(waivers.Amount, 0) AS Obligation,
                    COALESCE(payments.Received, 0) AS Received, COALESCE(payments.Pending, 0) AS PendingTransfer,
                    COALESCE(refunds.Returned, 0) AS Refunded, COALESCE(refunds.Pending, 0) AS PendingRefund
                FROM Base o
                LEFT JOIN billing.HoaDon invoice ON invoice.DonHangId = o.Id
                OUTER APPLY (
                    SELECT COUNT_BIG(*) AS ItemCount,
                        SUM(p.GiaMonChot + COALESCE(opt.Surcharge, 0)) AS Estimate,
                        COUNT_BIG(CASE WHEN p.TrangThai = 'DA_XAC_NHAN' AND
                            (ticket.Id IS NULL OR ticket.TrangThai NOT IN ('DA_GIAO', 'DA_HUY') OR unresolved.Id IS NOT NULL
                             OR (reduction.Id IS NOT NULL AND applied.Id IS NULL)) THEN 1 END) AS IncompleteCount
                    FROM sales.DotGoiMon b
                    JOIN sales.ChiTietDon p ON p.DotGoiMonId = b.Id
                    OUTER APPLY (SELECT SUM(x.GiaCongChot) AS Surcharge FROM sales.TuyChonDaDat x WHERE x.ChiTietDonId = p.Id) opt
                    OUTER APPLY (
                        SELECT TOP (1) f.Id, f.TrangThai FROM fulfillment.PhieuCheBien f
                        WHERE p.TrangThai = 'DA_XAC_NHAN' AND o.OrderStatus = 'MO' AND f.ChiTietDonId = p.Id ORDER BY f.Lan DESC
                    ) ticket
                    OUTER APPLY (
                        SELECT TOP (1) i.Id FROM fulfillment.PhieuCheBien f
                        JOIN fulfillment.SuCoMon i ON i.PhieuCheBienId = f.Id
                        WHERE ticket.Id IS NOT NULL AND f.ChiTietDonId = p.Id
                            AND (i.TrangThai = 'CHO_DUYET' OR
                                (f.Id = ticket.Id AND i.TrangThai = 'DA_DUYET' AND i.QuyetDinh = 'LAM_LAI'))
                    ) unresolved
                    OUTER APPLY (
                        SELECT TOP (1) i.Id FROM fulfillment.SuCoMon i
                        WHERE i.PhieuCheBienId = ticket.Id AND i.TrangThai = 'DA_DUYET' AND i.QuyetDinh = 'HUY_GIAM_NGHIA_VU'
                        ORDER BY i.Id DESC
                    ) reduction
                    OUTER APPLY (
                        SELECT TOP (1) a.Id FROM billing.DieuChinhNghiaVu a
                        WHERE a.HoaDonId = invoice.Id AND a.SuCoMonId = reduction.Id
                    ) applied
                    WHERE b.DonHangId = o.Id AND p.TrangThai <> 'DA_HUY'
                ) portions
                OUTER APPLY (SELECT TOP (1) 1 AS HasPending FROM sales.DotGoiMon b
                    WHERE b.DonHangId = o.Id AND b.TrangThai = 'CHO_XAC_NHAN') pending
                OUTER APPLY (SELECT SUM(l.ThanhTienGoc) AS Original FROM billing.DongHoaDon l WHERE l.HoaDonId = invoice.Id) lines
                OUTER APPLY (SELECT SUM(a.SoTien) AS Amount FROM billing.DieuChinhNghiaVu a WHERE a.HoaDonId = invoice.Id) adjustments
                OUTER APPLY (SELECT SUM(w.SoTien) AS Amount FROM billing.MienThu w WHERE w.HoaDonId = invoice.Id) waivers
                OUTER APPLY (
                    SELECT SUM(CASE WHEN p.TrangThai = 'THANH_CONG' THEN p.SoTien ELSE 0 END) AS Received,
                        COUNT_BIG(CASE WHEN p.TrangThai = 'CHO_XAC_NHAN' THEN 1 END) AS Pending
                    FROM billing.ThanhToan p WHERE p.HoaDonId = invoice.Id
                ) payments
                OUTER APPLY (
                    SELECT SUM(CASE WHEN r.TrangThai = 'THANH_CONG' THEN r.SoTien ELSE 0 END) AS Returned,
                        COUNT_BIG(CASE WHEN r.TrangThai IN ('CHO_DUYET','DA_DUYET','DANG_CHI','CHO_DOI_SOAT') THEN 1 END) AS Pending
                    FROM billing.ThanhToan p JOIN billing.HoanTien r ON r.ThanhToanId = p.Id WHERE p.HoaDonId = invoice.Id
                ) refunds
            ), Classified AS (
                SELECT Id, Code, Type, TableLabel, CustomerName, Staff, CreatedAt, ItemCount,
                    CAST(CASE WHEN OrderStatus = 'HUY' OR HuyLuc IS NOT NULL THEN 0
                        WHEN InvoiceId IS NULL THEN Estimate WHEN Obligation > 0 THEN Obligation ELSE 0 END AS decimal(28,0)) AS Total,
                    CAST(CASE WHEN OrderStatus = 'MO' AND InvoiceId IS NULL AND ItemCount > 0 THEN 1 ELSE 0 END AS bit) AS IsEstimate,
                    CAST(CASE WHEN OrderStatus = 'MO' AND HasPending IS NULL AND IncompleteCount = 0
                        AND PendingRefund = 0 AND PendingTransfer = 0 AND (Obligation <= Received - Refunded OR HuyLuc IS NOT NULL)
                        THEN 1 ELSE 0 END AS bit) AS ReadyToClose,
                    CASE WHEN OrderStatus = 'DONG' THEN 'COMPLETED' WHEN OrderStatus = 'HUY' THEN 'CANCELLED'
                         WHEN HasPending = 1 THEN 'PENDING' WHEN IncompleteCount > 0 THEN 'PROCESSING' ELSE 'CHECKOUT' END AS Stage,
                    CASE WHEN PendingRefund > 0 THEN 'REFUND_PENDING'
                         WHEN Refunded > 0 AND Refunded >= Received THEN 'REFUNDED'
                         WHEN Refunded > 0 THEN 'PARTIALLY_REFUNDED'
                         WHEN OrderStatus = 'HUY' OR HuyLuc IS NOT NULL OR (InvoiceId IS NOT NULL AND Obligation <= 0) THEN 'NOT_REQUIRED'
                         WHEN PendingTransfer > 0 THEN 'TRANSFER_PENDING' WHEN Received <= 0 THEN 'UNPAID'
                         WHEN Received < Obligation THEN 'PARTIALLY_PAID' ELSE 'PAID' END AS Payment
                FROM Amounts
            ), Filtered AS (
                SELECT *, ROW_NUMBER() OVER (PARTITION BY CASE WHEN {filter.Stage} IS NULL OR Stage = {filter.Stage} THEN 1 ELSE 0 END
                    ORDER BY CASE WHEN {filter.Sort} = 'total-desc' THEN Total END DESC,
                        CASE WHEN {filter.Sort} = 'total-asc' THEN Total END ASC,
                        CASE WHEN {filter.Sort} = 'oldest' THEN CreatedAt END ASC, CreatedAt DESC, Id DESC) AS Seq
                FROM Classified WHERE ({filter.Payment} IS NULL OR Payment = {filter.Payment})
            ), Results AS (
                SELECT *, COUNT_BIG(*) OVER () AS CountTotal,
                    COUNT_BIG(CASE WHEN Stage = 'PENDING' THEN 1 END) OVER () AS CountPending,
                    COUNT_BIG(CASE WHEN Stage = 'PROCESSING' THEN 1 END) OVER () AS CountProcessing,
                    COUNT_BIG(CASE WHEN Stage = 'CHECKOUT' THEN 1 END) OVER () AS CountCheckout,
                    COUNT_BIG(CASE WHEN Stage = 'COMPLETED' THEN 1 END) OVER () AS CountCompleted,
                    COUNT_BIG(CASE WHEN Stage = 'CANCELLED' THEN 1 END) OVER () AS CountCancelled,
                    COUNT_BIG(CASE WHEN {filter.Stage} IS NULL OR Stage = {filter.Stage} THEN 1 END) OVER () AS FilteredCount
                FROM Filtered
            ), Numbered AS (
                SELECT *, ROW_NUMBER() OVER (ORDER BY Id) AS Fallback FROM Results
            )
            SELECT Id, Code, Type, TableLabel, CustomerName, Staff, CreatedAt, ItemCount, Total,
                IsEstimate, Stage, Payment, ReadyToClose, CountTotal, CountPending, CountProcessing, CountCheckout,
                CountCompleted, CountCancelled, FilteredCount,
                CAST(CASE WHEN ({filter.Stage} IS NULL OR Stage = {filter.Stage}) AND Seq > {offset}
                    AND Seq <= {offset + filter.PageSize} THEN 1 ELSE 0 END AS bit) AS InPage
            FROM Numbered
            WHERE Fallback = 1 OR (({filter.Stage} IS NULL OR Stage = {filter.Stage}) AND Seq > {offset} AND Seq <= {offset + filter.PageSize})
            ORDER BY Seq
            OPTION (RECOMPILE)
            """).ToListAsync(ct);

        var first = rows.FirstOrDefault();
        return new(rows.Where(x => x.InPage).Select(x => new OrderDirectoryItem(x.Id, x.Code, x.Type, x.TableLabel,
            x.CustomerName, x.Staff, new DateTimeOffset(x.CreatedAt, TimeSpan.Zero), x.ItemCount, x.Total,
            x.IsEstimate, x.Stage, x.Payment, x.ReadyToClose)).ToArray(), first?.FilteredCount ?? 0,
            first is null ? new(0, 0, 0, 0, 0, 0)
                : new(first.CountTotal, first.CountPending, first.CountProcessing, first.CountCheckout, first.CountCompleted, first.CountCancelled));
    }

    private static DateTime? UtcBoundary(DateOnly? date) => date?.ToDateTime(TimeOnly.MinValue).AddHours(-7);

    private static string? SearchPattern(string? value) => string.IsNullOrWhiteSpace(value) ? null :
        "%" + value.Trim().Replace("~", "~~", StringComparison.Ordinal).Replace("%", "~%", StringComparison.Ordinal)
            .Replace("_", "~_", StringComparison.Ordinal).Replace("[", "~[", StringComparison.Ordinal) + "%";

    private sealed record DirectoryRow(long Id, string Code, string Type, string? TableLabel, string? CustomerName,
        string? Staff, DateTime CreatedAt, long ItemCount, decimal Total, bool IsEstimate, string Stage,
        string Payment, bool ReadyToClose, long CountTotal, long CountPending, long CountProcessing, long CountCheckout,
        long CountCompleted, long CountCancelled, long FilteredCount, bool InPage);
}
