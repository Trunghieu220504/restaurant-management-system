# Kiểm thử Guest Ordering ngày 11/12/2026

**35 ca PASS trong phạm vi giao diện với HTTP mô phỏng và 5 ca BLOCKED cần backend thật. Chưa đủ điều kiện nghiệm thu toàn hệ thống.** Các ca PASS không chứng minh SQL Server, phân quyền API, giao dịch hay khóa đồng thời trên server. Không có giao dịch thanh toán thật, không kiểm thử staging hay production.

## Kết quả chạy lại

| Kiểm tra trên máy local | Kết quả thực tế |
| --- | --- |
| Next.js build --webpack | PASS. Đã biên dịch, kiểm tra kiểu và tạo 24 trang tĩnh. |
| TypeScript --noEmit --incremental false | PASS. Không có lỗi. |
| ESLint toàn web | PASS. 0 lỗi, 2 cảnh báo ở scripts/gen-api.mjs và src/components/ui/data-table.tsx. |
| Vitest --maxWorkers=2 | PASS. 97/97 trong 20 tệp. |
| Playwright e2e-production | PASS. 106/106 trong 1,2 phút, gồm các module nhân viên. Chrome cài sẵn, 4 worker, bản build local ở cổng 3196. Dùng cấu hình tạm để chạy server và Chrome cùng môi trường. |
| Xem thử | PASS trong Chrome cùng môi trường chạy server. Đã tải trang điều khiển, mở được menu với ba tab. Trình duyệt bên ngoài môi trường này không kết nối được cổng 3197. Có thể tự chạy lệnh preview trên máy theo [hướng dẫn](IMPLEMENTATION_REPORT.md). |
| dotnet build RestaurantManagement.slnx | PASS có điều kiện. 0 lỗi, 8 cảnh báo. Dùng --no-restore -m:1 -p:UseSharedCompilation=false -p:WarningsNotAsErrors=NU1902%3BCS8034. Cảnh báo Identity 10.0.8 và Windows chặn bộ phân tích AWS. Không đổi cấu hình cảnh báo của dự án. |
| dotnet test --no-build --no-restore | BLOCKED. Windows Application Control chặn nạp Restaurant.ArchitectureTests.dll và Restaurant.IntegrationTests.dll với mã 0x800711C7 trước khi chạy test. |
| Host API, migration và SQL Server | BLOCKED. Restaurant.Api.dll bị chặn cùng mã. Kết nối SQLEXPRESS bằng tài khoản Windows không xác thực được. Chưa áp dụng migration. |
| git diff --check | PASS. Không phát hiện lỗi whitespace trong diff. |

Lượt Playwright đầu dừng khi nhiều trang nhân viên chuyển về đăng nhập vì bản build thiếu NEXT_PUBLIC_IDENTITY_REFRESH_ENABLED. Đã sửa bộ chọn thông báo bị trùng vùng aria-live của Next, bật cờ như web/.env.example, build lại và chạy lại trọn bộ. Các kết nối nền tới cổng API 5080 vẫn bị từ chối. Các bài browser dùng fixture và chặn HTTP, không thay thế kiểm thử API thật.

## Ma trận TC01–TC40

Nguồn kiểm tra chính là `web/e2e-production/guest-qr.spec.ts`, `week-five.spec.ts`, `uat-sales-day.spec.ts`, `guest-session-access.spec.ts` và `helpers/qr-session.ts`. Mỗi dòng PASS chỉ mô tả hành vi đã quan sát hoặc có assertion. Cột BLOCKED chỉ ra những điều chưa thể xác minh được bằng giao diện.

