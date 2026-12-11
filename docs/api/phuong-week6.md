# Tuần 6 của Phương

## PHU-6.1 · Hoàn tiền và điều chỉnh nghĩa vụ

Các lệnh POST của Billing dùng `Idempotency-Key` dạng UUID và `businessDayId` của ngày đang bán. Gửi lại cùng khóa và nội dung để nhận kết quả cũ nếu mất phản hồi. Mỗi quyết định mới dùng một khóa mới.

| Thao tác | Endpoint dưới `/api/billing` | Quyền |
| --- | --- | --- |
| Xem các đề nghị của hóa đơn | `GET /invoices/{id}/refunds` | Một trong ba quyền hoàn tiền |
| Đề nghị hoàn một phần hoặc toàn bộ khoản đã thu | `POST /payments/{paymentId}/refunds` | `billing.refunds.request` |
| Duyệt hoặc từ chối đề nghị | `POST /refunds/{refundId}/approve`, `POST /refunds/{refundId}/reject` | `billing.refunds.approve` |
| Ghi kết quả chi hoặc đưa vào chờ đối soát | `POST /refunds/{refundId}/pay` | `billing.refunds.pay` |
| Xác nhận kết quả sau đối soát | `POST /refunds/{refundId}/reconcile` | `billing.refunds.pay` |
| Ghi điều chỉnh nghĩa vụ có dấu | `POST /invoices/{id}/obligation-adjustments` | `billing.waivers.approve` |

Đề nghị gồm `businessDayId`, `amount` theo đồng và `reason`. Hệ thống giữ hạn mức từ lúc duyệt. Nếu hai người cùng duyệt và tổng vượt số tiền còn hoàn được trên khoản thu, một lệnh nhận HTTP 409 với mã `billing.amount.exceeds_available`.

Khi chi, gửi `outcome` là `DANG_CHI`, `THANH_CONG` hoặc `CHO_DOI_SOAT`. Trạng thái chờ đối soát tiếp tục giữ hạn mức và chặn chốt ngày. Khi có bằng chứng, gửi `THANH_CONG` hoặc `HUY` qua endpoint đối soát. Khi xác nhận đã hoàn qua chuyển khoản, gửi `reference` nếu mã tham chiếu chưa được lưu ở bước chi hoặc chờ đối soát. API ghi nhận kết quả chi do nhân viên xác nhận. Phiếu hoàn được lập khi ghi nhận thành công và đọc lại qua API chứng từ.

Ví dụ, hóa đơn hôm qua đã thu 100.000 đồng. Chi hoàn 60.000 đồng hôm nay làm số thu ròng của hóa đơn còn 40.000 đồng. Nghĩa vụ vẫn là 100.000 đồng cho đến khi quản lý ghi một điều chỉnh riêng. Khoản chi hoàn và điều chỉnh phát sinh hôm nay xuất hiện ở ngày hôm nay. Snapshot hôm qua giữ nguyên.

## PHU-6.2 · Điều chỉnh tồn và sửa phiếu nhập

Hai lệnh sau yêu cầu vai trò Manager, quyền `inventory.adjustments.approve` và header `Idempotency-Key`.

| Endpoint | Nội dung |
| --- | --- |
| `POST /api/inventory/adjustments` | Gửi `dayId`, `ingredientId`, `quantity` theo đơn vị chuẩn, `value` là giá trị điều chỉnh và `reason`. Có thể ghi thêm `originalDayId` để tham chiếu ngày gốc. |
| `POST /api/inventory/purchases/{id}/corrections` | Gửi `reason` và `replacement` có cùng cấu trúc với lệnh lập phiếu nhập. Dùng ID trả về để mở phiếu thay thế. |

Lượng điều chỉnh phải khác 0. Giá trị bằng 0 hoặc cùng dấu với lượng. Ví dụ, hao hụt 2 đơn vị trị giá 10.000 đồng ghi `quantity = -2`, `value = -10000`. Hai giá trị này đi vào phép tính bình quân và giá vốn khi chốt ngày.

