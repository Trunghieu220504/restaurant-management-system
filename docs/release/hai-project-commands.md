# Chạy dự án, triển khai staging và cấu hình Cloudflare

## 1. Chạy trên Windows

Cài Git, Python, Docker Desktop, .NET SDK theo `global.json` và Node.js 22 như GitHub CI. Mở Docker Desktop trước khi chạy demo hoặc Jenkins.

```powershell
git clone https://github.com/Trunghieu220504/restaurant-management-system.git
cd restaurant-management-system
git fetch origin
git switch --track origin/feature/hai-week7-qr-ordering
git config --local user.name Hai249
git config --local user.email "EMAIL_DA_XAC_MINH_TREN_GITHUB"
python scripts/release/start_demo.py
```

Nếu đã có nhánh local, dùng `git switch feature/hai-week7-qr-ordering` và `git pull --ff-only origin feature/hai-week7-qr-ordering`. Demo chạy ở `http://localhost:3187` và tạo tài khoản qua `artifacts/hai-live-demo/credentials.json`. File này chứa mật khẩu riêng của demo.

```powershell
dotnet restore RestaurantManagement.slnx
dotnet build RestaurantManagement.slnx --no-restore
python scripts/release/test_sql_local.py --filter FullyQualifiedName~GuestOrdersSqlServerTests
npm --prefix web ci
npm --prefix web test
npm --prefix web run build
npm --prefix web run gen:api
```

Dùng `gen:api` khi OpenAPI thay đổi. Dừng demo bằng lệnh sau khi cần nhường tài nguyên cho Jenkins.

```powershell
docker compose --env-file artifacts/hai-live-demo/runtime.env -f infra/compose.demo.yml stop
```

## 2. GitHub, Jenkins và staging

Kiểm tên author và committer trước khi push. Tài khoản GitHub xác thực khi push cũng phải là `Hai249`.

```powershell
git log -1 --format='%h %an %cn %s'
git push https://github.com/Trunghieu220504/restaurant-management-system.git HEAD:refs/heads/feature/hai-week7-qr-ordering
docker ps --format '{{.Names}}'
```

Mở Jenkins ở `http://localhost:8080`, vào job **restaurant-deployment → staging** và nhập `RELEASE_REVISION` là SHA đầy đủ của bản cần kiểm thử. Khi Jenkins đã tải gói, chủ VPS có thể cho phép đúng SHA. [Quy trình Jenkins](hai-jenkins-auto-deploy.md)

```powershell
ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -i "$env:USERPROFILE\.ssh\restaurant-staging" deploy@103.69.97.224
```

Trong phiên SSH, thay chuỗi mẫu bằng SHA đầy đủ đã review rồi chạy từng lệnh.

```bash
sha='SHA_COMMIT_DU_40_KY_TU'
printf '%s\n' "$sha" | sudo tee -a /usr/local/lib/restaurant-ci/approved-revisions >/dev/null
sudo -n /usr/local/sbin/restaurant-ci-deploy "$sha"
```

Từ máy local, kiểm trạng thái sau khi deploy.

```powershell
python scripts/release/smoke.py https://staging.quanlynh.id.vn --output artifacts/release/staging-smoke.json
```

## 3. Tên miền staging trên Cloudflare

Từ ngày 02/12/2026, Cloudflare quản lý DNS của `quanlynh.id.vn`. `demo.quanlynh.id.vn` trỏ tới `103.69.97.224` ở chế độ **DNS only**. HTTPS, đăng nhập, làm mới phiên, WebSocket và luồng QR đã được kiểm tra trên địa chỉ mới. Staging phục vụ ở cả `https://demo.quanlynh.id.vn` và `https://staging.quanlynh.id.vn`.

Certbot dùng cùng chứng chỉ cho hai tên miền. Chứng chỉ hiện tại hết hạn 02/03/2027 và dùng lịch gia hạn hiện có trên VPS. Hai bản ghi MX vẫn trỏ đến máy chủ email cũ.

