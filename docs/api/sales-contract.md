# Hợp đồng API Sales (đơn, đợt gọi món)

**Trạng thái: đã cài.** Các endpoint dưới đây đã có trong host và trong [openapi.json](openapi.json); file đó được xuất từ host đang
chạy bằng `scripts/Export-SalesOpenApi.cs` (chạy từ thư mục gốc, rồi `npm run gen:api` trong `web/`). Khi file này và
`openapi.json` khác nhau thì `openapi.json` đúng. File này giải thích dữ liệu và quy tắc nghiệp vụ; mã lỗi đầy đủ ở
[error-codes.md](error-codes.md#3-sales).

Dịch vụ: [OrderService](../../src/Modules/Sales/Restaurant.Modules.Sales.Application/OrderService.cs), kiểu dữ liệu
[OrderModels](../../src/Modules/Sales/Restaurant.Modules.Sales.Application/OrderModels.cs). Mô tả hành vi:
[sales-order-service.md](../sales-order-service.md). Gọi món của khách (QR): [guest-session-access.md](guest-session-access.md).

## 1. Endpoint nhân viên

| Phương thức và đường dẫn | Quyền | `Idempotency-Key` | Thành công |
|---|---|---|---|
| `POST /api/sales/orders` | `sales.orders.manage` | không (xem mục 2) | 201 `OrderView` |
| `POST /api/sales/orders/{orderId}/batches` | `sales.orders.manage` | **bắt buộc** (là `RequestKey` của dịch vụ) | 201 `BatchView` (200 khi phát lại) |
| `POST /api/sales/orders/{orderId}/batches/{number}/confirm` | `sales.batches.confirm` | không | 200 `BatchView` |
| `POST /api/sales/orders/{orderId}/batches/{number}/reject` | `sales.batches.confirm` | không | 200 `BatchView` |
| `POST /api/sales/orders/{orderId}/batches/{number}/cancel` | `sales.orders.manage` | không | 200 `BatchView` |
| `GET /api/sales/portions` | `sales.orders.manage` | không | 200 danh sách phần món |
| `PUT /api/sales/portions/{id}/note` | `sales.orders.manage` | không (dùng `version`) | 204 |
| `POST /api/sales/portions/{id}/cancel` | `sales.orders.manage` | không (dùng `version`) | 204 |

`sales.orders.manage` được cấp sẵn cho `Manager` và `Staff`. Đóng đơn và đọc danh sách đơn chưa có endpoint.

## 2. Dữ liệu

`POST /orders`: `{ type, sessionId, businessDayId, customerName }`.

- `type`: `TAI_BAN` hoặc `MANG_DI`.
- Tại bàn: bắt buộc `sessionId`, **không được** gửi `businessDayId` (ngày bán và nhãn bàn lấy từ phiên).
- Mang về: không có `sessionId`, bắt buộc `businessDayId`. Chưa có contract "ngày đang mở hiện tại" nên client phải gửi ngày.
  Tên, số điện thoại, giờ lấy theo kế hoạch: mới có `customerName`; điện thoại và giờ lấy cần thêm cột trước.
- Người thao tác (`Actor`) lấy từ token, không nhận từ client.
- Một phiên chỉ có một đơn đang mở. Tạo thứ hai ⇒ `409` `sales.order.session_has_open_order`, kể cả khi hai yêu cầu chạy đua.

`POST /orders/{orderId}/batches`: `{ lines: [{ menuItemId, variantId, optionIds, note }] }`.

- Mỗi dòng là một phần món; hai đĩa cùng món là hai dòng. `optionIds` có thể rỗng. Mọi id là `Guid` của Catalog.
- Nguồn đợt (`NHAN_VIEN`) và mã nhân viên lấy từ token. Giá, tên món, trạm chế biến lấy từ Catalog tại thời điểm thêm đợt,
  **không nhận giá từ client**. Giá đã lưu là bản chụp.
- `Idempotency-Key` được dùng làm `RequestKey`. Cùng khóa trả lại đợt cũ (`200`), không tính giá lại, kể cả khi đơn đã đóng.
- Một đợt phải có ít nhất một dòng.

Phản hồi `OrderView`: `id, code, type, businessDayId, sessionId, tableLabel, customerName, status` (`MO`, `DONG`, `HUY`).
Phản hồi `BatchView`: `orderId, batchId, number, status, portions[], total`. Mỗi phần món có `unitPrice` = giá biến thể cộng phụ thu từng tùy chọn.
`total` không tính phần đã hủy. Đơn vị tiền là số nguyên VND.

Trạng thái đợt: `CHO_XAC_NHAN`, `DA_XAC_NHAN`, `DA_TU_CHOI`, `DA_HUY`. Phần món: `CHO_XAC_NHAN`, `DA_XAC_NHAN`, `DA_HUY`.
Hủy đợt chỉ áp dụng cho đợt `CHO_XAC_NHAN`; đợt đã xác nhận giảm từng phần món.

## 3. Lỗi

ProblemDetails kèm `code` ổn định; frontend so sánh theo `code`. Bảng đầy đủ, kèm trạng thái HTTP đang chạy cho đơn và đợt
món, phần món và đặt món của khách, nằm ở [error-codes.md](error-codes.md#3-sales). Lưu ý các mã `sales.batch.line_invalid`,
`sales.pricing.*` và mã ngày bán không mở là `400` ở endpoint nhân viên (không phải `409`).

## 4. Điểm còn mở

Đã chốt: khách (QR) dùng endpoint riêng dưới `/api/public/guest-access/batches`, kiểm tra quyền truy cập của khách ở đó.
Chưa xác minh lại trong lần rà soát HIE-6.2:

1. Cột điện thoại và giờ lấy cho đơn mang về, và contract "ngày bán đang mở".
2. Ghi lại người hủy đợt (domain `CancelBatch` hiện không nhận người thực hiện).