Sửa phiếu sẽ giữ chi tiết gốc, chuyển phiếu cũ sang `HUY` và tạo phiếu thay thế cùng ngày ở trạng thái trước khi sửa. Dòng giữ nguyên cặp nguyên liệu và đơn vị nhập dùng hệ số đã lưu trên phiếu gốc. Cặp mới dùng hệ số hiện hành. Có thể giữ nhà cung cấp đã lưu trên phiếu gốc sau khi nhà cung cấp ngừng hoạt động. Với phiếu đã có hiệu lực, chỉ phiếu thay thế được tính vào nhập kho và tiền két. Giao dịch ghi cả thay đổi kho và nhật ký có người thực hiện, lý do và mã đối tượng. Nếu ghi nhật ký lỗi, toàn bộ thay đổi được hoàn tác.

## PHU-6.3 · Báo cáo cho quản lý

| Endpoint dưới `/api/reporting` | Kết quả |
| --- | --- |
| `GET /daily?date=2026-11-24` | Tổng kết một ngày đã chốt |
| `GET /range?from=2026-11-01&to=2026-11-24` | Tổng cả kỳ, từng ngày và dòng tiền theo phương thức |
| `GET /items-sold?from=2026-11-01&to=2026-11-24` | Số phần và thành tiền gốc theo tên món đã lưu trên dòng hóa đơn |
| `GET /stock?from=2026-11-01&to=2026-11-24` | Tồn đầu, tồn cuối, giá trị tồn cuối, lượng dùng và giá vốn theo ngày, nguyên liệu và đơn vị |

Khoảng ngày bao gồm cả hai đầu mút. Báo cáo dùng snapshot đã chốt. Ngày chưa có snapshot trả danh sách ngày rỗng. Doanh thu thuần bằng tiền món cộng điều chỉnh có dấu trừ miễn thu. Tiền thu và tiền hoàn được tổng hợp riêng theo phương thức. Chi mua bằng tiền két nằm ở `drawerPurchases`. Lợi nhuận gộp bằng doanh thu thuần trừ giá vốn đã chốt. Bốn endpoint yêu cầu vai trò Manager và quyền `reporting.read`.

## Bổ sung ngày 06/12/2026 · Hai nhiệm vụ UI còn thiếu

### Danh mục kho

Tại `/inventory` → **Danh mục kho**, tài khoản có `inventory.catalog.manage` có thể sửa nguyên liệu, ngừng dùng/khôi phục, sửa nhà cung cấp và cấu hình hệ số quy đổi. Bộ lọc Đang dùng/Ngừng dùng/Tất cả cho phép tìm lại nguyên liệu đã lưu trữ. Thao tác Ngừng dùng hoặc Khôi phục mở form để xem và xác nhận bằng **Lưu thay đổi**.

Nguyên liệu và quy đổi chỉ ghi khi ngày bán ở `DANG_BAN`. Nhà cung cấp có thể sửa khi chưa mở ngày. API tiếp tục chặn ngừng dùng/đổi đơn vị chuẩn/đổi chế độ khi còn tồn hoặc có phát sinh; UI hiển thị lý do và giữ dữ liệu form. Hệ số quy đổi gửi dạng chuỗi thập phân (tối đa 6 chữ số lẻ), hệ số đơn vị chuẩn cố định bằng 1; phiếu nhập cũ giữ snapshot. Sau khi lưu, danh mục và số đếm được tải lại. Tài khoản chỉ có quyền kiểm kê mở thẳng tab số đếm và không gọi API quản lý danh mục.

### KPI ngày bán trên tổng quan

`GET /api/reporting/current` yêu cầu **Manager và `reporting.read`**, trả `Cache-Control: no-store`. Không có ngày hoạt động trả HTTP 200 với JSON `null`. Khi có ngày `DANG_BAN` hoặc `CHO_CHOT`, phản hồi gồm `dayId`, `businessDate`, `status`, `updatedAt`, `charges`, `adjustments`, `waivers`, `netRevenue`, `receipts`, `refunds`, `netCollected`, `methods`.

