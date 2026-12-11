using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Billing.Domain;
using Restaurant.Modules.Billing.Infrastructure.Persistence;

namespace Restaurant.Api.Modules;

public sealed record SepayStart(Guid BusinessDayId, long Amount);

/// <summary>Các trường SePay gửi khi có tiền vào tài khoản. Trường khác trong payload được bỏ qua.</summary>
public sealed record SepayWebhook(long? Id, string? Code, string? Content, string? TransferType, decimal TransferAmount);

/// <summary>Thông tin để nhân viên hiện mã QR cho khách. <c>QrUrl</c> đã mang đúng số tiền và nội dung chuyển khoản.</summary>
public sealed record SepayQr(string Code, long Amount, string QrUrl, string BankName, string AccountNumber, string AccountName);

public sealed class SepayCheckout
{
    public required string Code { get; init; }
    public long InvoiceId { get; init; }
    public long PaymentId { get; init; }
    public Guid DayId { get; init; }
    public long Amount { get; init; }
    public long? TransactionId { get; init; }
}

public sealed record SepayReviewRow(string Code, long TransactionId, long Amount, string Reason, DateTime ReceivedAt);

/// <summary>
/// Chuyển khoản ngân hàng qua SePay. Mỗi lần thu tạo một khoản <c>CHUYEN_KHOAN</c> ở trạng thái chờ xác nhận,
/// kèm mã thanh toán riêng đặt vào nội dung chuyển khoản. Khi SePay báo có tiền vào (webhook), hệ thống tìm khoản chờ
/// theo mã, so khớp số tiền rồi xác nhận qua sổ thanh toán như một lần xác nhận thủ công.
/// Mọi giao dịch không khớp (sai mã, thiếu/thừa tiền, đến muộn, trùng) không tự xác nhận mà được giữ lại cho Manager tra soát.
/// </summary>
public sealed class SepayPayments(IConfiguration config, BillingDbContext db, IBillingLedger ledger)
{
    /// <summary>Tiền tố của <c>MaThamChieuNganHang</c>. Khoản thu thủ công không được dùng tiền tố này.</summary>
    public const string ReferencePrefix = "SePay-";
    private const int CodeHexLength = 12;
    private const long MinAmount = 1_000;
    private const long MaxAmount = 500_000_000;

    private string? ApiKey => config["Sepay:ApiKey"];
    private string? BankName => config["Sepay:BankName"];
    private string? AccountNumber => config["Sepay:AccountNumber"];
    private string? AccountName => config["Sepay:AccountName"];
    private string Prefix => (config["Sepay:CodePrefix"] ?? "").Trim().ToUpperInvariant();
    private string QrBaseUrl => config["Sepay:QrBaseUrl"] is { Length: > 0 } url ? url : "https://qr.sepay.vn/img";
    private Guid ServiceActor => Guid.TryParse(config["Sepay:ServiceActorId"], out var id) ? id : Guid.Empty;

    private bool Configured => !string.IsNullOrWhiteSpace(ApiKey)
        && BankName is { Length: > 0 and <= 40 } && AccountNumber is { Length: > 0 and <= 30 } && !string.IsNullOrWhiteSpace(AccountName)
        && Regex.IsMatch(Prefix, "^[A-Z]{2,8}$") && ServiceActor != Guid.Empty
        && Uri.TryCreate(QrBaseUrl, UriKind.Absolute, out var qr) && qr.Scheme == Uri.UriSchemeHttps;

    private static IResult Problem(string code, int status = 409) =>
        Results.Problem(statusCode: status, extensions: new Dictionary<string, object?> { ["code"] = code });

    /// <summary>Đổi mã lỗi của sổ thanh toán sang trạng thái HTTP tương ứng.</summary>
    private static IResult ProblemFor(string code) => code switch
    {
        "billing.input.invalid" => Problem(code, 400),
        "billing.invoice.not_found" or "billing.payment.not_found" => Problem(code, 404),
        _ => Problem(code)
    };

    /// <summary>Phản hồi SePay yêu cầu để ngừng gửi lại webhook.</summary>
    private static IResult Ack() => Results.Json(new { success = true });

    // Mã sinh từ khóa chống trùng của yêu cầu nên gửi lại cùng khóa luôn ra cùng mã và cùng khoản chờ.
    private string CodeFor(Guid key) => Prefix + key.ToString("N")[..CodeHexLength].ToUpperInvariant();

    private Regex CodePattern => new(Regex.Escape(Prefix) + "[0-9A-F]{" + CodeHexLength + "}", RegexOptions.CultureInvariant);

