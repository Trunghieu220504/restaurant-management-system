# Mã lỗi `code` theo module (Identity, Seating, Sales, Fulfillment)

Tài liệu này gom mã lỗi nghiệp vụ mà API trả về cho bốn module của Hiếu và các mã QR dùng chung với khách. Mỗi bảng được
đối chiếu với bộ ánh xạ trạng thái HTTP **đang chạy trong code** (nơi ghi ở đầu từng mục), không phải với đề xuất cũ.

## Quy ước chung

- Lỗi trả theo `application/problem+json` (ProblemDetails). Trường `code` là mã ổn định; **frontend so sánh theo `code`**,
  không so sánh `title` hay `detail`. `title` chỉ để gỡ lỗi.
- Một số endpoint thêm `lineErrors[]` (Sales và đặt món của khách): mỗi phần tử là `lineNo` kèm mã lỗi Catalog của dòng đó.
- Mã của module khác có thể đi qua module này (ví dụ `salesday.day.not_open`, `seating.session.closed`). Nghĩa của mã do module
  sở hữu mã quy định; trạng thái HTTP do endpoint đang gọi quyết định, nên cùng một mã có thể là `400` ở endpoint này và `409`
  ở endpoint khác (xem cột HTTP của từng bảng).
- Lỗi không mang `code`: `401` khi chưa đăng nhập hoặc token hết hạn, `403` khi thiếu quyền theo chính sách (không qua dịch vụ),
  `413` khi body quá lớn, `429` khi vượt giới hạn tần suất (kèm `Retry-After`). Frontend xử lý theo mã HTTP.
- Ghi (`POST`/`PUT`) cần `Idempotency-Key` là UUID ở Seating, Sales (đợt món), Fulfillment (qua `requestKey`) và đặt món của khách.
  Cùng khóa, cùng nội dung ⇒ trả lại kết quả cũ; cùng khóa, khác nội dung ⇒ mã `*.idempotency.conflict`.

## 1. Identity

Nguồn: [AccountEndpoints.cs](../../src/Modules/Identity/Restaurant.Modules.Identity.Presentation/AccountEndpoints.cs),
`AccountErrors`. Chi tiết endpoint: [identity-contract.md](identity-contract.md).

**Đăng nhập, làm mới phiên, đổi mật khẩu không có `code`** (chủ đích, để không lộ lý do): `400` dữ liệu sai hình dạng hoặc đổi mật
khẩu bị từ chối; `401` mọi lý do đăng nhập hoặc làm mới thất bại; `429` vượt giới hạn.

Quản lý tài khoản (`/api/identity/accounts`):

| `code` | HTTP | Khi nào |
|---|---|---|
| `identity.account.input_invalid` | 400 | Dữ liệu sai: thiếu trường, vai trò lạ, tham số danh sách ngoài khoảng. |
| `identity.account.password_invalid` | 400 | Mật khẩu không đạt chính sách. |
| `identity.account.not_found` | 404 | Không có tài khoản này. |
| `identity.account.forbidden` | 403 | Người gọi không (còn) có quyền quản lý tài khoản. |
| `identity.account.out_of_scope` | 403 | Manager chạm vào tài khoản ngoài phạm vi (Admin, Manager, hoặc không có vai trò cấp dưới). |
| `identity.account.role_not_allowed` | 403 | Manager gán vai trò Admin hoặc Manager. |
| `identity.account.self_change` | 403 | Tự đổi vai trò, trạng thái hoặc mật khẩu của chính mình. |
| `identity.account.user_name_taken` | 409 | Tên đăng nhập đã tồn tại. |
| `identity.account.email_taken` | 409 | Email đã tồn tại. |

## 2. Seating

Nguồn: `StatusOf` trong [SeatingEndpoints.cs](../../src/Modules/Seating/Restaurant.Modules.Seating.Presentation/SeatingEndpoints.cs),
`SeatingErrors`. Chi tiết endpoint: [seating-contract.md](seating-contract.md).

Quy tắc: `400` cho `seating.input.invalid`, `seating.idempotency.required`, `seating.transfer.same_table`; `404` cho mã kết thúc
`.not_found`; mọi mã còn lại `409`.

