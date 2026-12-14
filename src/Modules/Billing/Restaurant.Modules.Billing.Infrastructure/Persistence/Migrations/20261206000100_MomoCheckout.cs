using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Restaurant.Modules.Billing.Infrastructure.Persistence.Migrations;

[DbContext(typeof(BillingDbContext))]
[Migration("20261206000100_MomoCheckout")]
public sealed class MomoCheckout : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE billing.MomoCheckout (
            OrderId varchar(32) PRIMARY KEY,
            InvoiceId bigint NOT NULL REFERENCES billing.HoaDon(Id),
            PaymentId bigint NOT NULL UNIQUE REFERENCES billing.ThanhToan(Id),
            DayId uniqueidentifier NOT NULL,
            Amount bigint NOT NULL CHECK (Amount > 0),
            PayUrl nvarchar(2048) NULL,
            TransactionId bigint NULL,
            CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
        );
        CREATE UNIQUE INDEX UX_MomoCheckout_Transaction ON billing.MomoCheckout(TransactionId) WHERE TransactionId IS NOT NULL;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE billing.MomoCheckout");
}