    private Regex CodeShape => new("^" + CodePattern + "$", RegexOptions.CultureInvariant);

    private Task<SepayCheckout?> Checkout(string code, CancellationToken ct) => db.Database.SqlQuery<SepayCheckout>(
        $"SELECT Code, InvoiceId, PaymentId, DayId, Amount, TransactionId FROM billing.SepayCheckout WHERE Code={code}").SingleOrDefaultAsync(ct);

    public async Task<IResult> Start(long invoice, SepayStart input, Guid actor, Guid key, CancellationToken ct)
    {
        if (!Configured) return Problem("billing.sepay.unconfigured", 503);
        if (input.Amount is < MinAmount or > MaxAmount) return Problem("billing.sepay.amount", 400);
        var code = CodeFor(key);
        var collected = await ledger.CollectAsync(invoice, new(input.BusinessDayId, "CHUYEN_KHOAN", input.Amount, null, ReferencePrefix + code), actor, key, ct);
        return collected.Error != null ? ProblemFor(collected.Error) : await Resume(code, ct);
    }

    /// <summary>Dựng lại QR của một khoản đang chờ, dùng khi nhân viên tải lại trang hoặc mất kết nối giữa chừng.</summary>
    public async Task<IResult> Resume(string code, CancellationToken ct)
    {
        if (!Configured) return Problem("billing.sepay.unconfigured", 503);
        code = code.ToUpperInvariant();
        if (!CodeShape.IsMatch(code)) return Results.NotFound();
        var reference = ReferencePrefix + code;
        var payments = await db.Set<ThanhToan>().AsNoTracking()
            .Where(p => p.MaThamChieuNganHang == reference && p.PhuongThuc == "CHUYEN_KHOAN").Take(2).ToListAsync(ct);
        if (payments.Count == 0) return Results.NotFound();
        if (payments.Count > 1) return Problem("billing.sepay.code_conflict");
        var payment = payments[0];
        if (payment.TrangThai != "CHO_XAC_NHAN") return Problem("billing.payment.not_pending");
        var amount = (long)payment.SoTien;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO billing.SepayCheckout(Code,InvoiceId,PaymentId,DayId,Amount)
            SELECT {code},{payment.HoaDonId},{payment.Id},{payment.NgayBanId},{amount}
            WHERE NOT EXISTS (SELECT 1 FROM billing.SepayCheckout WITH(UPDLOCK,HOLDLOCK) WHERE Code={code})
            """, ct);
        var row = (await Checkout(code, ct))!;
        if (row.PaymentId != payment.Id) return Problem("billing.sepay.code_conflict");
        return Results.Ok(BuildQr(code, row.Amount));
    }

    private SepayQr BuildQr(string code, long amount) => new(code, amount,
        $"{QrBaseUrl}?acc={Uri.EscapeDataString(AccountNumber!)}&bank={Uri.EscapeDataString(BankName!)}&amount={amount}&des={Uri.EscapeDataString(code)}&template=compact",
        BankName!, AccountNumber!, AccountName!);

    public async Task<IResult> Notify(SepayWebhook n, string? authorization, CancellationToken ct)
    {
        if (!Configured) return Problem("billing.sepay.unconfigured", 503);
        if (!KeyMatches(authorization)) return Results.Unauthorized();
        if (n.Id is not { } id || id < 0) return Results.BadRequest();
        // SePay's dashboard uses zero for a sample event. Acknowledge it without touching the ledger.
        if (id == 0) return Ack();
        // Tiền ra khỏi tài khoản không liên quan đến thu tiền của khách.
        if (!string.Equals(n.TransferType, "in", StringComparison.OrdinalIgnoreCase)) return Ack();

        var amount = decimal.ToInt64(decimal.Truncate(n.TransferAmount));
        var code = ExtractCode(n);
        if (code is null) return await Review(Excerpt(n.Content), id, amount, "wrong_code", ct);
        var row = await Checkout(code, ct);
        if (row is null) return await Review(code, id, amount, "wrong_code", ct);
        if (n.TransferAmount != row.Amount) return await Review(code, id, amount, n.TransferAmount < row.Amount ? "underpaid" : "overpaid", ct);
        return await Confirm(row, id, ct);
    }

    private bool KeyMatches(string? header)
    {
        const string scheme = "Apikey ";
        if (header is null || !header.StartsWith(scheme, StringComparison.OrdinalIgnoreCase)) return false;
        var given = SHA256.HashData(Encoding.UTF8.GetBytes(header[scheme.Length..].Trim()));
        return CryptographicOperations.FixedTimeEquals(given, SHA256.HashData(Encoding.UTF8.GetBytes(ApiKey!)));
    }

    /// <summary>Ưu tiên mã SePay đã tách sẵn; nếu thiếu thì tìm mã của hệ thống trong nội dung chuyển khoản (ngân hàng có thể đổi hoa/thường).</summary>
    private string? ExtractCode(SepayWebhook n)
    {
        foreach (var text in new[] { n.Code, n.Content })
            if (text is not null && CodePattern.Match(text.ToUpperInvariant()) is { Success: true } match) return match.Value;
        return null;
    }

    private static string Excerpt(string? text) => string.IsNullOrWhiteSpace(text) ? "(không có nội dung)" : text.Trim()[..Math.Min(text.Trim().Length, 200)];

    private async Task<IResult> Confirm(SepayCheckout order, long transaction, CancellationToken ct)
    {
        // Mỗi giao dịch SePay chỉ được gắn với một khoản chờ. SePay gửi lại webhook (cùng mã giao dịch) thì đi tiếp và nhận kết quả cũ.
        var claimed = await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE billing.SepayCheckout SET TransactionId={transaction}
            WHERE Code={order.Code} AND (TransactionId IS NULL OR TransactionId={transaction})
            AND NOT EXISTS (SELECT 1 FROM billing.SepayCheckout WITH(UPDLOCK,HOLDLOCK) WHERE TransactionId={transaction} AND Code<>{order.Code})
            """, ct);
        if (claimed != 1) return await Review(order.Code, transaction, order.Amount, "duplicate", ct);
        var key = new Guid(SHA256.HashData(Encoding.UTF8.GetBytes("sepay-confirm:" + order.Code))[..16]);
        var result = await ledger.DecideAsync(order.InvoiceId, order.PaymentId, new(order.DayId), true, ServiceActor, key, ct);
        // Tiền đã vào nhưng khoản chờ không còn xác nhận được (đã hủy, đã xác nhận tay, đơn/ngày đã đóng, số phải thu đã giảm).
        if (result.Error is "billing.payment.not_pending" or "billing.invoice.closed" or "salesday.day.not_open" or "billing.amount.exceeds_available")
            return await Review(order.Code, transaction, order.Amount, "late", ct);
        // Lỗi khác (ví dụ tranh chấp khóa) trả mã lỗi để SePay gửi lại sau.
        return result.Error == null ? Ack() : ProblemFor(result.Error);
    }

    private async Task<IResult> Review(string code, long transaction, long amount, string reason, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO billing.SepayReview(Code,TransactionId,Amount,Reason)
            SELECT {code},{transaction},{amount},{reason}
            WHERE NOT EXISTS (SELECT 1 FROM billing.SepayReview WITH(UPDLOCK,HOLDLOCK)
              WHERE Code={code} AND TransactionId={transaction} AND Amount={amount} AND Reason={reason})
            """, ct);
        return Ack();
    }

    public static void Map(IEndpointRouteBuilder routes)
    {
        routes.MapPost("/api/billing/invoices/{id:long}/sepay", (long id, SepayStart body, HttpContext http, SepayPayments service, CancellationToken ct) =>
            Guid.TryParse(http.Request.Headers["Idempotency-Key"], out var key) && key != Guid.Empty && Guid.TryParse(http.User.FindFirst("sub")?.Value, out var actor)
                ? service.Start(id, body, actor, key, ct) : Task.FromResult<IResult>(Results.BadRequest()))
            .RequireAuthorization(p => p.RequireClaim("permission", "billing.payments.collect"));
        routes.MapGet("/api/billing/sepay/reviews", (BillingDbContext db, CancellationToken ct) => db.Database.SqlQuery<SepayReviewRow>(
            $"SELECT TOP (100) Code,TransactionId,Amount,Reason,ReceivedAt FROM billing.SepayReview ORDER BY ReceivedAt DESC").ToListAsync(ct))
            .RequireAuthorization(p => p.RequireRole("Manager"));
        routes.MapGet("/api/billing/sepay/{code}", (string code, SepayPayments service, CancellationToken ct) => service.Resume(code, ct))
            .RequireAuthorization(p => p.RequireClaim("permission", "billing.payments.collect"));
        routes.MapPost("/api/billing/sepay/webhook", (SepayWebhook body, [FromHeader(Name = "Authorization")] string? authorization, SepayPayments service, CancellationToken ct) =>
            service.Notify(body, authorization, ct)).AllowAnonymous();
    }
}