| `code` | HTTP | Khi nào |
|---|---|---|
| `seating.input.invalid` | 400 | Dữ liệu gửi lên không hợp lệ. |
| `seating.idempotency.required` | 400 | Thiếu hoặc sai `Idempotency-Key`. |
| `seating.transfer.same_table` | 400 | Chuyển phiên sang chính bàn đang ngồi. |
| `seating.area.not_found`, `seating.table.not_found`, `seating.session.not_found` | 404 | Không có đối tượng. |
| `seating.area.code_conflict`, `seating.table.code_conflict` | 409 | Mã khu vực hoặc mã bàn đã dùng. |
| `seating.area.inactive`, `seating.table.inactive` | 409 | Đối tượng đã lưu trữ. |
| `seating.area.has_active_tables` | 409 | Lưu trữ khu vực khi còn bàn chưa lưu trữ. |
| `seating.table.occupied` | 409 | Bàn đã có phiên mở (mở hoặc chuyển tới bàn không trống). |
| `seating.table.in_use` | 409 | Lưu trữ bàn đang có phiên mở. |
| `seating.session.closed` | 409 | Phiên đã đóng. |
| `seating.session.open_orders` | 409 | Đóng phiên khi còn đơn mở. |
| `seating.concurrency.conflict` | 409 | `version` đã cũ; tải lại rồi thử lại. |
| `seating.idempotency.conflict` | 409 | Cùng khóa, khác nội dung. |
| `salesday.day.not_open` | 409 | Không có ngày bán đang mở (mở, chuyển, đóng phiên và cấp mã mời đều cần ngày bán mở). |

### Mã QR của khách

Dùng ở `POST /api/public/guest-access/exchange`, `GET /api/public/guest-access/session` và các endpoint đặt món của khách.
Nguồn: `StatusOf` trong Seating, [GuestOrders.cs](../../src/Host/Restaurant.Api/Modules/GuestOrders.cs). Mô tả luồng:
[guest-session-access.md](guest-session-access.md).

| `code` | HTTP | Khi nào |
|---|---|---|
| `qr.code.invalid` | 400 | Mã bàn hoặc mã mời không khớp, mã mời bị thu hồi, hoặc phiên đã đóng (cố ý không nói rõ lý do). |
| `qr.code.expired` | 400 | Mã mời đã hết hạn (10 phút). |
| `qr.code.used` | 409 | Mã mời đã được đổi (chỉ dùng một lần). |
| `qr.token.missing` | 401 | Thiếu `Authorization: Guest <token>`. |
| `qr.token.invalid` | 401 | Token không đúng. |
| `qr.token.expired` | 401 | Token hết hạn (4 giờ). |
| `qr.token.revoked` | 401 | Phiên đã đóng hoặc quyền truy cập bị thu hồi. |
| `salesday.day.not_open` | 409 | Đổi mã mời khi không có ngày bán đang mở (xem bảng Seating). |
| `qr.rate.limited` | 429 | Vượt giới hạn tần suất; đọc `Retry-After`. |

## 3. Sales

Nguồn: `Reply` trong [SalesEndpoints.cs](../../src/Modules/Sales/Restaurant.Modules.Sales.Presentation/SalesEndpoints.cs),
`SalesErrors`. Chi tiết endpoint: [sales-contract.md](sales-contract.md).

### Đơn và đợt món của nhân viên (`/api/sales/orders`)

Quy tắc: `404` cho `sales.order.not_found` và `sales.batch.not_found`; `409` cho bốn mã trạng thái ghi trong bảng; **mọi mã khác,
kể cả mã của Catalog, SalesDay và Seating đi qua, là `400`**.

