using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Restaurant.Modules.Billing.Infrastructure.Persistence.Migrations;

/// <summary>
/// Bảng chuyển khoản SePay. Hai bảng được truy cập bằng SQL thuần nên không đổi snapshot của <c>BillingDbContext</c>.
/// <c>SepayCheckout</c>: mã thanh toán → khoản chờ; <c>TransactionId</c> (mã giao dịch SePay) chỉ được gắn một lần.
/// <c>SepayReview</c>: giao dịch tiền vào không tự xác nhận được, chờ Manager tra soát.
/// </summary>
[DbContext(typeof(BillingDbContext))]
[Migration("20261207000100_SepayCheckout")]
public sealed class SepayTables : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE billing.SepayCheckout (
            Code varchar(32) NOT NULL PRIMARY KEY,
            InvoiceId bigint NOT NULL REFERENCES billing.HoaDon(Id),
            PaymentId bigint NOT NULL UNIQUE REFERENCES billing.ThanhToan(Id),
            DayId uniqueidentifier NOT NULL,
            Amount bigint NOT NULL CHECK (Amount > 0),
            TransactionId bigint NULL,
            CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
        );
        CREATE UNIQUE INDEX UX_SepayCheckout_Transaction ON billing.SepayCheckout(TransactionId) WHERE TransactionId IS NOT NULL;
        CREATE TABLE billing.SepayReview (
            Code nvarchar(200) NOT NULL,
            TransactionId bigint NOT NULL,
            Amount bigint NOT NULL,
            Reason varchar(64) NOT NULL,
            ReceivedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
            PRIMARY KEY(Code, TransactionId, Amount, Reason)
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE billing.SepayReview;
        DROP TABLE billing.SepayCheckout;
        """);
}