| Ca | Kết quả | Bằng chứng và giới hạn |
| --- | --- | --- |
| TC01 | PASS | Vào phiên Bàn 1 qua liên kết QR, xóa fragment và bật chọn món. |
| TC02 | PASS | Mã sai hiển thị lỗi, không có tab giỏ. |
| TC03 | PASS | Mã đã thu hồi hiển thị thông báo kết thúc phiên. |
| TC04 | PASS | Thêm vào giỏ, chưa gửi đợt. |
| TC05 | PASS | Tăng Trà đào lên 2 phần. |
| TC06 | PASS | Giảm còn 1 phần. |
| TC07 | PASS | Xóa món và trở về giỏ trống. |
| TC08 | PASS | Thêm ghi chú Ít đá, sửa thành Không đường. |
| TC09 | PASS | Tải lại khôi phục ghi chú và trạng thái đã phục vụ từ fixture. |
| TC10 | PASS | Đóng trang và mở liên kết trong browser context mới không dùng bộ nhớ cũ. Không tắt toàn bộ tiến trình Chrome. |
| TC11 | PASS | Hai context độc lập cùng thấy giỏ chung, có 2 quyền riêng. |
| TC12 | PASS | Thêm đồng thời từ hai context được 2 phần, tổng 60.000 đ. |
| TC13 | PASS | Một thiết bị tăng số lượng, thiết bị khác lưu ghi chú cũ nhận cảnh báo xung đột. Tổng giữ ở 90.000 đ. |
| TC14 | PASS | Sau xác nhận hiển thị lần gọi 01. |
| TC15 | PASS | Đợt thứ hai xuất hiện cùng đợt trước. |
| TC16 | PASS | Kích hoạt hai lần liên tiếp chỉ phát ra một yêu cầu. Chưa kiểm chứng unique key SQL. |
| TC17 | PASS | Không có nút xác nhận trong giỏ trống. Phần từ chối HTTP thật còn chờ chạy. |
| TC18 | PASS | Mô phỏng hết hàng khi gửi, giỏ còn nguyên và nút xác nhận bị khóa. |
| TC19 | PASS | HTTP 500 hiển thị lỗi và cho thử lại. |
| TC20 | PASS | Ngắt request bằng internetdisconnected, có thể gửi lại cùng khóa. |
| TC21 | PASS | Fixture ghi đợt rồi ngắt phản hồi bằng timedout. Đọc lại thấy một đợt và giỏ trống. |
| TC22 | PASS | Các lỗi trước khi lưu vẫn còn món, thử lại dùng cùng khóa. |
| TC23 | PASS | Giao diện cập nhật chế biến, sẵn sàng và phục vụ từ dữ liệu mô phỏng. |
| TC24 | PASS | Hiển thị trạng thái xác nhận và từ chối do fixture trả về. |
| TC25 | PASS | Hiển thị trạng thái món hủy và badge thay đổi. |
| TC26 | PASS | Sau khi phục vụ, tiếp tục thêm và gửi đợt mới. |
| TC27 | PASS | Khi phiên bị thu hồi trong lúc mở, polling đưa về thông báo đóng, ẩn giỏ và lịch sử. |
| TC28 | BLOCKED | Cần chạy đua đóng phiên và gửi đơn trong GuestOrdersSqlServerTests với khóa thật. |
| TC29 | PASS | Quét lại liên kết cũ sau đổi phiên bị từ chối, không hiện tab đơn. |
| TC30 | PASS | Fixture chuyển sang phiên thứ hai cùng bàn. Trình duyệt vào được bằng mã mới. |
| TC31 | PASS | Giỏ phiên thứ hai trống và tạm tính 0 đ. |
| TC32 | PASS | Phiên thứ hai hiển thị Bạn chưa đặt món nào. |
| TC33 | PASS | Tab đơn hiển thị tổng tiền 0 đ. |
| TC34 | PASS | Tái sử dụng cùng trang khi đổi QR, không thấy nội dung đơn hoặc giỏ cũ. |
| TC35 | BLOCKED | Cần truy vấn lại đợt cũ và hóa đơn với quyền quản lý sau khi mở lại bàn. |
| TC36 | BLOCKED | Cần xác minh API thật trả 404 cho ID đợt thuộc quyền hoặc phiên khác. |
| TC37 | BLOCKED | Cần kiểm tra payload giả sessionId và tableId không ghi sang giỏ khác qua SQL. |
| TC38 | PASS | Hai món giá 30.000 đ và topping 5.000 đ hiển thị tổng 65.000 đ. Kiểm tra chống sửa giá tại server chưa chạy. |
| TC39 | BLOCKED | UI đã hiện tổng đã thu và trạng thái thanh toán mô phỏng. Chưa kiểm tra chuỗi giao dịch Sales, Fulfillment, Billing và Seating thật. |
| TC40 | PASS | Luồng chọn, chỉnh, gửi và xem lại ở 390 px. Đo cả ba tab ở 320, 360, 390, 430, 768, 1024 và 1440 px. Không tràn ngang hoặc chồng thanh xác nhận lên điều hướng. Chưa chạy trên máy Android hay iPhone vật lý. |

## Chạy lại

```powershell
Set-Location D:\QLNH\web
$env:NEXT_PUBLIC_IDENTITY_REFRESH_ENABLED="true"
npm.cmd run build -- --webpack
npm.cmd test -- --maxWorkers=2
npm.cmd run lint
npx.cmd tsc --noEmit --incremental false
npm.cmd run test:e2e:production
```

Cấu hình Playwright chuẩn cần Chromium của dự án. Để kiểm thử tích hợp, dùng môi trường được phép chạy DLL .NET và cấu hình IDENTITY_TEST_SQLSERVER trỏ tới SQL Server **thử nghiệm riêng**. Các bài SqlServerFact cần quyền tạo database thử biệt lập. Chạy `dotnet test RestaurantManagement.slnx` từ thư mục gốc. Kiểm tra kết quả từng ca, kể cả số bài bị bỏ qua khi chưa đặt biến kết nối. Không vô hiệu hóa chính sách Windows hay dùng database đang vận hành.