| `code` | HTTP | Khi nào |
|---|---|---|
| `sales.input.invalid` | 400 | Dữ liệu sai: loại đơn lạ, thiếu hoặc thừa ngày bán, khóa rỗng, dòng rỗng, đợt của khách gửi qua endpoint nhân viên. |
| `sales.idempotency.required` | 400 | Thêm đợt mà thiếu hoặc sai `Idempotency-Key`. |
| `sales.order.session_required` | 400 | Đơn tại bàn không có phiên. |
| `sales.order.session_forbidden` | 400 | Đơn mang về có phiên. |
| `sales.batch.empty` | 400 | Đợt không có dòng nào. |
| `sales.batch.line_invalid` | 400 | Catalog hoặc Billing từ chối một số dòng (hết món, tùy chọn sai...). `lineErrors[]` nêu từng dòng; không có gì được thêm. |
| `sales.pricing.inconsistent` | 400 | Catalog trả kết quả không khớp số dòng (lỗi hệ thống, không phải lỗi người dùng). |
| `sales.pricing.changed` | 400 | Lúc xác nhận, giá hiện tại của Catalog khác giá đã chốt khi đặt; đợt không được xác nhận, hãy tạo đợt mới. |
| `sales.order.not_found`, `sales.batch.not_found` | 404 | Không có đối tượng. |
| `sales.order.not_open` | 409 | Đơn đã đóng hoặc hủy. |
| `sales.order.has_invoice` | 409 | Đơn đã có hóa đơn. Dùng luồng hủy hóa đơn, điều chỉnh hoặc hoàn tiền. |
| `sales.order.has_active_portions` | 409 | Đơn còn món đã xác nhận. |
| `sales.batch.guest_needs_session` | 400 | Khách gọi món qua phiên bàn đang mở. |
| `sales.order.session_has_open_order` | 409 | Phiên đã có đơn mở. |
| `sales.order.changed` | 409 | Đơn bị người khác đổi cùng lúc; tải lại rồi thử lại. |
| `sales.batch.not_pending` | 409 | Xác nhận, từ chối hoặc hủy một đợt không còn chờ xác nhận. |
| `salesday.day.not_open`, `salesday.day.not_found`, mã phiên của Seating | 400 | Ngày bán hoặc phiên không dùng được. Ở endpoint nhân viên các mã này đi qua `Reply` nên là `400`, khác với Seating và Fulfillment (`409`). |

### Phần món (`/api/sales/portions`)

Ghi chú và hủy phần món. Quy tắc: `400` cho `sales.input.invalid`, `404` cho `sales.portion.not_found`, **mọi mã khác `409`**.

| `code` | HTTP | Khi nào |
|---|---|---|
| `sales.input.invalid` | 400 | Thiếu `version`; hủy mà thiếu lý do hoặc lý do quá 512 ký tự; ghi chú quá 2000 ký tự. |
| `sales.portion.not_found` | 404 | Không có phần món, hoặc sửa ghi chú cho phần món không còn chờ xác nhận. |
| `sales.portion.changed` | 409 | `version` của phần món đã cũ; tải lại. |
| `sales.portion.already_cancelled` | 409 | Phần món đã hủy hoặc đã ở trạng thái không thể hủy nữa. |
| `sales.batch.not_pending` | 409 | Sửa ghi chú cho đợt không còn chờ xác nhận. |
| `sales.order.not_open` | 409 | Đơn đã đóng hoặc hủy. |
| `sales.order.has_invoice` | 409 | Đơn đã có hóa đơn. Dùng luồng hủy hóa đơn, điều chỉnh hoặc hoàn tiền. |
| `sales.order.has_active_portions` | 409 | Đơn còn món đã xác nhận. |
| `sales.batch.guest_needs_session` | 400 | Khách gọi món qua phiên bàn đang mở. |
| `salesday.day.not_open` | 409 | Ngày bán của phần món không còn mở. |

### Đặt món của khách (`/api/public/guest-access/batches`)

Nguồn: [GuestOrders.cs](../../src/Host/Restaurant.Api/Modules/GuestOrders.cs). Mã `qr.token.*` là `401` (bảng mục 2).

