using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Restaurant.Modules.Catalog.Infrastructure.Persistence.Migrations;

[DbContext(typeof(CatalogDbContext))]
[Migration("20261206120000_GroupDemoMenuItems")]
public sealed class GroupDemoMenuItems : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DECLARE @moves TABLE (ItemId uniqueidentifier PRIMARY KEY, GroupName nvarchar(200));
            INSERT INTO @moves (ItemId, GroupName)
            SELECT item.Id, target.GroupName
            FROM catalog.Mon AS item
            JOIN catalog.NhomMon AS source ON source.Id = item.NhomMonId
            JOIN (VALUES
                ('f5a78aa3-22e4-4a8d-9755-c324e65186f0', 'f5810bef-5afb-467a-bc77-4a8d05932440', N'Món chính'),
                ('b8d25103-cb8d-40ba-bce0-08fae509d0f7', 'f5810bef-5afb-467a-bc77-4a8d05932440', N'Món chính'),
                ('7956d9dc-4e23-43ef-b260-b6d18c3d7263', 'f5810bef-5afb-467a-bc77-4a8d05932440', N'Đồ uống'),
                ('b261a1ee-28a0-4fde-b578-823f6c1d7a6c', 'f5810bef-5afb-467a-bc77-4a8d05932440', N'Đồ uống'),
                ('3eafcf5b-4840-4e4d-8b52-be9d61ed1d3b', 'c2337900-0f80-45a2-a280-861aae162d70', N'Món chính'),
                ('2c42f729-67e6-414b-8f61-b83dd06a87b2', 'c2337900-0f80-45a2-a280-861aae162d70', N'Món chính'),
                ('1b843248-9f68-4d13-9a66-313efcbe2275', 'c2337900-0f80-45a2-a280-861aae162d70', N'Món chính'),
                ('81dee10c-1578-4d5c-8b85-e4c943e766d5', 'c2337900-0f80-45a2-a280-861aae162d70', N'Đồ uống')
            ) AS target (ItemId, SourceGroupId, GroupName)
                ON item.Id = CONVERT(uniqueidentifier, target.ItemId)
                AND source.Id = CONVERT(uniqueidentifier, target.SourceGroupId)
            WHERE item.HoatDong = 1 AND source.HoatDong = 1
                AND source.Ten COLLATE Latin1_General_100_BIN2 IN (N'Mô phỏng quán ăn 05/12 - UAT05', N'Kiểm thử QR');

            INSERT INTO catalog.NhomMon (Id, Ten, ThuTu, HoatDong)
            SELECT NEWID(), names.GroupName, names.SortOrder, 1
            FROM (VALUES (N'Món chính', 10), (N'Đồ uống', 20)) AS names (GroupName, SortOrder)
            WHERE EXISTS (SELECT 1 FROM @moves WHERE GroupName = names.GroupName)
                AND NOT EXISTS (
                    SELECT 1 FROM catalog.NhomMon
                    WHERE HoatDong = 1 AND Ten COLLATE Latin1_General_100_BIN2 = names.GroupName
                );

            UPDATE item
            SET NhomMonId = destination.Id
            FROM catalog.Mon AS item
            JOIN @moves AS move ON move.ItemId = item.Id
            CROSS APPLY (
                SELECT TOP (1) Id FROM catalog.NhomMon
                WHERE HoatDong = 1 AND Ten COLLATE Latin1_General_100_BIN2 = move.GroupName
                ORDER BY ThuTu, Id
            ) AS destination;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // The categories remain valid for earlier application versions.
    }
}
