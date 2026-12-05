# Chỉ mục cho truy vấn nóng (HIE-6.2)

Đối chiếu danh sách "Hot indexes" ở mục 6 của
[thiết kế dữ liệu](superpowers/specs/2026-11-05-database-revised-design.md) với các migration đang có. Kết quả: **mọi chỉ mục của
module Hiếu phụ trách đã có, không cần migration mới**. Hai chỉ mục của Billing chưa đúng như thiết kế; xem mục "Việc còn lại".

Test [HotQueryIndexTests](../tests/Restaurant.IntegrationTests/HotQueryIndexTests.cs) khóa các chỉ mục bên dưới trong mô hình EF
(không cần SQL Server), để lần sửa sau không vô tình gỡ chúng.

| Thiết kế mục 6 | Bảng (schema) | Chỉ mục thực tế | Phục vụ truy vấn nào |
|---|---|---|---|
| batch(order, status) | `DotGoiMon` (sales) | `UX (DonHangId, SoDot)`, `IX (TrangThai)` | Đợt của một đơn: `DonHangId` là tiền tố của chỉ mục duy nhất, mỗi đơn chỉ có vài đợt nên lọc trạng thái trên đó là đủ. Đợt chờ xác nhận toàn nhà hàng đi theo `TrangThai`. |
| portions(batch) | `ChiTietDon` (sales) | `IX (DotGoiMonId)` | Phần món của một đợt (xác nhận, hủy, hiển thị). |
| (đi kèm) đơn đang mở của ngày | `DonHang` (sales) | `IX (NgayBanId, TrangThai)` | Danh sách phần món của nhân viên: đơn mở trong ngày bán hiện tại. |
| ticket(station, status) | `PhieuCheBien` (fulfillment) | `IX (TramChot, TrangThai, TaoLuc)` | Hàng đợi Bếp/Bar theo trạm, trạng thái, thứ tự tạo. |
| incidents(status) | `SuCoMon` (fulfillment) | `IX (BaoLuc)` lọc `TrangThai = 'CHO_DUYET'` | Danh sách sự cố chờ quản lý duyệt; chỉ chỉ mục các dòng đang chờ nên rất nhỏ. |
| audit(subject, time) | `NhatKy` (audit) | `IX (EntityType, EntityId, OccurredAtUtc, EventId)` | Lịch sử của một đối tượng theo thời gian. |
| outbox pending | `Outbox` của sales, fulfillment, salesday | `IX (NextAttemptAt)` lọc `ProcessedAt IS NULL` | Dispatcher chỉ quét các dòng chưa gửi. `Id` là khóa cụm nên đã nằm trong mọi chỉ mục không cụm, đủ cho thứ tự `(NextAttemptAt, Id)`. |
| count(day, ingredient) UQ | `KiemKeTon` (inventory) | `UX (NgayBanId, NguyenLieuId)` | Mỗi nguyên liệu một lần kiểm kê mỗi ngày. |
| purchase(day, status) | `PhieuNhap` (inventory) | `IX (NgayBanId, TrangThai)` | Phiếu nhập theo ngày và trạng thái. |

Các bảng truy cập thường xuyên ở Seating và Identity đã có chỉ mục theo khóa tra cứu: `PhienSuDung (BanHienTaiId)` lọc phiên đang mở,
`QuyenTruyCapKhach (TokenHash)` duy nhất, `RefreshToken (TokenHash)` duy nhất, `AspNetUsers (NormalizedUserName)`.

## Việc còn lại: Billing (module của Phương)

Thiết kế yêu cầu `payment(day, status, method)` và `refund(day, status)`. Hiện chỉ có chỉ mục một cột:

| Bảng | Có | Thiết kế |
|---|---|---|
| `ThanhToan` (billing) | `IX (NgayBanId)` | `(NgayBanId, TrangThai, PhuongThuc)` |
| `HoanTien` (billing) | `IX (NgayBanId)` | `(NgayBanId, TrangThai)` |

Chưa thêm vì hai lý do. Bảng thuộc module của Phương nên migration nên do bên đó quyết định. Và `NgayBanId` đã thu hẹp mỗi truy vấn về
một ngày; chỉ mục ba cột chỉ có lợi nếu số đo cho thấy truy vấn tổng hợp chốt ngày hoặc báo cáo chậm. Chưa có số đo nào. Số đo đó đến từ k6 trên staging (HAI-6.3). Nếu p95 của các truy vấn này vượt 500 ms, thêm hai chỉ mục
trên bằng một migration của Billing; không cần đổi code ứng dụng.
