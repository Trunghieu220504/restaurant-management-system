# Luồng xử lý đơn hàng

```mermaid
flowchart TD
    A["Chọn tại bàn hoặc mang về"] --> B{"Tại bàn?"}
    B -->|Có| C["Tìm phiên bàn đang mở"]
    C --> D{"Phiên có đơn mở?"}
    D -->|Có| E["Mở đơn và soạn đợt bổ sung"]
    D -->|Chưa| F["Soạn đợt đầu"]
    B -->|Không| F
    F --> G["Khóa ngày và phiên khi cần, định giá, lưu đơn và đợt"]
    E --> H["Lưu đợt bổ sung có khóa yêu cầu"]
    G --> I["Đợt chờ xác nhận"]
    H --> I
    I --> J["Xác nhận phần còn hiệu lực"]
    I --> K["Rút, từ chối hoặc hủy đơn hợp lệ"]
    J --> L["Ghi nghĩa vụ và phát sự kiện đợt đã xác nhận"]
    L --> M["Bếp và bar nhận từng phiếu"]
    M --> N["Chế biến, sẵn sàng, giao món hoặc xử lý sự cố"]
    L --> O["Thu tiền, giảm giá, miễn thu, hoàn tiền theo quyền"]
    N --> P{"Hết đợt chờ, món và nghĩa vụ đều đã xử lý?"}
    O --> P
    P -->|Có| Q["Đóng đơn và cập nhật hoàn thành"]
    P -->|Chưa| R["Giữ đơn mở và hiển thị việc còn lại"]
    Q --> S["Đóng phiên bàn riêng khi không còn đơn mở"]
```

```mermaid
stateDiagram-v2
    state "Đơn hàng" as Order {
        [*] --> MO
        MO --> DONG: Đủ điều kiện đóng
        MO --> HUY: Hủy hợp lệ
        DONG --> [*]
        HUY --> [*]
    }
    state "Phiếu chế biến" as Item {
        [*] --> MOI
        MOI --> DANG_LAM
        DANG_LAM --> SAN_SANG
        SAN_SANG --> DA_GIAO
        MOI --> DA_HUY: Hủy hợp lệ
        DANG_LAM --> DA_HUY: Duyệt sự cố
        SAN_SANG --> DA_HUY: Duyệt sự cố
    }
```

## Đơn, đợt và bàn

- Đợt ở `CHO_XAC_NHAN` chuyển sang `DA_XAC_NHAN`, `DA_TU_CHOI` hoặc `DA_HUY`. Một đợt có thể còn phần đã hủy từ trước. Xác nhận chỉ xử lý phần đang chờ và không phát lại các phần cũ.
- Đơn `MO` cho phép gọi thêm. Lệnh viết lấy khóa ngày trước khóa đơn. Tạo đơn tại bàn kiểm tra lại khóa phiên trước khi giữ khóa cấp mã đơn. Chuyển bàn giữ cùng ID phiên. Chỉ đóng phiên qua thao tác Seating khi không còn đơn mở.
- Đơn `DONG` và `HUY` lưu lịch sử. Sự cố làm lại tạo phiếu mới, còn các phiếu cũ giữ lịch sử. Món đã giao hoặc đã sử dụng nguyên liệu phải đi qua nghiệp vụ sự cố, điều chỉnh hoặc hoàn tiền có quyền.

## Thu tiền và hoàn tiền

- Nghĩa vụ bằng tổng ảnh chụp dòng hóa đơn cộng các điều chỉnh, trừ miễn thu và chặn dưới tại 0. Giảm giá theo phần trăm hoặc VND được ghi dưới dạng điều chỉnh nghĩa vụ của Billing. Không áp thêm thuế hay phí giao hàng ở quầy.
- Thu ròng bằng tổng khoản thu thành công trừ hoàn tiền thành công. Tiền còn phải thu bằng phần dương của nghĩa vụ trừ thu ròng. Khoản chuyển đang chờ giữ hạn mức thu và chưa tính là thu thành công. Tiền thừa bằng tiền khách đưa trừ số tiền ghi có của khoản tiền mặt.
- Thu tiền và hoàn tiền dùng khóa yêu cầu và giao dịch. Hoàn tiền tạo khoản riêng liên kết với giao dịch gốc, giữ nguyên chứng từ gốc. Chỉ hoàn trong giới hạn còn được hoàn. Khi bếp, khoản chuyển hoặc yêu cầu hoàn tiền chưa xử lý xong, lệnh đóng đơn từ chối và giữ đơn mở.

## Phân quyền

| Người dùng | Phạm vi |
| --- | --- |
| Staff | Các quyền thực tế được cấp cho gọi món, xác nhận, giao món, thu tiền và in hóa đơn. |
| Kitchen / Bar | Nhận và cập nhật phiếu tại trạm được phép. Quyền quầy và ghi giao dịch được kiểm tra riêng. |
| Manager | Các quyền quầy đã cấp, hủy đơn chưa có hóa đơn, duyệt sự cố, duyệt hoặc xử lý hoàn tiền và xem Audit. |
| Khách QR | Gửi và xem đợt của grant hợp lệ trong phiên. Không đọc danh sách và chi tiết quầy. |
