# Thanh toán chuyển khoản qua SePay

Khi nhân viên chọn **Tạo QR chuyển khoản** trên hóa đơn, hệ thống tạo một khoản `CHUYEN_KHOAN` ở trạng thái chờ xác nhận và hiện mã VietQR của tài khoản ngân hàng nhà hàng. **Số tiền trong QR bằng đúng số tiền khoản thu đó** (mặc định là số còn có thể thu, hoặc số nhân viên nhập). Nội dung chuyển khoản là một mã thanh toán riêng cho từng khoản.

Khi khách chuyển tiền, SePay gọi webhook của API. Hệ thống tìm khoản chờ theo mã, so khớp số tiền rồi xác nhận qua sổ thanh toán của Billing: khoản thu chuyển sang `THANH_CONG`, phát hành phiếu thu và ghi nhật ký `billing.transfer.confirmed`. Màn hình thu tiền tự tải lại hóa đơn sau mỗi ba giây nên hiện thông báo **Thanh toán thành công** mà không cần kênh realtime riêng.

## Cấu hình trên API

Đặt bằng secret store hoặc biến môi trường. Không đưa giá trị thật vào repo.

| Biến | Ý nghĩa |
| --- | --- |
| `Sepay__ApiKey` | Khóa xác thực webhook. Phải trùng giá trị đã khai ở mục Webhooks của SePay |
| `Sepay__BankName` | Tên ngân hàng theo VietQR, ví dụ `MBBank` |
| `Sepay__AccountNumber` | Số tài khoản nhận tiền |
| `Sepay__AccountName` | Tên chủ tài khoản, chỉ để hiển thị |
| `Sepay__CodePrefix` | Tiền tố mã thanh toán, 2–8 chữ cái A–Z, ví dụ `NHAHANG`. Phải trùng tiền tố đã cấu hình trong SePay |
| `Sepay__ServiceActorId` | UUID ổn định dành riêng cho SePay để ghi nhật ký xác nhận tự động |
| `Sepay__QrBaseUrl` | Tùy chọn. Mặc định `https://qr.sepay.vn/img`, bắt buộc HTTPS |

Thiếu một biến bắt buộc thì tạo QR và webhook trả `503 billing.sepay.unconfigured`. Áp dụng migration `20261207000100_SepayCheckout` của Billing trước khi chạy.

## Cấu hình trên SePay

1. Tạo webhook cho tài khoản MBBank đã liên kết, gọi tới `https://<tên-miền-api>/api/billing/sepay/webhook` (HTTPS công khai).
2. Kiểu xác thực: **API Key**. SePay gửi header `Authorization: Apikey <khóa>`.
3. Chỉ gửi giao dịch **tiền vào**.
4. Trong cấu hình nhận diện thanh toán, đặt tiền tố mã trùng `Sepay__CodePrefix`.

## Các endpoint

| Endpoint | Quyền | Mô tả |
| --- | --- | --- |
| `POST /api/billing/invoices/{id}/sepay` | `billing.payments.collect`, kèm `Idempotency-Key` | Tạo khoản chờ và trả `{ code, amount, qrUrl, bankName, accountNumber, accountName }`. Số tiền từ 1.000 đến 500.000.000 |
| `GET /api/billing/sepay/{code}` | `billing.payments.collect` | Dựng lại QR của khoản đang chờ sau khi tải lại trang. Cùng mã, cùng số tiền |
| `GET /api/billing/sepay/reviews` | Manager | 100 giao dịch gần nhất cần tra soát |
| `POST /api/billing/sepay/webhook` | Ẩn danh, xác thực bằng API key | Nhận giao dịch từ SePay |

Gửi lại cùng `Idempotency-Key` luôn trả về cùng khoản chờ và cùng mã.

## Quy tắc xác nhận

Chỉ tự xác nhận khi giao dịch là tiền vào, có mã đúng của một khoản đang chờ và **số tiền bằng đúng số của khoản đó**. Mọi trường hợp khác không đổi hóa đơn mà được giữ tại **Thêm → Giao dịch SePay cần tra soát** cho Manager:

| Lý do | Trường hợp |
| --- | --- |
| `wrong_code` | Không có mã hoặc mã không thuộc khoản nào |
| `underpaid` / `overpaid` | Số tiền thấp hơn / cao hơn khoản chờ |
| `duplicate` | Mã giao dịch SePay đã được gắn với khoản khác, hoặc khoản này đã gắn với giao dịch khác |
| `late` | Khoản chờ đã được xác nhận tay, đã hủy, hoặc hóa đơn/ngày bán đã đóng |

Webhook trả `200 {"success": true}` cho mọi giao dịch hợp lệ về mặt xác thực, kể cả khi chuyển vào tra soát, để SePay không gửi lại. Khóa sai trả `401`; lỗi bất ngờ trả mã lỗi để SePay gửi lại. Cùng một giao dịch gửi lại nhiều lần không thu tiền hai lần.

Nút **Xác nhận chuyển khoản** vẫn dùng được khi webhook bị mất. Hãy đối chiếu sao kê trước khi xác nhận; nếu webhook đến sau đó, giao dịch vào danh sách tra soát với lý do `late`.

## Dữ liệu

Hai bảng mới trong schema `billing`: `SepayCheckout` (mã thanh toán → khoản chờ, mã giao dịch SePay chỉ gắn một lần) và `SepayReview`. Bảng `MomoCheckout`, `MomoReview` của tích hợp MoMo cũ được giữ nguyên để không mất lịch sử, không còn được mã nguồn sử dụng.
