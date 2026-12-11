# Triển khai Guest Ordering trên máy local

Thay đổi nằm trong thư mục làm việc `D:\QLNH`, nhánh local `feature/guest-qr-local` từ `c7cc965`. Chưa commit, push, chạy migration hay deploy. [Kết quả kiểm thử](TEST_REPORT.md) xác định rõ phần còn chờ chạy với SQL Server.

## Kiểm tra giao diện

Bản xem thử dùng giao diện Next.js vừa build và dữ liệu giả trong bộ nhớ. Chạy từ PowerShell với Node 24 và các gói trong web đã cài.

```powershell
Set-Location D:\QLNH\web
npm.cmd run preview:guest
```

1. Vào [trang điều khiển trên máy](http://127.0.0.1:3197/). Chọn **Mở trang khách**. Dùng lại liên kết từ trang điều khiển trong một cửa sổ riêng tư để mô phỏng máy thứ hai.
2. Thêm món, chỉnh ghi chú hoặc chọn topping. Kiểm tra giỏ được khôi phục sau tải lại và đồng bộ trên cửa sổ còn lại. Gửi đơn rồi gọi thêm lần nữa.
3. Dùng **Đánh dấu món đã phục vụ** để kiểm tra thay đổi trạng thái. Chọn **Đóng phiên 1 và mở phiên 2** để thử quyền cũ bị thu hồi, kiểm tra tổng tiền bằng 0 và hai danh sách trống. Nút mô phỏng chỉ thay đổi dữ liệu mẫu, không kiểm tra điều kiện tất toán thật.
4. Dừng bằng Ctrl+C. Dữ liệu mẫu chỉ tồn tại đến khi tắt tiến trình. Nếu chưa có bản build, đặt `$env:NEXT_PUBLIC_IDENTITY_REFRESH_ENABLED="true"` rồi chạy `npm.cmd run build -- --webpack` trước bước trên.

## Giao diện và API

- `web/src/features/guest/guest-menu.tsx`, `guest.css` bố trí ba tab cố định, vùng an toàn, tìm kiếm, nhóm món, trạng thái hàng, số lượng và thông báo thay đổi. Chế độ công khai chỉ xem thực đơn.
- `guest-access.tsx` đổi mã từ fragment, quản lý cookie HttpOnly bằng mã chọn tab, loại bỏ bản nháp trình duyệt cũ theo grant đã biết, kiểm tra lại quyền và hủy bộ hẹn giờ khi mất quyền. Workspace được tạo lại theo ID phiên. Không lưu nội dung giỏ hay lịch sử mới ở trình duyệt.
- `use-guest-orders.ts` tách tải menu, giỏ và đơn, xử lý mất mạng, timeout 12 giây, hủy request, chặn gửi liên tiếp, thông báo 409 và 429. Không tải lại toàn bộ menu sau khi chỉnh giỏ thành công.
- `guest-checkout.tsx` sửa ghi chú, số lượng, biến thể và tùy chọn. `guest-order-history.tsx` nhóm theo đợt với giá chốt, trạng thái món, số tiền QR và số tiền hóa đơn riêng. Giờ theo Asia/Ho_Chi_Minh, tiền theo vi-VN.
- `web/src/features/seating/guest-invite.tsx` giới hạn thời gian hiển thị ảnh QR ở màn hình nhân viên. Khi nhân viên mở phiên và chọn **Mời khách qua QR**, API cấp mã mới cho phiên đó. Không tự phát hành mã bí mật khi chỉ mở phiên.
- `src/Host/Restaurant.Api/Modules/GuestOrders.cs` thêm GET và PUT cho `/api/public/guest-access/cart`, mở rộng GET và POST trên `/api/public/guest-access/batches`. Giữ endpoint biên nhận riêng theo grant. `ModuleRegistration.cs` và `AuthenticationConfiguration.cs` đăng ký dịch vụ, giới hạn ghi. Xem [hợp đồng API](../api/guest-session-access.md), `docs/api/openapi.json`, `scripts/Export-GuestMenuOpenApi.cs` và `web/src/lib/api/generated/schema.d.ts`. Chưa đối chiếu được OpenAPI với host đang chạy.

## Dữ liệu và nghiệp vụ

- **Seating** dùng lại `GuestAccess.cs` ở Application và Infrastructure, `SeatingEndpoints.cs`, `SeatingSessions.cs`. Mã mới dùng lại trong phiên. Tách cách băm cho mã mới để thêm hay bỏ tiền tố không biến mã một lần thành mã dùng chung. Quét lại không tạo phiên. Đóng phiên giữ lịch sử và chặn quyền cũ.
- **Sales** thêm `GuestCart.cs`, `SqlGuestCartStore.cs` và migration `20261211000100_GuestCarts.cs`. Bảng duy nhất bổ sung là `sales.GioHangKhach`. Khóa chính PhienSuDungId bảo đảm một giỏ mỗi phiên và hỗ trợ truy vấn trực tiếp. Theo quy ước trong SalesDbContext, liên kết sang Seating là tham chiếu logic, không có FK xuyên module. Các dòng lưu dạng JSON có kiểm tra ISJSON, kèm UUID phiên bản và thời điểm cập nhật UTC. Không có bản ghi được hiểu là giỏ rỗng. Giỏ được ghi lần đầu khi thêm món. Down chủ động từ chối xóa dữ liệu.
- **Catalog** cập nhật `MenuAvailability.cs` ở hai lớp, `DayMenu.cs` và `CatalogEndpoints.cs`. Giá, biến thể, nhóm tùy chọn và trạng thái bán được kiểm tra lại qua MenuPricing. Giới hạn 30 phần mỗi đợt, 10 phần mỗi món.
- **Đặt món** trong `GuestOrderService.cs` và `EfOrderStore.cs` dùng lại giao dịch Sales, kiểm tra phiên bản, giá và khóa gửi lại. Chỉ khi ghi đợt thành công thì giao dịch mới ghi nhận giỏ trống. Nếu dữ liệu đổi, trả xung đột để khách kiểm tra lại. Hợp đồng cũ nhận lines vẫn đi qua kiểm tra giá và quyền, không tiêu thụ giỏ dùng chung.
- **Bếp và thanh toán** giữ luồng nhân viên quyết định đợt và outbox hiện có. Chỉ đợt khách gửi được liệt kê. Giá và tùy chọn lấy từ chi tiết đã chốt. Trạng thái lấy từ lần chế biến gần nhất. Thanh toán phản ánh cả hóa đơn, có thể gồm món nhập bởi nhân viên.
- **Audit** dùng `BusinessAudit.cs`, `FulfillmentService.cs`, `BillingLedger.cs` cùng các lớp lưu giỏ, đợt và phiên. Các hành động đã có giữ nguyên tên cũ. Ngữ cảnh bổ sung nằm trong Reason cùng EntityId và ActorId. Quyền khách được nhận diện bằng ID grant, không ghi token hoặc ghi chú món vào log giỏ.

| Nguồn | Sự kiện liên quan |
| --- | --- |
| Seating | SESSION_OPENED, GUEST_JOINED, SESSION_CLOSED |
| Giỏ | CART_ITEM_ADDED, CART_ITEM_UPDATED, CART_ITEM_REMOVED, CART_SUBMITTED |
| Sales | ORDER_SUBMITTED, ORDER_CONFIRMED, ORDER_REJECTED, ORDER_CANCELLED, ITEM_CANCELLED |
| Fulfillment | ITEM_STATUS_CHANGED, ITEM_CANCELLED |
| Billing | PAYMENT_COMPLETED cho lần thu tiền thành công, kèm số còn nợ trước và sau |

## Rà soát và triển khai thử với SQL

Đã soát lại thay đổi theo từng module, xử lý trường hợp thiếu quantity có thể bị hiểu thành xóa món, tách lỗi hết hạn khỏi thu hồi, dọn bản nháp cũ, bỏ lần đọc trùng ngay sau PUT và sửa bộ chọn thông báo trong Playwright. Các bài kiểm thử mới nằm trong `GuestOrdersSqlServerTests.cs`, `guest-qr.spec.ts`, `helpers/qr-session.ts` và `guest-menu.test.tsx`. Đã cập nhật các bài guest-session-access, menu-images-qr, responsive-layout, uat-sales-day, week-five, week-three-orders và test double trong GuestMenuAccessTests. Lệnh preview trong package.json chỉ chạy `web/scripts/preview-guest.mjs` trên loopback.

API không tự migrate. Với database thử riêng, kiểm tra đích rồi dùng `scripts/Migrate-LocalDatabase.ps1` theo [hướng dẫn local](../huong-dan-chay-local.md). Bật Outbox để kiểm tra phiếu bếp. Không dùng dữ liệu hay giao dịch thật cho kiểm thử. Không chạy reset database. Đối chiếu [luồng phiên](SESSION_WORKFLOW.md) và [rủi ro còn lại](AUDIT_REPORT.md).

## Ảnh trên Chrome với dữ liệu thử

| Trước | Thực đơn | Giỏ hàng | Đơn hàng |
| --- | --- | --- | --- |
| ![Trước](before.png) | ![Thực đơn](after-menu.png) | ![Giỏ hàng](after-cart.png) | ![Đơn hàng](after-orders.png) |
