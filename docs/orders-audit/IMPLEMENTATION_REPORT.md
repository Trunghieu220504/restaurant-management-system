# Thay đổi đã triển khai

## Backend

- `POST /api/sales/orders/with-first-batch` tạo đơn tại bàn hoặc mang về cùng từ 1 đến 20 phần món. Backend tra ngày bán, khóa phiên tại bàn, tra giá Catalog và ghi snapshot. `Idempotency-Key` là UUID. Yêu cầu trùng chủ thể và nội dung trả đơn đã ghi. Tái sử dụng khóa với nội dung hoặc người dùng khác trả xung đột. Đợt đầu tiên vẫn chờ xác nhận theo quy trình của quầy.
- `GET /api/sales/orders/directory` đọc mọi trạng thái với `q`, `type`, `stage`, `payment`, `staff`, `from`, `to`, `sort`, `page` và `pageSize`. Mặc định mới nhất, trang đầu là 0, ngày gồm hai đầu theo giờ Việt Nam. Mọi thống kê áp dụng tìm kiếm, loại đơn, người tạo, thời gian và bộ lọc thanh toán. Lựa chọn tab chỉ giới hạn các hàng, nên số đếm các tab còn lại vẫn dùng được. Nhóm Chờ thanh toán bao gồm các đơn đủ điều kiện chờ đóng.
- `GET /api/sales/orders/session/{sessionId}` đọc đơn mở trực tiếp theo phiên. `GET /api/sales/orders/{orderId}` bổ sung giờ tạo, điện thoại, ghi chú, nhân viên, tên bàn hiện tại khi có và trạng thái phiếu mới nhất theo từng phần. `GET /api/sales/orders/` và lệnh tạo cũ giữ hợp đồng tương thích với các luồng hiện có.
- `POST /api/sales/orders/{orderId}/cancel` dành cho Manager. Lệnh yêu cầu lý do nhập một dòng tối đa 400 ký tự, ngày mở và đơn chưa có hóa đơn. Đợt món chờ được rút trong cùng giao dịch. Nhật ký lưu mã tham chiếu đơn, người thực hiện, thời điểm, lý do, trạng thái trước và giá trị tạm tính. Hủy đơn không tự đóng phiên bàn. Với đơn có hóa đơn, quy trình Billing và sự cố hiện hành quyết định xử lý phần việc, nghĩa vụ và khoản đã thu.
- Hủy hóa đơn chưa thu nhận trường `reason`, ghi lại trong điều chỉnh Billing và audit của cả Billing lẫn đơn Sales. Màn quầy yêu cầu lý do. API vẫn nhận body cũ thiếu lý do để tương thích. Khoản đã thu và phiếu đã bắt đầu chế biến chặn hủy. Các màn hoàn tiền và sự cố vẫn xử lý thay đổi được phép.
- ConfirmBatch chỉ kiểm tra phần chờ xác nhận. Nếu Catalog đổi giá phần còn hiệu lực, backend yêu cầu xử lý lại thay vì sửa đơn giá đã chốt. Billing, Fulfillment và Audit đi qua transaction và outbox hiện hành.

## Frontend

- `/orders` là danh sách với thống kê gọn, tab có số lượng, tìm kiếm có debounce 300 ms, bộ lọc và phân trang lưu trên URL. Bảng desktop chuyển thành danh sách gọn trên màn hình hẹp. Tiền định dạng VND và giờ theo `Asia/Ho_Chi_Minh`.
- `/orders?view=create` dùng lại `OrderComposer` theo bố cục POS. Nhân viên chọn món, biến thể, topping và số phần rồi điền thông tin đơn trong giỏ. Tổng tạm tính và nút gửi cố định trong vùng giỏ. Bàn đã có đơn hiện liên kết mở đơn đang chạy. Khi chưa biết server đã lưu hay chưa, quầy giữ giỏ và cho gửi lại cùng nội dung và khóa yêu cầu.
- `/orders?view=work` giữ các việc gọi thêm, xác nhận theo quyền, giao món, thu tiền và xử lý ngoại lệ. Các liên kết từ bàn, ngày bán, hóa đơn, hoàn tiền và sự cố vẫn dẫn đến luồng tương ứng.
- Chi tiết đơn dùng trang riêng để chia bàn/khách, người tạo, món, tiến độ, ghi chú, nghĩa vụ, số đã thu ròng và còn thiếu. Hủy đơn có hộp xác nhận. Manager có thể mở nhật ký Sales ngay tại chi tiết. Hóa đơn, in phiếu, giảm giá và các lệnh hoàn tiền dùng các màn vận hành đã có.
- Giỏ được giữ khi gửi thất bại, kể cả khi hết phiên và cùng tài khoản đăng nhập lại trong cùng tab. Khóa của yêu cầu đang chờ đối chiếu được giữ cùng nội dung. Dữ liệu soạn nằm trong bộ nhớ của tab. Quầy cảnh báo khi rời trang qua liên kết hoặc tải lại. Tải lại toàn bộ tab hoặc đóng tab sẽ bỏ bộ nhớ bản soạn.

## Ảnh giao diện

Ảnh dùng dữ liệu kiểm thử local. Ảnh trước lấy từ mã `ab61021`. Ảnh sau lấy từ Next.js standalone.

- [Trước khi refactor](screenshots/orders-before.png)
- [Sau khi refactor ở 1440 px](screenshots/orders-desktop.png)
- [Sau khi refactor ở 390 px](screenshots/orders-mobile.png)

## Migration và khôi phục

Migration `20261206120741_AddOrderWorkspaceDetails` thêm ba cột nullable `SoDienThoaiKhach`, `GhiChu`, `DauVanTayTao` và chỉ mục `IX_DonHang_TaoLuc_Id`. Không backfill thông tin khách cho đơn cũ. Hệ thống không cần thêm bảng khách hàng, hóa đơn hay giao dịch mới.

Khi phát hành, chạy migration Sales theo quy trình migration trong repository trước khi API mới nhận request. Rollback ứng dụng có thể giữ các cột nullable và chỉ mục. Nếu bắt buộc hạ schema, sao lưu các giá trị mới và ngừng quầy mới trước khi dùng Down. Down xóa chỉ mục cùng ba cột bổ sung, đồng thời làm mất metadata và dấu vân tay nếu chưa sao lưu. Các bản ghi đơn và tiền giữ nguyên trong thao tác Down.

Chưa triển khai staging. Xem kết quả kiểm thử và giới hạn đóng gói local tại [TEST_REPORT.md](TEST_REPORT.md).
