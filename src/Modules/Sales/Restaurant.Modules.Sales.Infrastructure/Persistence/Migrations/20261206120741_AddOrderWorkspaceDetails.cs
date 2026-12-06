using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Restaurant.Modules.Sales.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOrderWorkspaceDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DauVanTayTao",
                schema: "sales",
                table: "DonHang",
                type: "varchar(64)",
                unicode: false,
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "GhiChu",
                schema: "sales",
                table: "DonHang",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SoDienThoaiKhach",
                schema: "sales",
                table: "DonHang",
                type: "varchar(16)",
                unicode: false,
                maxLength: 16,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_DonHang_TaoLuc_Id",
                schema: "sales",
                table: "DonHang",
                columns: new[] { "TaoLuc", "Id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_DonHang_TaoLuc_Id",
                schema: "sales",
                table: "DonHang");

            migrationBuilder.DropColumn(
                name: "DauVanTayTao",
                schema: "sales",
                table: "DonHang");

            migrationBuilder.DropColumn(
                name: "GhiChu",
                schema: "sales",
                table: "DonHang");

            migrationBuilder.DropColumn(
                name: "SoDienThoaiKhach",
                schema: "sales",
                table: "DonHang");
        }
    }
}