| Endpoint | `code` | HTTP |
|---|---|---|
| Gửi đợt | `sales.order.not_open`, `sales.order.changed`, `sales.order.session_has_open_order` | 409 |
| Gửi đợt | mọi mã khác (`sales.batch.line_invalid` kèm `lineErrors[]`, `sales.input.invalid`, ngày bán không mở, phiên đã đóng) | 400 |
| Theo dõi đợt | `sales.batch.not_found` (đợt của khách khác, kể cả cùng bàn, cũng là 404) | 404 |
| Hủy đợt | `sales.batch.not_found` | 404 |
| Hủy đợt | `sales.batch.not_pending`, `sales.order.not_open`, `sales.order.changed`, `salesday.day.not_open` | 409 |
| Hủy đợt | mọi mã khác | 400 |

Gửi đợt thiếu hoặc sai `Idempotency-Key` bị coi là dữ liệu sai (`400`).

Khi gọi `POST /api/billing/orders/{orderId}/close`, mã `sales.order.has_pending_batches` trả 409 nếu còn đợt chờ xác nhận.
Mã `sales.order.processing_incomplete` trả 409 nếu còn món hoặc sự cố chưa xử lý xong. Mã `sales.order.changed` trả 409 khi cần thử lại do dữ liệu hoặc khóa đơn vừa thay đổi.

## 4. Fulfillment

Nguồn: `Problem` trong [FulfillmentEndpoints.cs](../../src/Modules/Fulfillment/Restaurant.Modules.Fulfillment.Presentation/FulfillmentEndpoints.cs)
và `Respond` trong [IncidentEndpoints.cs](../../src/Modules/Fulfillment/Restaurant.Modules.Fulfillment.Presentation/IncidentEndpoints.cs),
`FulfillmentErrors`. Chi tiết: [fulfillment-incidents.md](fulfillment-incidents.md), [fulfillment-realtime.md](fulfillment-realtime.md).

Hai nhóm endpoint ánh xạ hơi khác nhau, nên cột HTTP tách đôi.

| `code` | Phiếu (`/tickets/...`) | Sự cố (`/incidents`) | Khi nào |
|---|---|---|---|
| `fulfillment.input.invalid` | 400 | 400 | Dữ liệu sai: trạm lạ, thiếu `version`, thiếu lý do. |
| `fulfillment.idempotency.required` | 400 | 400 | Thiếu `requestKey` (UUID). |
| `fulfillment.idempotency.conflict` | 400 | 409 | Cùng `requestKey`, khác nội dung. |
| `fulfillment.ticket.station_forbidden` | 403 | 403 | Tài khoản không được thao tác ở trạm này. |
| `fulfillment.ticket.not_found` | 404 | 404 | Không có phiếu. |
| `fulfillment.incident.not_found` | 400 | 404 | Không có sự cố. |
| `fulfillment.ticket.invalid_transition` | 409 | 409 | Chuyển trạng thái phiếu không được phép (ví dụ giao món chưa xong). |
| `fulfillment.ticket.already_processed` | 409 | 409 | Phiếu đã được xử lý, hoặc đã bị thay bằng phiếu làm lại. |
| `fulfillment.ticket.concurrency_conflict` | 409 | 409 | `version` của phiếu đã cũ; tải lại rồi thử lại. |
| `fulfillment.incident.pending` | 409 | 409 | Phiếu đang có sự cố chờ quyết định; mọi chuyển trạng thái bị chặn. |
| `fulfillment.incident.already_decided` | 400 | 409 | Sự cố đã được quyết định. |
| `salesday.day.not_open`, `sales.order.not_open`, `sales.portion.cancelled` | 409 | 409 | Ngày bán, đơn hoặc phần món không còn cho phép thao tác. |

Hai ô lệch giữa hai nhóm (`idempotency.conflict`, `incident.not_found`, `incident.already_decided`) là hiện trạng của code, không phải
thiết kế có chủ đích; frontend nên dựa vào `code`, không dựa vào mã HTTP của các mã này.

## Khi thêm mã mới

Thêm hằng số vào lớp mã lỗi của module (`AccountErrors`, `SeatingErrors`, `SalesErrors`, `FulfillmentErrors`), cập nhật ánh xạ HTTP
của endpoint, rồi cập nhật bảng ở đây. `ErrorCodeDocumentationTests` kiểm tra mọi hằng số đều có mặt trong tài liệu này.
