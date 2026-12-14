# Kiểm toán module quản lý đơn hàng

## Kiến trúc và phạm vi

- Web dùng Next.js App Router, React, TypeScript, Tailwind, Radix và TanStack Query. Các trang vận hành dùng phiên đăng nhập của Identity và kiểm tra quyền trước khi hiển thị thao tác.
- Backend là modular monolith ASP.NET Core. Sales, Seating, Catalog, Fulfillment, Billing, Inventory, SalesDay, Identity và Audit có lớp nghiệp vụ và schema EF Core riêng trên SQL Server. Các adapter tại Host phối hợp giao dịch liên module.
- Sales giữ đơn, đợt món, từng phần và ảnh chụp giá/tùy chọn. Seating quản lý phiên bàn và lịch sử chuyển bàn. Catalog định giá, kiểm tra trạng thái bán theo ngày và trả lỗi theo từng phần. Fulfillment xử lý phiếu theo trạm và sự cố. Billing sở hữu nghĩa vụ, các khoản thu, chuyển khoản chờ, miễn thu và hoàn tiền. Inventory quản lý tồn và phát sinh qua luồng vận hành hiện có. SalesDay chặn ghi khi ngày chuyển sang chốt. Audit là nhật ký ghi nối tiếp.
- Identity xác thực bằng bearer token ngắn hạn, hỗ trợ khôi phục phiên qua cookie refresh và kiểm tra tài khoản hiện hành ở backend. Màn đơn dùng `sales.orders.manage`. Các quyền xác nhận, giao món, thu tiền, miễn thu và hoàn tiền được kiểm tra tại từng endpoint.
- Mô hình hiện tại hỗ trợ tại bàn và mang về trong một nhà hàng. Đơn ghi tên, số điện thoại tùy chọn và ghi chú. Hệ thống vận hành thanh toán tiền mặt và chuyển khoản. Các luồng nhiều chi nhánh, giao hàng, thanh toán thẻ, thuế và phí giao hàng cần yêu cầu nghiệp vụ riêng.

Git sạch tại `ab61021` khi bắt đầu. Nhánh kiểm toán lấy mốc này để giữ logic hoàn thành đơn của PR trước. `origin/develop` lúc fetch là `e541b60` và chưa chứa trực tiếp commit `ab61021`. Cần đối chiếu lại hai lịch sử trước khi mở PR.

## Phát hiện đã xác minh

