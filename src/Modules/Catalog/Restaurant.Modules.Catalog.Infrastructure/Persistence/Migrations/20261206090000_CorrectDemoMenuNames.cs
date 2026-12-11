using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Restaurant.Modules.Catalog.Infrastructure.Persistence.Migrations;

[DbContext(typeof(CatalogDbContext))]
[Migration("20261206090000_CorrectDemoMenuNames")]
public sealed class CorrectDemoMenuNames : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            UPDATE item
            SET Ten = names.CorrectName
            FROM catalog.Mon AS item
            JOIN (VALUES
                ('b8d25103-cb8d-40ba-bce0-08fae509d0f7', N'Cơm gà nướng UAT05', N'Cơm gà nướng'),
                ('7956d9dc-4e23-43ef-b260-b6d18c3d7263', N'Nước cam UAT05', N'Nước cam'),
                ('b261a1ee-28a0-4fde-b578-823f6c1d7a6c', N'Trà tắc UAT05', N'Trà tắc'),
                ('3eafcf5b-4840-4e4d-8b52-be9d61ed1d3b', N'bún bò', N'Bún bò'),
                ('2c42f729-67e6-414b-8f61-b83dd06a87b2', N'bún boà huế', N'Bún bò Huế'),
                ('1b843248-9f68-4d13-9a66-313efcbe2275', N'cơm rag dưa bò', N'Cơm rang dưa bò'),
                ('81dee10c-1578-4d5c-8b85-e4c943e766d5', N'Trà đá kiểm thử QR', N'Trà đá')
            ) AS names (Id, PreviousName, CorrectName)
                ON item.Id = CONVERT(uniqueidentifier, names.Id)
            WHERE item.Ten COLLATE Latin1_General_100_BIN2 = names.PreviousName;

            UPDATE catalog.BienThe
            SET Ten = N'Dưa bò xào chung'
            WHERE Id = 'ee0d083e-61f1-490d-abf4-babcd5e5f4f2'
                AND MonId = '1b843248-9f68-4d13-9a66-313efcbe2275'
                AND Ten COLLATE Latin1_General_100_BIN2 = N'dưa bò xào chung';
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // The corrected names are valid with earlier application versions.
    }
}
