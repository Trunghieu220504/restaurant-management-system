# Rà soát luồng khách gọi món qua QR

Mốc đối chiếu là mã nguồn local `c7cc965` trong D:\QLNH. Phạm vi gồm Seating, Catalog, Sales, Fulfillment, Billing, Audit, API host, Next.js và các bộ kiểm thử. Không truy cập dữ liệu khách thật hay triển khai lên máy chủ.

## Phát hiện từ mã nguồn

| Khu vực | Hành vi trước khi sửa | Hệ quả và cách xử lý |
| --- | --- | --- |
| Seating | Mã tham gia được dùng một lần trong 10 phút. Quyền truy cập phụ thuộc cookie riêng của tab. | Quét lại từ máy khác không thể dùng cùng mã. Mã mới do nhân viên cấp dùng chung trong phiên, mỗi lần đổi mã nhận quyền riêng. |
| Giỏ hàng | Bản nháp lưu ở trình duyệt theo grantId. Đồng bộ qua sự kiện storage chỉ hoạt động trong cùng trình duyệt. | Grant mới không có giỏ cũ. Chuyển giỏ sang Sales, khóa theo phiên và kiểm tra phiên bản khi ghi. |
| Đặt món | API nhận danh sách phần ăn, đã có khóa chống gửi lại theo grant. | Hai grant có thể cùng đặt một giỏ nếu chỉ dựa vào khóa của từng grant. Bổ sung kiểm tra phiên bản và đổi phiên bản trong giao dịch tạo đợt. |
| Lịch sử | Đã có truy vấn đợt theo phiên. Thông tin hiển thị thiếu giá, tùy chọn, ghi chú và thanh toán. | Tái sử dụng các đợt và chi tiết chính thức. Theo dõi lần chế biến mới nhất, không cộng tiền món hủy hoặc bị từ chối. |
| Thực đơn | Thực đơn công khai lọc bỏ lựa chọn hết hàng. | Trả thêm trạng thái cho trình duyệt đã vào phiên, giữ đường dẫn công khai chỉ xem. |
| Đóng phiên | Seating đã khóa phiên, chặn đơn đang mở, lưu thời điểm và người đóng, thu hồi mã cùng các quyền. | Giữ cơ chế này. Ghi giỏ và gửi món phải qua cùng khóa. Giao diện ngắt đồng bộ và bỏ trạng thái riêng khi bị thu hồi. |
| Audit | Hành động nghiệp vụ nằm ở nhiều module. | Giữ mã sự kiện cũ, bổ sung ngữ cảnh phiên, bàn, đợt, món, trạng thái và số tiền liên quan. |

## Các điểm cần xác minh trước khi nghiệm thu

- Chưa chạy được DLL .NET và kiểm thử SQL trên máy này. Cần xác minh khóa giao dịch, quyền chéo, phát sự kiện bếp, đối soát thanh toán và nội dung audit bằng cơ sở dữ liệu thử riêng.
- Việc đóng phiên dựa vào điều kiện đơn chưa đóng của hệ thống. Cần kiểm tra đường đi từ phục vụ tới tất toán bằng API thật. Không thêm cơ chế bỏ qua công nợ.
- Mã QR dùng chung là thông tin cấp quyền. Chỉ cho người tại bàn xem mã. Ẩn ảnh QR trên màn hình nhân viên không thu hồi ảnh đã chia sẻ. Mọi mã đã cấp cho phiên bị vô hiệu khi đóng phiên.
- Khách cùng phiên có thể xem toàn bộ ghi chú gọi món qua QR của bàn. Không nhập dữ liệu riêng tư vào ghi chú. Chỉ tổng đã thu và còn lại của cả hóa đơn được đưa lên giao diện khách.
- Catalog hiện chưa có trường mô tả riêng trong hợp đồng món. Giao diện dùng biến thể và nhóm tùy chọn thực tế. Ảnh phụ thuộc dữ liệu thực đơn còn khả dụng.
- Các giới hạn đọc áp dụng theo IP. Cần đo tải trên Wi-Fi chung của nhà hàng trước khi tăng tần suất đồng bộ.