| ID | Mức độ | Quan sát và nguyên nhân | Vị trí | Xử lý |
| --- | --- | --- | --- | --- |
| O-01 | P0 | Xác nhận đợt gọi lại Catalog cả với phần đã hủy. Nếu phần đó hết hàng hoặc đổi giá thì các phần còn lại cũng bị chặn. | `Sales.Application/OrderService.cs`, `ConfirmBatchAsync` | Chỉ định giá phần đang chờ. Kiểm chứng lại danh tính lựa chọn và giá snapshot trước khi ghi Billing và outbox. |
| O-02 | P0 | Màn quầy tạo đơn trước khi chọn món. Lỗi giữa bước tạo và gửi món có thể để lại đơn rỗng. Gửi lại yêu cầu tạo đơn mang về cũ có thể cấp mã mới. | `live-orders.tsx` cũ, `OrderService.CreateOrderAsync` | Quầy sử dụng lệnh Sales mang theo đợt đầu tiên. Toàn bộ đơn và đợt món commit cùng nhau. Khóa yêu cầu và dấu vân tay ngăn ghi trùng khi mất phản hồi. |
| O-03 | P0 | Đọc phiên bàn mở và lưu đơn diễn ra qua các giao dịch khác nhau. Lệnh đóng phiên có thể đọc chưa có đơn, sau đó phiên đóng trong lúc phía Sales vẫn giữ kết quả đọc cũ. | `OrderService.CreateOrderAsync`, `SeatingSessionLookup.cs`, `SeatingSessions.CloseCoreAsync` | Sau khi lấy khóa ngày, Sales đọc lại dưới khóa cập nhật phiên trong cùng giao dịch. SQL vẫn có chỉ mục duy nhất cho đơn mở trong phiên. |
| O-04 | P1 | Quản lý có thể rút đợt hoặc hủy hóa đơn chưa thu theo luồng Billing. Đơn chưa lập hóa đơn thiếu lệnh hủy đơn có lý do. | `SalesEndpoints.cs`, `OrderInvoiceVoiding.cs`, `DonHang.Cancel` | Hủy đơn chưa có hóa đơn qua lệnh riêng của Manager, có lý do, giao dịch, khóa và audit trước commit. |
| O-05 | P2 | Màn mặc định chỉ đọc đơn mở và tải đầy đủ các phần trong mỗi lần poll. Liên kết theo phiên có thể duyệt nhiều trang trước khi tìm được đơn. | `live-orders.tsx`, `OrderQueries.cs` | Danh sách truy xuất bản tóm tắt có facet và phân trang. Màn nghiệp vụ dùng đường đọc trực tiếp theo đơn hoặc phiên khi cần. |
| O-06 | P2 | Chi tiết dùng tên bàn tại lúc tạo và thiếu nhân viên, thời điểm tạo, tiến độ chế biến, dữ liệu liên hệ và mục nhật ký. | `order-review.tsx`, `OrderQueries.cs` | Bổ sung metadata, dùng tên bàn hiện tại khi phiên đang mở và hiển thị phiếu mới nhất cho từng phần. Manager đọc nhật ký Sales qua API Audit hiện có. |
| O-08 | P1 | Khi refresh token hết hiệu lực giữa lúc gửi, đăng nhập lại tạo lại component POS và mất giỏ cùng khóa thử lại. | `place-order.tsx`, `auth-client.ts` | Giữ bản soạn và khóa yêu cầu trong bộ nhớ của tab cho cùng tài khoản. |
| O-09 | P1 | Hủy đơn qua Billing dùng lý do mặc định và chi tiết đơn không có bản ghi hủy từ Sales. | `OrderInvoiceVoiding.cs`, `InvoiceSettlement.cs`, `invoice-screen.tsx` | Bổ sung lý do trên UI, lưu lý do ở Billing và ghi nhật ký Sales trong cùng giao dịch. |
| O-07 | P3 | Kiểm tra tài liệu mã lỗi báo thiếu mô tả hai mã Sales và tìm không thấy hằng số cho lỗi đóng đơn còn việc. | `SalesRules.cs`, `OrderClosing.cs`, `docs/api/error-codes.md` | Khai báo mã tại Sales và đồng bộ bảng mã lỗi. |

## Ranh giới kiểm tra

- Các trạng thái `MO`, `DONG`, `HUY` của Sales vẫn là trạng thái lưu bền. Trạng thái trong danh sách suy ra từ đợt, phiếu bếp và sổ Billing. Quyết định đóng đơn vẫn chạy các kiểm tra chính thức của Sales và Billing.
- Chỉnh sửa ghi chú và bỏ phần chưa xử lý dùng phiên bản dữ liệu. Chỉnh sửa món đã xác nhận đi qua quy trình sự cố và sổ nghĩa vụ. Luồng chuyển bàn giữ nguyên khóa phiên và các giao dịch. Khách trả trước vẫn giữ phiên bàn cho đến khi nhân viên đóng phiên theo điều kiện Seating.
- Giá tra cứu chính thức là nghĩa vụ Billing gồm các dòng snapshot, điều chỉnh và miễn thu. Trước khi có hóa đơn, tổng tiền món được trình bày dưới dạng tạm tính. Quyền hủy hóa đơn, giảm giá và hoàn tiền hiện có được giữ theo chính sách dự án.
- Một truy vấn SQL tham số hóa đọc trang và thống kê từ cùng tập dữ liệu đã lọc. Chỉ mục thời gian mới hỗ trợ lọc theo mốc tạo. Tìm chứa chuỗi và sắp xếp theo tổng tiền vẫn có thể tốn chi phí ở lịch sử rất dài. Kiểm tra tải ở quy mô staging chưa thực hiện.
- Staging trả trang HTML HTTP 200 và API Sales trả HTTP 401 cho yêu cầu chưa xác thực. Kiểm thử nghiệp vụ được chạy ở local với dữ liệu riêng. Nhật ký UI chỉ truy xuất các sự kiện đơn từ Sales. Chi phí bếp, giao dịch Billing và phiên bàn giữ nhật ký tại các module sở hữu.
