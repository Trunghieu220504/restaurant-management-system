# Trạng thái bàn và điều hướng từ Tổng quan

## Quy tắc

| Trạng thái   | API `status`   | Điều kiện                                                                                   |
| ------------ | -------------- | ------------------------------------------------------------------------------------------- |
| Chưa sử dụng | `CHUA_SU_DUNG` | Bàn không có phiên đang mở.                                                                 |
| Đang trống   | `TRONG`        | Đã mở phiên để đón khách/cho phép mời qua QR, chưa có đợt món được xác nhận trong phiên đó. |
| Đang sử dụng | `DANG_DUNG`    | Phiên đang mở có ít nhất một đợt món đã xác nhận và có món.                                 |

Món còn chờ xác nhận, bị từ chối hoặc hủy trước xác nhận không làm bàn chuyển sang Đang sử dụng. Đơn đã thanh toán/đóng hoặc món đã được xử lý sự cố không tự giải phóng phiên: bàn giữ Đang sử dụng tới khi đóng hoặc chuyển phiên. Đóng phiên đưa bàn về Chưa sử dụng; mở phiên mới không kế thừa trạng thái của lượt khách trước. QR sử dụng phiên hiện có, không có thêm cờ trạng thái riêng khi chỉ mở hộp mời QR.

Bàn Đang trống vẫn có phiên: không được chọn làm bàn đích cho một phiên khác. Chỉ bàn Chưa sử dụng được nhận chuyển phiên. Khi chuyển, trạng thái đi theo phiên; bàn nguồn trở về Chưa sử dụng.

## Triển khai

Seating tính trạng thái từ các phiên hiện đang mở và cổng đọc `ISessionActivityLookup`. Adapter tại Host truy vấn Sales theo tập ID phiên trong một lượt, không gọi từng đơn/bàn và không thêm phụ thuộc từ Seating sang Sales. Bộ đếm, bộ lọc, thẻ bàn và Tổng quan sử dụng cùng trạng thái API. Giữ cơ chế đọc lại/poll hiện có.

Liên kết Tổng quan có dạng `/tables?tableId=12#seating-table-12`. Trang Bàn chọn đúng khu vực, đặt tiêu điểm, cuộn và làm nổi bật bàn sau khi tải dữ liệu. ID phân biệt các bàn trùng tên. Tải lại hoặc mở URL trực tiếp giữ đích; ID không còn tồn tại có thông báo và cho xem sơ đồ. Các lần làm mới nền không giành lại tiêu điểm.

Menu thao tác phiên mở trong luồng bố cục của thẻ, tránh bị cắt ở mép màn hình hoặc nằm sau thanh điều hướng mobile.

## Dữ liệu và tương thích

Không thay đổi schema, migration, quyền hoặc thao tác ghi. JSON giữ nguyên cấu trúc nhưng **ý nghĩa `status` thay đổi và có thêm giá trị `CHUA_SU_DUNG`**. Cần phát hành API và frontend cùng phiên bản, ưu tiên API trước; frontend từ chối cặp trạng thái/phiên không hợp lệ thay vì đoán bàn sẵn sàng. Các client khác đang dùng `TRONG` như điều kiện không có phiên cần cập nhật. Các thao tác chuyển/mở phiên vẫn kiểm tra `session` và được backend kiểm soát.

Khi khôi phục, dùng lại đồng bộ phiên bản API/frontend trước PR; không cần khôi phục dữ liệu vì không có migration hoặc trường lưu trạng thái mới. PR không tự merge hoặc triển khai production.

## Kiểm chứng

- Kiểm thử API frontend: ba trạng thái, ID lớn, quyền danh mục/phiên và phản hồi trạng thái không nhất quán.
- SQL Server: adapter Sales loại bỏ đợt chờ/từ chối/hủy, giữ phiên có đơn xác nhận đã đóng; Seating kiểm tra mở/xác nhận/chuyển/đóng/mở lại.
- Playwright production: ba bộ lọc/bộ đếm, mở và đóng phiên, giới hạn bàn đích, Tổng quan tới đúng bàn/khu vực, reload, ID không tồn tại; 320/390/768/1440 px, sáng/tối và menu phiên.
- Các bài SQL yêu cầu `IDENTITY_TEST_SQLSERVER`; CI tạo cơ sở dữ liệu thử riêng. Không chạy kiểm thử ghi trên website production cho thay đổi này.
