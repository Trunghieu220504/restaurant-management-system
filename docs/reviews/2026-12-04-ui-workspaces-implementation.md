# Triển khai giao diện vận hành theo vai trò

Ngày kiểm chứng: 04/12/2026. Nhánh tách từ `origin/develop` tại
`08f8e736bd769c58879107530c4ce83b081b6c64`, bao gồm sửa lỗi backend của PR #136
và upload ảnh Safari/R2 của PR #138.

## Hành vi sau thay đổi

- Đăng nhập chọn điểm vào từ permission do Identity trả về: quản lý vào tổng quan,
  phục vụ vào bàn hoặc đơn, bếp/bar vào trạm. Return URL chỉ nhận đường dẫn nội bộ
  hợp lệ và có quyền. Backend tiếp tục kiểm tra quyền của từng API.
- Khung điều hướng dùng teal, icon Lucide và màu trạng thái nhất quán. Menu di động
  dùng dialog, giữ focus khi Tab và Shift Tab, Escape đóng và trả focus.
- Tổng quan quản lý đọc ngày bán và checklist từ API hiện có. Lỗi tải dữ liệu hiện
  nút thử lại; không tạo KPI giả khi chưa có checklist. Blocker có lối mở đúng nghiệp vụ.
- Bàn có lối mở đơn theo session; chuyển bàn và đóng phiên nằm trong menu thao tác.
  Việc tìm đơn vẫn hoạt động khi đơn không nằm trên trang dữ liệu đầu tiên.
- Đơn hàng tách Gọi món, Chờ xác nhận, Giao món và Thu tiền theo quyền. Chuyển tab
  giữ dữ liệu đang nhập. Phần món và phiếu giao được lọc theo đơn đã chọn. Form tạo
  đơn thu gọn khi đã chọn một đơn; vẫn mở được để tạo đơn khác.
- KDS dùng tab trạng thái và lưới responsive. Trạm đơn quyền có tên riêng; bếp/bar
  không có nút giao món khi thiếu quyền phục vụ. Giữ tab đã chọn khi cập nhật.
  Khi realtime lỗi, đọc snapshot server, hiện cảnh báo và khóa thao tác ghi cho đến
  khi đồng bộ lại. Rowversion, tombstone và ACK tiếp tục do luồng hiện có quản lý.
- Timer ghi rõ đơn vị giờ, phút và giây. Ngày bán cảnh báo khi ngày nghiệp vụ khác
  ngày lịch và ẩn tiền đầu ngày khi không có quyền quản lý ngày bán.
- Danh mục mặc định lọc món đang dùng; giữ lịch sử ngừng dùng. Toggle hết món tạm
  thời tiếp tục dùng Availability API, không đổi vòng đời danh mục. Báo cáo phân
  biệt chưa có ngày chốt với doanh thu bằng không.
- Tích hợp helper UUID từ thay đổi cục bộ vào các lệnh hiện hành, kể cả lớp
  `RequestAttempts` mới trên develop; giữ khóa chống trùng khi thử lại khoản thu.

Không thay schema, migration, hợp đồng backend, dependency hoặc cấu hình deploy.
Các thay đổi cục bộ tại thư mục làm việc ban đầu được giữ nguyên; bản triển khai
được thực hiện trong worktree riêng.

## Kết quả kiểm chứng cục bộ

Các lệnh frontend chạy từ `web/`, sau `npm ci --no-audit --no-fund`.

| Kiểm tra | Kết quả |
| --- | --- |
| `npm run lint` | Đạt, 0 lỗi; 2 cảnh báo có sẵn tại `gen-api.mjs` và `data-table.tsx` |
| `npm run format:check` | Đạt |
| `npm run gen:api:check` | Đạt, generated client khớp OpenAPI |
| `npm test` | 18 file, 87 ca đạt |
| `NEXT_PUBLIC_IDENTITY_REFRESH_ENABLED=true npm run build` | Đạt, gồm TypeScript và prerender |
| `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3192 npm run test:e2e:production -- --workers=3` | 61 ca đạt trên Chromium và bundle production |
| `git diff --check` | Đạt |
| `dotnet restore RestaurantManagement.slnx --locked-mode` | Không chạy được vì máy chưa có SDK .NET 10.0.300; chưa kết luận backend cục bộ đạt |

Browser regression gồm đăng nhập/đăng xuất, refresh, thu hồi quyền, đổi mật khẩu,
phiên bàn và retry, tạo/gửi/xác nhận đợt món, giao từng phần, thu tiền và retry
cùng idempotency key, bếp/bar, mất realtime, danh mục/availability, ảnh WebP/JPEG,
QR khách, báo cáo và quản lý nhân viên. Kiểm tra bố cục tại 320, 390, 844 và 1440 px;
844 px có chiều cao 390 px để kiểm tra nằm ngang; bật reduced motion.

Các API và SignalR trong browser regression là fixture có hình dạng hợp đồng thật.
Đây là kiểm chứng frontend, không thay thế kiểm thử transaction, phân quyền server,
SQL Server hay nghiệm thu trên hệ thống deploy. Không ghi nghiệp vụ lên website thật.
CI backend và SQL Server phải đạt trước khi merge. Không tự merge hoặc deploy.

## Ảnh giao diện đã triển khai

Ảnh dưới lấy từ bundle production cục bộ với dữ liệu kiểm thử tổng hợp, không phải
ảnh của website đã deploy. Mật khẩu, token và cookie không xuất hiện trong ảnh.

### Bàn trên desktop

![Bàn có hành động mở đơn và menu thao tác phiên](assets/ui-workspaces/tables-desktop.png)

### Đơn hàng trên điện thoại

![Tab công việc và form tạo đơn thu gọn khi đã chọn đơn](assets/ui-workspaces/orders-mobile.png)

### Thực đơn trên desktop

![Bộ lọc vòng đời độc lập với trạng thái hết món trong ngày](assets/ui-workspaces/menu-desktop.png)

## Triển khai và khôi phục

Build frontend bằng cấu hình API và refresh của môi trường hiện tại. Không cần chạy
migration. Sau merge và deploy theo quy trình dự án, nghiệm thu lại bốn vai trò bằng
API thật trong môi trường kiểm thử được phép ghi, bao gồm toàn bộ chuỗi đơn, xác nhận,
chế biến, giao món, thu tiền và chốt ngày. Khi cần khôi phục, dùng image frontend đã
được phê duyệt của phiên bản trước; không đổi dữ liệu nghiệp vụ.
