using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Restaurant.Modules.Sales.Infrastructure.Persistence.Migrations;

// A bounded draft (at most 30 portions) is versioned and replaced as one unit.
// As with DonHang, PhienSuDungId is a logical reference to the Seating module.
[DbContext(typeof(SalesDbContext))]
[Migration("20261211000100_GuestCarts")]
public sealed class GuestCarts : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE sales.GioHangKhach (
            PhienSuDungId bigint NOT NULL PRIMARY KEY CHECK (PhienSuDungId > 0),
            Revision uniqueidentifier NOT NULL,
            Items nvarchar(max) NOT NULL CHECK (ISJSON(Items) = 1),
            UpdatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        throw new NotSupportedException("Preserve session carts. Roll back the application independently.");
}
