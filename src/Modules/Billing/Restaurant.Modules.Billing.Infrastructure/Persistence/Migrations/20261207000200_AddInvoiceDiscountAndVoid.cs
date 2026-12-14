using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Restaurant.Modules.Billing.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddInvoiceDiscountAndVoid : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "GiaTriGiamGia",
                schema: "billing",
                table: "HoaDon",
                type: "decimal(20,2)",
                precision: 20,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<DateTime>(
                name: "HuyLuc",
                schema: "billing",
                table: "HoaDon",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "KieuGiamGia",
                schema: "billing",
                table: "HoaDon",
                type: "varchar(7)",
                unicode: false,
                maxLength: 7,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "SoTienGiamGia",
                schema: "billing",
                table: "HoaDon",
                type: "decimal(18,0)",
                precision: 18,
                scale: 0,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddCheckConstraint(
                name: "CK_HoaDon_GiamGia",
                schema: "billing",
                table: "HoaDon",
                sql: "[SoTienGiamGia] >= 0 AND (([KieuGiamGia] IS NULL AND [GiaTriGiamGia] = 0 AND [SoTienGiamGia] = 0) OR ([KieuGiamGia] IS NOT NULL AND (([KieuGiamGia] = 'VND' AND [GiaTriGiamGia] > 0 AND [GiaTriGiamGia] = FLOOR([GiaTriGiamGia])) OR ([KieuGiamGia] = 'PERCENT' AND [GiaTriGiamGia] > 0 AND [GiaTriGiamGia] <= 100))))");

            migrationBuilder.AddCheckConstraint(
                name: "CK_HoaDon_HuyLuc",
                schema: "billing",
                table: "HoaDon",
                sql: "[HuyLuc] IS NULL OR ([DongLuc] IS NOT NULL AND [HuyLuc] = [DongLuc])");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_HoaDon_GiamGia",
                schema: "billing",
                table: "HoaDon");

            migrationBuilder.DropCheckConstraint(
                name: "CK_HoaDon_HuyLuc",
                schema: "billing",
                table: "HoaDon");

            migrationBuilder.DropColumn(
                name: "GiaTriGiamGia",
                schema: "billing",
                table: "HoaDon");

            migrationBuilder.DropColumn(
                name: "HuyLuc",
                schema: "billing",
                table: "HoaDon");

            migrationBuilder.DropColumn(
                name: "KieuGiamGia",
                schema: "billing",
                table: "HoaDon");

            migrationBuilder.DropColumn(
                name: "SoTienGiamGia",
                schema: "billing",
                table: "HoaDon");
        }
    }
}
