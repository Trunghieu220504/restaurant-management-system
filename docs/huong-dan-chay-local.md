# Chạy dự án trên máy phát triển (không dùng Docker cho ứng dụng)

Hướng dẫn này dành cho lập trình viên chạy API và web trực tiếp để sửa code. Muốn xem nhanh toàn hệ thống kèm dữ liệu mẫu,
dùng `python scripts/release/start_demo.py` (xem [hai-project-commands.md](release/hai-project-commands.md)).

API **không tự migrate** khi khởi động và **không tự tạo tài khoản**, nên database mới phải đi qua hai bước dưới đây.

## Yêu cầu

- .NET SDK theo [global.json](../global.json), Node.js 22 trở lên.
- SQL Server 2022 trên máy (Developer/Express) hoặc trong container.

SQL Server trong Docker (đổi mật khẩu, không commit):

```powershell
docker run -d --name restaurant-sql -p 1433:1433 -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD='<mat-khau-manh>' mcr.microsoft.com/mssql/server:2022-latest
$env:ConnectionStrings__Restaurant = "Server=localhost,1433;Database=RestaurantManagement;User Id=sa;Password=<mat-khau-manh>;Encrypt=True;TrustServerCertificate=True"
```

Với SQL Server cài trực tiếp trên Windows, chuỗi mặc định trong `appsettings.Development.json`
(`Server=localhost;Trusted_Connection=True`) dùng được, không cần đặt biến trên.

## 1. Migrate database

```powershell
./scripts/Migrate-LocalDatabase.ps1
```

Script restore (locked-mode) rồi chạy `dotnet ef database update` cho 9 module theo thứ tự Identity, SalesDay, Catalog,
Seating, Sales, Billing, Inventory, Fulfillment, Audit (Reporting không có migration). Chạy lại nhiều lần an toàn.
Chuỗi kết nối lấy từ tham số `-ConnectionString`, nếu không có thì từ biến `ConnectionStrings__Restaurant`, cuối cùng từ
`appsettings.Development.json`. Script từ chối server không phải máy local (trừ khi thêm `-AllowNonLocal`) và các database hệ thống.

## 2. Tạo tài khoản đầu tiên

```powershell
$env:BootstrapAdmin__UserName = "admin"
$env:BootstrapAdmin__Email    = "admin@example.invalid"
$env:BootstrapAdmin__Password = "<toi-thieu-12-ky-tu>"
dotnet run --project src/Host/Restaurant.Api -- --bootstrap-admin
Remove-Item Env:BootstrapAdmin__Password
```

Lệnh này đọc `ConnectionStrings__Restaurant` từ biến môi trường, nên đặt biến đó trong cùng cửa sổ PowerShell
(kể cả khi dùng SQL cài trực tiếp: `$env:ConnectionStrings__Restaurant = "Server=localhost;Database=RestaurantManagement;Trusted_Connection=True;Encrypt=True;TrustServerCertificate=True"`).

Tài khoản Admin chỉ quản trị tài khoản/vai trò, **không có quyền mở hoặc chốt ngày bán**. Đăng nhập bằng Admin, vào trang
Nhân sự (`/staff`) và tạo thêm tài khoản Manager (và Staff, Kitchen, Bar nếu cần) để chạy luồng vận hành.

## 3. Chạy API và web

```powershell
# Khóa ký JWT riêng cho phiên phát triển (>= 32 byte), không in hoặc commit.
$jwtBytes = New-Object byte[] 48
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($jwtBytes); $rng.Dispose()
$env:Jwt__SigningKey = [Convert]::ToBase64String($jwtBytes)
$env:Outbox__Enabled = "true"   # cần để xác nhận đợt món tạo phiếu bếp/bar
dotnet run --project src/Host/Restaurant.Api --launch-profile http --no-restore
```

```powershell
cd web
copy .env.example .env.local
npm ci
npm run dev
```

API chạy ở `http://localhost:5080`, web ở `http://localhost:3000`.

Upload ảnh món cần cấu hình Cloudflare R2 (`MenuImages__*`); không có thì chỉ chức năng upload ảnh trả `catalog.image.unconfigured`,
các chức năng khác vẫn hoạt động.
