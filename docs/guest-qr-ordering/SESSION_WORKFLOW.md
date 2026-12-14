# Vòng đời phiên QR

```mermaid
sequenceDiagram
    actor NV as Nhân viên
    participant S as Seating
    participant G as Khách A và thiết bị khác
    participant D as Sales
    participant F as Bếp và Billing
    NV->>S: Mở phiên và cấp QR mới
    G->>S: Đổi mã QR theo bàn
    S->>S: Kiểm tra hash, ngày bán, bàn và phiên mở
    S-->>G: Quyền riêng cho thiết bị
    G->>D: Đọc giỏ và lịch sử theo quyền
    G->>D: Ghi món kèm phiên bản giỏ
    D->>S: Khóa và kiểm tra lại quyền
    alt Phiên bản không khớp
        D-->>G: 409, tải lại giỏ hiện tại
    else Hợp lệ
        D-->>G: Giỏ mới với giá từ Catalog
    end
    G->>D: Xác nhận phiên bản giỏ và khóa gửi lại
    D->>S: Khóa phiên trong giao dịch
    D->>D: Kiểm tra trùng, giá và tình trạng món
    D->>D: Lưu đợt chờ xác nhận và làm trống đúng phiên bản
    D-->>G: Biên nhận
    NV->>D: Xác nhận hoặc từ chối
    D->>F: Phát sự kiện khi xác nhận
    G->>D: Đọc lại đợt, món và thanh toán
    NV->>S: Đóng phiên
    alt Còn đơn mở
        S-->>NV: Từ chối đóng
    else Được phép
        S->>S: Ghi người đóng, thời điểm và thu hồi mã, quyền
        S-->>G: Từ chối lần kiểm tra tiếp theo
        NV->>S: Mở phiên khác và cấp QR mới
        S-->>NV: Mã khác, không kế thừa giỏ hoặc đơn
    end
```

## Quy tắc khi hai yêu cầu diễn ra đồng thời

1. Khi đổi QR, server tìm phiên theo bản băm, kiểm tra ngày bán và đọc lại mã sau khi lấy khóa phiên. Mã công khai của bàn không đủ để truy cập dữ liệu khách.
2. Ghi giỏ và đặt món đi qua khóa ngày bán rồi khóa cập nhật phiên. Nếu một thiết bị vừa ghi, thao tác sửa cũ bị từ chối. Chỉ thao tác thêm bị từ chối rõ ràng vì lệch phiên bản được thử lại một lần.
3. Nếu thêm món hoàn tất trước khi gửi, yêu cầu gửi cũ nhận 409 để khách xem lại giỏ. Nếu gửi hoàn tất trước, món thêm tiếp theo thuộc giỏ mới. Giao dịch thất bại không làm mất giỏ. Mất phản hồi sau commit được xử lý bằng cách đọc lại giỏ và lịch sử.
4. Nếu đóng phiên thắng, thiết bị mất quyền. Nếu gửi thắng, đơn đang mở ngăn đóng phiên. Trạng thái đóng nằm ở DongLuc và NguoiDongId. Không xóa lịch sử, hóa đơn hay nhật ký.
5. Khách quét lại cùng QR nhận grant mới trỏ tới cùng phiên đang mở. Giao diện kiểm tra lại quyền mỗi 15 giây, đồng bộ giỏ và đơn theo chu kỳ 8 giây khi rảnh. Mất mạng có thể trì hoãn việc phát hiện phiên đã đóng. Khi quyền hết hạn sau 4 giờ, khách quét lại mã còn hiệu lực.