```powershell
Resolve-DnsName quanlynh.id.vn -Type NS -DnsOnly
Resolve-DnsName demo.quanlynh.id.vn -Type A -DnsOnly
python scripts/release/smoke.py https://demo.quanlynh.id.vn --output artifacts/release/demo-domain-https-smoke.json
```

### Thiết lập `quảnlýnhàhàng.vn` nếu cần sau này

Tên miền viết liền là `quảnlýnhàhàng.vn`. Dạng ASCII để cấu hình là `xn--qunlnhhng-v1ab75aj615a.vn`. Tra cứu và đăng ký qua nhà đăng ký tên miền .vn nếu tên còn trống. [VNNIC](https://www.vnnic.vn/vi/ten-mien-vn/danh-cho-chu-the/dang-ky-ten-mien/huong-dan-dang-ky-ten-mien)

1. Tạo tài khoản Cloudflare và xác minh email. Trong mục **Domains**, chọn **Onboard a domain**, nhập tên miền đã đăng ký và xem lại các bản ghi DNS. [Thiết lập zone Cloudflare](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/)
2. Tại nhà đăng ký tên miền mới, điền hai nameserver Cloudflare cấp cho zone đó. Đợi trạng thái **Active**. [Đổi nameserver](https://developers.cloudflare.com/dns/nameservers/update-nameservers/)
3. Thêm bản ghi `A` tên `@`, trỏ về VPS `103.69.97.224`. Đặt **DNS only** trong lúc cấu hình virtual host Nginx và chứng chỉ TLS cho tên mới. Giữ đường dẫn `/api/` và `/hubs/` trên cùng site, cùng cấu hình WebSocket và xác thực qua Nginx.
4. Kiểm TLS ở origin cho máy chủ mới, sau đó bật **Proxied** và chế độ **Full (strict)**. Kiểm lại HTTPS, đăng nhập, làm mới phiên, WebSocket và QR trước khi dùng tên mới để nghiệm thu. [Proxy DNS](https://developers.cloudflare.com/dns/proxy-status/) · [Full (strict)](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/)
5. Frontend, API và SQL Server chạy trên VPS. Nếu thiết lập khôi phục tuần 7, tạo bucket R2 riêng tư cho sao lưu và cấp quyền đọc/ghi giới hạn cho đúng bucket. [Tạo bucket R2](https://developers.cloudflare.com/r2/buckets/create-buckets/) · [Runbook sao lưu](hai-operations-runbook.md#r2-sao-lưu-và-khôi-phục)

```powershell
$site = 'xn--qunlnhhng-v1ab75aj615a.vn'
Resolve-DnsName $site -Type NS -DnsOnly
Resolve-DnsName $site -Type A -DnsOnly
curl.exe -fsS "https://$site/health/ready"
python scripts/release/smoke.py "https://$site" --output artifacts/release/new-domain-smoke.json
```

## 4. Đổi thông tin đăng nhập

Trong ứng dụng đã triển khai tính năng đổi tên, đăng nhập rồi vào **Hồ sơ → Đổi mật khẩu** hoặc `/profile/password`. Nhập mật khẩu hiện tại, mật khẩu mới và tên đăng nhập mới nếu cần. Lần đổi thành công thu hồi các phiên đang mở. Lưu thông tin mới trong kho mật khẩu riêng trước khi đăng nhập lại.

Quản trị viên có thể đặt lại mật khẩu cho tài khoản khác trong chức năng quản lý tài khoản. Quản lý chỉ quản lý các vai trò trực thuộc như Nhân viên, Bếp và Bar. [Hợp đồng Identity](../api/identity-contract.md)

Runner SignalR đọc tài khoản staging từ file private. Nếu tên của Nhân viên đã đổi, đặt `HAI_STAGING_STAFF_USER` theo tên đăng nhập mới trước khi chạy. [Cách chạy kiểm thử SignalR](hai-operations-runbook.md#giám-sát-realtime-bảo-mật-và-hiệu-năng)