- `netRevenue = charges + adjustments - waivers`, dùng cùng phép tính với chốt ngày.
- `receipts`/`refunds` chỉ tính giao dịch `THANH_CONG` phát sinh trong ngày bán hiện tại, kể cả hoàn hóa đơn ngày cũ. Chuyển khoản chờ xác nhận, giao dịch hủy và hoàn chờ đối soát không được cộng vào tiền đã thu/hoàn.
- `netCollected = receipts - refunds`, chưa trừ chi mua từ két; đây là dòng tiền, không phải doanh thu hay số dư két.
- `methods` tách tiền mặt và chuyển khoản. Không đưa tiền thừa vào tiền thu.

Tổng quan `/` hiển thị KPI cho quản lý, tự cập nhật mỗi 30 giây khi trang đang hiển thị, cập nhật khi quay lại cửa sổ và có nút tải lại. Khi lỗi tải, UI ẩn số liệu cũ và hiện thông báo. Số liệu tạm tính không tạo hay sửa snapshot báo cáo đã chốt. API giữ khóa ngày trong lúc đọc các tổng để tránh ghép số liệu giữa hai giao dịch; khóa hết thời gian chờ trả HTTP 503 với `reporting.current.busy`.

Sinh lại hợp đồng bằng `dotnet run --file scripts/Export-ReportingOpenApi.cs` từ gốc repo, sau đó chạy `npm run gen:api` trong `web`. Exporter chỉ cập nhật endpoint/schema KPI.

Kiểm chứng bản bổ sung: Docker .NET SDK 10.0.300 + SQL Server 2022 đạt 526/526 test tích hợp và 5/5 test kiến trúc, không bỏ qua; Vitest đạt 82/82. TypeScript và build production đạt; lint không có lỗi, còn 3 warning có sẵn ở file ngoài phạm vi. Playwright CLI với fixture xác nhận sửa, ngừng dùng/khôi phục nguyên liệu, giữ form khi bị chặn còn tồn, sửa nhà cung cấp, quy đổi 6 chữ số lẻ, khóa hệ số chuẩn 1 và hiển thị KPI tại 390px/1440px. Kiểm thử trình duyệt dùng fixture không thay thế nghiệm thu UI nối backend thật. Không thêm migration.

## Bằng chứng kiểm thử

Ngày 24/11/2026, bản phát triển dựa trên `develop@7756dd2` đã chạy các ca sau với SQL Server trong Docker.

| Ca | Kết quả kiểm tra |
| --- | --- |
| T09 | Hai đề nghị 60 cùng được tạo trên khoản thu 100. Khi duyệt đồng thời, chỉ một đề nghị được duyệt. Chờ đối soát giữ hạn mức, chặn chốt và chặn chi lại. Gửi lại xác nhận thành công chỉ tạo một phiếu hoàn. |
| T10 | Hoàn hóa đơn đã đóng vào ngày kế tiếp, kiểm tra nghĩa vụ trước và sau điều chỉnh, chốt ngày mới, rồi đối chiếu dòng tiền và doanh thu của cả hai ngày. |
| Kho và audit | Sửa phiếu đã có hiệu lực, gửi lại yêu cầu, điều chỉnh âm, gây lỗi ghi audit để kiểm tra rollback, sau đó đối chiếu tồn và giá vốn với báo cáo. |
| Quyền báo cáo | Qua HTTP, Manager nhận 200. Staff, Kitchen và Bar nhận 403 trên cả bốn endpoint. |

Các ca nghiệp vụ nằm trong `tests/Restaurant.IntegrationTests/PhuongWeekSixSqlServerTests.cs`. Kiểm thử HTTP dùng luồng đăng nhập sẵn có trong `PhuongWeekFiveSqlServerTests.cs`. Môi trường chạy cần các migration Billing, Inventory, SalesDay và Audit hiện có.
