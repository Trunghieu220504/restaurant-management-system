using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Restaurant.Modules.Billing.Infrastructure.Persistence.Migrations;

[DbContext(typeof(BillingDbContext))]
[Migration("20261206000200_MomoReview")]
public sealed class MomoReview : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE billing.MomoReview (
            OrderId nvarchar(200) NOT NULL,
            TransactionId bigint NOT NULL,
            Amount bigint NOT NULL,
            Reason varchar(64) NOT NULL,
            ReceivedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
            PRIMARY KEY(OrderId, TransactionId, Amount, Reason)
        );
        """);
    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE billing.MomoReview");
}
