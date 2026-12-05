<#
.SYNOPSIS
  Áp dụng toàn bộ EF migration của các module lên database SQL Server LOCAL để chạy dự án khi phát triển.

.DESCRIPTION
  API không tự migrate khi khởi động. Script này chạy `dotnet ef database update` lần lượt cho từng module
  theo cùng thứ tự với scripts/release/export-migrations.sh (Identity trước, Reporting không có migration).
  Chạy lại nhiều lần an toàn: module đã migrate xong sẽ bị bỏ qua.

  Chỉ dùng cho máy phát triển. Script từ chối server không phải máy local trừ khi có -AllowNonLocal,
  và không bao giờ in mật khẩu.

.PARAMETER ConnectionString
  Chuỗi kết nối tới database cần migrate. Mặc định lấy biến môi trường ConnectionStrings__Restaurant,
  nếu chưa đặt thì dùng chuỗi trong src/Host/Restaurant.Api/appsettings.Development.json.

.PARAMETER AllowNonLocal
  Cho phép migrate server không phải localhost. Chỉ dùng khi chắc chắn đó là database phát triển.

.EXAMPLE
  ./scripts/Migrate-LocalDatabase.ps1

.EXAMPLE
  # SQL Server chạy trong Docker (sa) tại cổng 1433
  ./scripts/Migrate-LocalDatabase.ps1 -ConnectionString "Server=localhost,1433;Database=RestaurantManagement;User Id=sa;Password=<mat-khau>;Encrypt=True;TrustServerCertificate=True"
#>
[CmdletBinding()]
param(
    [string] $ConnectionString,
    [switch] $AllowNonLocal
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot

# Thứ tự phải khớp scripts/release/export-migrations.sh: Identity giữ khóa dùng chung, SalesDay/Catalog/Seating
# được các module sau tham chiếu. Reporting không có migration nên không nằm trong danh sách.
$modules = 'Identity', 'SalesDay', 'Catalog', 'Seating', 'Sales', 'Billing', 'Inventory', 'Fulfillment', 'Audit'

if (-not $ConnectionString) { $ConnectionString = $env:ConnectionStrings__Restaurant }
if (-not $ConnectionString) {
    $settings = Join-Path $repo 'src/Host/Restaurant.Api/appsettings.Development.json'
    $ConnectionString = (Get-Content -LiteralPath $settings -Raw | ConvertFrom-Json).ConnectionStrings.Restaurant
}
if (-not $ConnectionString) { throw 'Không tìm thấy chuỗi kết nối. Dùng -ConnectionString hoặc đặt ConnectionStrings__Restaurant.' }

try { $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder($ConnectionString) }
catch { throw 'Chuỗi kết nối không hợp lệ.' }
$server = $builder.DataSource
$database = $builder.InitialCatalog
if (-not $server -or -not $database) { throw 'Chuỗi kết nối phải có Server và Database.' }
if ($database -in 'master', 'model', 'msdb', 'tempdb') { throw "Không migrate vào database hệ thống '$database'." }

# Bỏ tiền tố giao thức (lpc:, tcp:, np:), cổng và tên instance rồi so với danh sách máy local.
$host_ = ($server -replace '^(lpc|tcp|np):', '' -replace '[\\,].*$', '').Trim().ToLowerInvariant()
$isLocal = $host_ -in 'localhost', '127.0.0.1', '::1', '.', '(local)', '(localdb)' -or $host_ -like '(localdb)*'
if (-not $isLocal -and -not $AllowNonLocal) {
    throw "Server '$server' không phải máy local. Thêm -AllowNonLocal nếu chắc chắn đây là database phát triển."
}

Write-Host "Server: $server | Database: $database"
$env:ConnectionStrings__Restaurant = $ConnectionString

Push-Location $repo
try {
    dotnet tool restore | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'dotnet tool restore thất bại.' }

    # Giống CI: khóa phiên bản theo packages.lock.json để không làm đổi lockfile khi chạy trên máy mới clone.
    dotnet restore RestaurantManagement.slnx --locked-mode
    if ($LASTEXITCODE -ne 0) { throw 'dotnet restore --locked-mode thất bại.' }

    foreach ($module in $modules) {
        $project = "src/Modules/$module/Restaurant.Modules.$module.Infrastructure"
        Write-Host "==> $module"
        dotnet ef database update --context "${module}DbContext" --project $project --startup-project $project
        if ($LASTEXITCODE -ne 0) { throw "Migration module $module thất bại (exit $LASTEXITCODE). Các module sau chưa được áp dụng." }
    }
}
finally {
    Pop-Location
}

Write-Host ''
Write-Host 'Đã áp dụng migration cho toàn bộ module.'
Write-Host 'Bước tiếp theo: đặt BootstrapAdmin__UserName/Email/Password rồi chạy'
Write-Host '  dotnet run --project src/Host/Restaurant.Api -- --bootstrap-admin'
