using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Restaurant.Api.Modules;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Billing.Domain;
using Restaurant.Modules.Billing.Infrastructure.Persistence;
using Xunit;

namespace Restaurant.IntegrationTests;

public sealed class SepayBillingSqlServerTests : DayLedgerSqlFixture
{
    private const string ApiKey = "test-only-key";

    private static int Status(IResult result) => ((IStatusCodeHttpResult)result).StatusCode ?? 200;

    private static SepayQr Qr(IResult result) => Assert.IsType<Ok<SepayQr>>(result).Value!;

    [SqlServerFact]
    public async Task Webhook_confirms_only_exact_amount_once_and_sends_everything_else_to_review()
    {
        await using var scope = services!.CreateAsyncScope();
        var p = scope.ServiceProvider;
        var cfg = p.GetRequiredService<IConfiguration>();
        cfg["Sepay:ApiKey"] = ApiKey;
        cfg["Sepay:BankName"] = "MBBank";
        cfg["Sepay:AccountNumber"] = "0123456789";
        cfg["Sepay:AccountName"] = "NGUYEN VAN A";
        cfg["Sepay:CodePrefix"] = "TEST";
        cfg["Sepay:ServiceActorId"] = Guid.NewGuid().ToString();
        var db = p.GetRequiredService<BillingDbContext>();
        var invoice = new HoaDon { DonHangId = 1, MaHoaDon = "HD-1", NgayBanLapId = day, TaoLuc = DateTime.UtcNow };
        db.Add(invoice);
        await db.SaveChangesAsync();
        db.Add(new DongHoaDon { HoaDonId = invoice.Id, ChiTietDonId = 1, TenMonChot = "Tea", ThanhTienGoc = 10000 });
        await db.SaveChangesAsync();
        var ledger = p.GetRequiredService<IBillingLedger>();
        var sepay = p.GetRequiredService<SepayPayments>();
        string Auth(string key = ApiKey) => "Apikey " + key;
        SepayWebhook Transfer(long id, string content, decimal amount, string type = "in") => new(id, null, content, type, amount);

        // Amount bounds are checked before anything is created.
        Assert.Equal(400, Status(await sepay.Start(invoice.Id, new(day, 500), actor, Guid.NewGuid(), default)));

        // The QR carries the amount of this payment, not a fixed one.
        var key = Guid.NewGuid();
        var qr = Qr(await sepay.Start(invoice.Id, new(day, 10000), actor, key, default));
        Assert.Equal(10000, qr.Amount);
        Assert.StartsWith("TEST", qr.Code);
        Assert.Contains("amount=10000", qr.QrUrl);
        Assert.Contains("des=" + qr.Code, qr.QrUrl);
        Assert.Contains("acc=0123456789", qr.QrUrl);
        Assert.Equal(10000, (await ledger.FindAsync(invoice.Id, default))!.Reserved);

        // Retrying the same request and reopening the QR both return the same pending payment.
        Assert.Equal(qr, Qr(await sepay.Start(invoice.Id, new(day, 10000), actor, key, default)));
        Assert.Equal(qr, Qr(await sepay.Resume(qr.Code.ToLowerInvariant(), default)));
        Assert.Single((await ledger.FindAsync(invoice.Id, default))!.Payments);
        Assert.Equal(404, Status(await sepay.Resume("TEST000000000000", default)));
        Assert.Equal(404, Status(await sepay.Resume("not-a-code", default)));

        // Authentication.
        var good = Transfer(101, "MBVCB.1 " + qr.Code.ToLowerInvariant() + " chuyen tien", 10000);
        Assert.Equal(401, Status(await sepay.Notify(good, null, default)));
        Assert.Equal(401, Status(await sepay.Notify(good, Auth("wrong"), default)));
        Assert.Equal(401, Status(await sepay.Notify(good, ApiKey, default)));

        // An authenticated dashboard sample never confirms a pending payment, even if its code and amount match.
        var sample = Transfer(0, qr.Code, 10000);
        Assert.Equal(401, Status(await sepay.Notify(sample, Auth("wrong"), default)));
        Assert.Equal(200, Status(await sepay.Notify(sample, Auth(), default)));
        Assert.Equal(400, Status(await sepay.Notify(sample with { Id = null }, Auth(), default)));
        Assert.Equal(400, Status(await sepay.Notify(sample with { Id = -1 }, Auth(), default)));
        Assert.Equal(10000, (await ledger.FindAsync(invoice.Id, default))!.Due);
        Assert.Equal(0, await db.Database.SqlQuery<int>($"SELECT COUNT(*) AS Value FROM billing.SepayReview").SingleAsync());

        // Money going out, short, excess and unknown-code transfers never confirm.
        Assert.Equal(200, Status(await sepay.Notify(Transfer(90, qr.Code, 10000, "out"), Auth(), default)));
        Assert.Equal(200, Status(await sepay.Notify(Transfer(91, qr.Code, 9000), Auth(), default)));
        Assert.Equal(200, Status(await sepay.Notify(Transfer(92, qr.Code, 11000), Auth(), default)));
        Assert.Equal(200, Status(await sepay.Notify(Transfer(93, "TEST000000000000", 10000), Auth(), default)));
        Assert.Equal(200, Status(await sepay.Notify(Transfer(94, "khong co ma", 10000), Auth(), default)));
        Assert.Equal(10000, (await ledger.FindAsync(invoice.Id, default))!.Due);

        // The exact amount confirms once; SePay retries and another transfer with the same code do not pay twice.
        Assert.Equal(200, Status(await sepay.Notify(good, Auth(), default)));
        Assert.Equal(200, Status(await sepay.Notify(good, Auth(), default)));
        Assert.Equal(200, Status(await sepay.Notify(Transfer(102, qr.Code, 10000), Auth(), default)));
        var bill = (await ledger.FindAsync(invoice.Id, default))!;
        Assert.Equal(0, bill.Due);
        Assert.Single(bill.Documents);
        Assert.Equal(1, await db.Database.SqlQuery<int>($"SELECT COUNT(*) AS Value FROM audit.NhatKy WHERE Action='billing.transfer.confirmed'").SingleAsync());
        Assert.Equal(409, Status(await sepay.Resume(qr.Code, default)));
        Assert.Equal(
            ["duplicate", "overpaid", "underpaid", "wrong_code", "wrong_code"],
            await db.Database.SqlQuery<string>($"SELECT Reason AS Value FROM billing.SepayReview ORDER BY Reason, Code").ToListAsync());

        // A transfer arriving after staff confirmed the payment by hand is held for review, not applied twice.
        db.Add(new DongHoaDon { HoaDonId = invoice.Id, ChiTietDonId = 2, TenMonChot = "Tea", ThanhTienGoc = 5000 });
        await db.SaveChangesAsync();
        var late = Qr(await sepay.Start(invoice.Id, new(day, 5000), actor, Guid.NewGuid(), default));
        var pending = (await ledger.FindAsync(invoice.Id, default))!.Payments.Single(x => x.Status == "CHO_XAC_NHAN");
        Assert.Null((await ledger.DecideAsync(invoice.Id, pending.Id, new(day), true, actor, Guid.NewGuid(), default)).Error);
        Assert.Equal(200, Status(await sepay.Notify(Transfer(103, late.Code, 5000), Auth(), default)));
        Assert.Equal(2, (await ledger.FindAsync(invoice.Id, default))!.Documents.Count);
        Assert.Equal(1, await db.Database.SqlQuery<int>($"SELECT COUNT(*) AS Value FROM billing.SepayReview WHERE Reason='late' AND Code={late.Code}").SingleAsync());
    }

    [SqlServerFact]
    public async Task Start_reports_missing_configuration()
    {
        await using var scope = services!.CreateAsyncScope();
        var cfg = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        cfg["Sepay:ApiKey"] = "";
        var sepay = scope.ServiceProvider.GetRequiredService<SepayPayments>();
        Assert.Equal(503, Status(await sepay.Start(1, new(day, 10000), actor, Guid.NewGuid(), default)));
        Assert.Equal(503, Status(await sepay.Notify(new(1, null, "x", "in", 1000), "Apikey x", default)));
    }
}
