# Kết quả kiểm thử quản lý đơn hàng

## Môi trường và bằng chứng

- SQL Server local trong container nghe loopback. Các fixture dùng database theo UUID của bộ test. Browser thật với tài khoản demo kiểm tra chuỗi đăng nhập, tạo đơn mang về, tìm theo số điện thoại, chi tiết, hủy đơn và nhật ký. SQL demo của lượt kiểm thử được dọn qua lệnh reset có kiểm tra database thử nghiệm.
- Chạy toàn bộ solution với SQL Server thật. Lượt cuối có SQL dùng cấu hình Debug và đạt **5 test kiến trúc và 557 test tích hợp, 0 lỗi, 0 bỏ qua**. Phương thức chuyển khoản, QR và hoàn tiền dùng dữ liệu đối soát thử nghiệm. Sau lượt SQL này, API danh sách bỏ hai số tiền chi tiết thừa trong payload. Lượt xác minh sau đó chạy build và kiểm tra hợp đồng, do phiên SQL thử nghiệm đã hết hạn.
- **89/89 Playwright** trên bản Next.js standalone, gồm mất phản hồi và hết phiên giữa lúc gửi đơn. Các suite trình duyệt có fixture HTTP nên kết quả UI riêng biệt với xác nhận SQL. **95/95 Vitest** ở lượt web unit.
- Build Next.js standalone thành công. Trên Windows, lượt đóng gói đồng thời ban đầu gặp `EPERM` khi tạo thư mục trace. Bản build local thành công khi tuần tự hóa các thao tác mkdir và thử lại trong tiến trình đóng gói. Repo giữ quy trình build thông thường.
- SQL Server thực hiện nâng và hạ migration trên database riêng. ID và mã đơn có sẵn giữ nguyên sau cả hai thao tác. EF xác nhận model khớp migration.
- TypeScript, Prettier và ESLint hoàn thành. ESLint có hai cảnh báo hiện có ở script tạo API và lớp bọc TanStack Table. OpenAPI lấy từ TestServer và client được sinh lại. C# kiểm tra khoảng trắng bằng chế độ thư mục vì Windows chặn named pipe của MSBuild khi chạy formatter theo solution.
- Staging trả 200 cho HTML và 401 với API chưa xác thực. Trang đơn staging đã được quan sát trong trình duyệt có phiên sẵn. Không thực thi nghiệp vụ ghi trên staging.

**Bằng chứng**  
A = `SalesBillingAcceptanceSqlServerTests`. B = `PhuongWeekThreeSqlServerTests`. B4 = `PhuongWeekFourSqlServerTests`. B6 = `PhuongWeekSixSqlServerTests`. S = `SalesSqlServerTests`, `SeatingServiceSqlServerTests`, `SeatingSessionLookupSqlServerTests`. F = `FulfillmentSqlServerTests`, `FulfillmentIncidentSqlServerTests`. W = các spec trong `web/e2e-production` chạy trên standalone. Unit Sales = `SalesOrderServiceTests` và `SalesDomainTests`.

## Danh mục 50 ca

Cột xử lý dẫn tới mã phát hiện trong báo cáo kiểm toán khi cần sửa. Những dòng BLOCKED nêu chứng cứ còn thiếu.

| ID | Ca | Điều kiện | Thao tác | Mong đợi | Thực tế | Kết quả | Nguyên nhân / xử lý | Retest |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TC01 | Hiển thị danh sách | Một đơn chờ và một đơn đóng | Mở `/orders`, gọi API phân trang | Có dữ liệu và thống kê từ máy chủ | Web thật thấy đơn vừa tạo. SQL trả đủ đơn mở, đóng và hủy. | PASS | O-05 | Web thật và A |
| TC02 | Tìm mã đơn | Có đơn đã đóng với mã xác định | Tìm theo mã ở API và đổi từ trang 2 ở UI | Đúng đơn và reset trang | API trả đúng mã. Playwright gửi một truy vấn debounced ở trang 0. | PASS | O-05 | A và W |
| TC03 | Tìm khách, điện thoại | Đơn Nguyễn Hà có số thử nghiệm | Tìm `nguyen` và số trên API, tìm số ở UI | Khớp khách có dấu và số đã lưu | SQL và trình duyệt local tìm đúng đơn. | PASS | O-05 | A và web thật |
| TC04 | Lọc trạng thái đơn | Đơn ở nhiều trạng thái | Chọn tab và truy vấn đơn đã hủy/hoàn thành | Hàng đúng trạng thái, facet còn dùng được | SQL trả đúng đơn hủy và tổng lịch sử. UI chuyển tab Hoàn thành. | PASS | O-05 | A và W |
| TC05 | Lọc trạng thái thanh toán | Đơn chưa thu và hóa đơn thu một phần | Lọc `UNPAID` và đổi chọn `PARTIALLY_PAID` | API và UI dùng trạng thái tiền riêng | SQL lọc được chưa thu, trình duyệt truyền đúng lọc thu một phần. | PASS | O-05 | A và W |
| TC06 | Lọc theo khoảng ngày | Dữ liệu trong ngày và khoảng cũ | Gửi `from/to` cùng ngày Việt Nam, khoảng rỗng và khoảng đảo | Đúng ranh giới ngày, lỗi khi đảo ngày | Đúng 3 đơn trong ngày, khoảng cũ rỗng, khoảng đảo trả 400. | PASS | O-05 | A |
| TC07 | Kết hợp lọc | Có đơn mang về, tên khách và nhân viên | Áp dụng q + loại + nhân viên + trạng thái + thanh toán | Điều kiện kết hợp trả đúng đơn | Chỉ trả đơn Nguyễn Hà phù hợp. | PASS | O-05 | A |
| TC08 | Phân trang và sắp xếp | Có ba đơn và cấu hình một hàng mỗi trang | So sánh hai trang đầu, thử sắp xếp tiền và trang vượt cuối | Mới nhất đầu, trang vượt rỗng và giữ tổng | Trang đầu và thứ hai đúng ID. Qua cuối vẫn nhận tổng lọc. | PASS | O-05 | A và W |
| TC09 | Tạo đơn tại bàn | Phiên bàn hợp lệ và món còn bán | Chọn bàn và tạo đơn có món | Đơn liên kết đúng phiên | Web fixture đối chiếu payload theo phiên. SQL kiểm tra lệnh tạo tự lấy ngày và bàn từ phiên. | PASS | O-02, O-03 | W, S |
| TC10 | Tạo đơn mang về | Ngày mở và thực đơn có món | Chọn món và lưu đơn mang về | Đơn và đợt đầu lưu cùng nhau, không gán bàn | SQL và web thật tạo thành công, trạng thái chờ xác nhận. | PASS | O-02 | A và web thật |
| TC11 | Tạo đơn giao hàng | Hệ thống không có loại giao hàng | Đối chiếu enum và màn quầy | Đánh dấu ngoài nghiệp vụ | Sales chỉ hỗ trợ tại bàn và mang về. | NOT APPLICABLE | Ngoài mô hình hiện tại | Đối chiếu |
| TC12 | Tạo đơn trống | Giỏ rỗng | Bấm tạo hoặc gọi lệnh với danh sách trống | Nút khóa, backend từ chối, không có đơn rỗng | UI khóa nút, service từ chối và kho đơn vẫn rỗng. | PASS | O-02 | W và unit Sales |
| TC13 | Số lượng bằng 0 hoặc âm | Giỏ có một món | Nhập 0 và -1 tại trường số lượng | Chặn số lượng không hợp lệ | Giỏ giữ giá trị 1 khi nhập 0 và -1. Lệnh tạo vẫn gửi đúng một phần hợp lệ. | PASS | Validation số phần | W |
| TC14 | Chọn món hết hàng | Đánh dấu món, biến thể và tùy chọn hết | Gọi Catalog pricing và thử chọn ở UI | Món hết bị chặn | Catalog từ chối cả bốn loại hết hàng. Hai trình duyệt thấy nút món bị khóa. | PASS | Có kiểm tra Catalog | B và W |
| TC15 | Bàn đã có đơn mở | Một phiên và đơn mở | Tạo đơn khác cùng phiên, kiểm tra liên kết vào đơn hiện tại | Một đơn mở duy nhất | Chỉ mục SQL cho một đơn mở. UI đọc trực tiếp theo phiên. | PASS | O-03, O-05 | S và W |
| TC16 | Thiếu thông tin bắt buộc | Đơn tại bàn thiếu phiên hoặc dữ liệu liên hệ sai | Gửi thiếu phiên, thiếu ngày hoặc sai điện thoại | Từ chối dữ liệu không hợp lệ | Sales trả mã phù hợp và không commit dữ liệu. | PASS | O-02 | Unit Sales |
| TC17 | Nhấn tạo nhiều lần | Cùng người gọi và khóa yêu cầu | Gửi đồng thời hai POST giống nhau | Chỉ một đơn và một đợt | SQL trả 201 và 200 replay, cùng ID và một đợt. | PASS | O-02 | A |
| TC18 | Tổng khi đổi số phần | Món fixture giá 35.000 VND | Tăng/hạ số phần và so tổng giỏ | Tổng thay đổi theo số nguyên | Món fixture 35.000 VND. Hai phần hiển thị 70.000, giảm còn một phần hiển thị 35.000. | PASS | Tạm tính giỏ | W |
| TC19 | Gọi thêm món | Đơn mở có đợt đã xác nhận | Thêm đợt mới và xác nhận | Chỉ phần mới phát sinh | Thêm phần mới vào cùng hóa đơn, không lặp phần đã tính. | PASS | Giữ ranh giới đợt | B |
| TC20 | Bỏ món chưa chế biến | Đợt chờ hoặc giỏ đang soạn | Hủy một phần trước xác nhận | Phần hủy không được định giá hoặc gửi bếp | Phần còn lại xác nhận và cộng đúng 60.000 VND. | PASS | O-01 | Unit Sales |
| TC21 | Tăng số lượng | Giỏ đang soạn | Tăng phần trước khi gửi | Thay đổi đúng số phần | Nút tăng đưa số phần từ 1 lên 2 và cập nhật tổng. | PASS | Giữ giỏ trước gửi | W |
| TC22 | Giảm số lượng | Giỏ có từ hai phần | Giảm phần và kiểm tra dòng được gửi | Giảm đúng một phần | Nút giảm đưa số phần từ 2 xuống 1. Payload cuối có đúng một dòng. | PASS | Giữ giỏ trước gửi | W |
| TC23 | Đổi ghi chú | Phần đang chờ | Sửa ghi chú từ quầy và quan sát tab thứ hai | Ghi chú mới hiện, snapshot giá giữ nguyên | Hai trình duyệt nhận ghi chú mới. Domain bảo toàn snapshot. | PASS | Giữ row version | W và unit Sales |
| TC24 | Chuyển bàn | Phiên bàn đang mở và bàn đích trống | Chuyển phiên và tải lại theo ID phiên | Giữ phiên và lịch sử, bàn cũ được giải phóng | SQL xác nhận lịch sử chuyển và grant. Web thấy tên bàn mới. | PASS | Phiên giữ nguyên ID | S và W |
| TC25 | Sửa đơn đã thanh toán | Hóa đơn có thanh toán thành công | Thay giảm giá qua lệnh sửa | Lệnh trực tiếp bị chặn | SQL từ chối thay giảm giá sau thu. Gọi thêm qua đợt mới thuộc luồng khác. | PASS | Hợp đồng Billing | B |
| TC26 | Hai người sửa cùng đơn | Một bản ghi và hai bản đọc | Ghi đồng thời hai phiên bản | Chỉ phiên bản hợp lệ thắng | Một thay đổi được commit, lần ghi cũ bị từ chối. | PASS | Giữ row version | S |
| TC27 | Xác nhận đợt | Đợt chờ có món | Hai nhân viên xác nhận đồng thời | Một lần xác nhận và ghi nghĩa vụ | Một kết quả thành công, một `sales.batch.not_pending`. | PASS | O-01 | A |
| TC28 | Gửi bếp | Đợt đã xác nhận có phần BAR | Phát và gửi lại outbox | Một phiếu đầu tiên đúng trạm | Một phiếu và một inbox sau replay. | PASS | Giữ outbox | A |
| TC29 | Cập nhật từng món | Có phiếu đúng trạm | Chuyển sang đang làm và kiểm tra phiếu mới nhất | Không đổi phiếu khác | UI cập nhật phiếu BAR được chọn. Chi tiết SQL trả đúng ID phần và trạng thái. | PASS | O-06 | A và W |
| TC30 | Hoàn thành phục vụ | Phiếu đã sẵn sàng | Hai lệnh giao cùng phần | Ghi một lần và giữ trạng thái đã giao | SQL chỉ ghi một lần. Web mở lại vẫn đọc trạng thái đã giao. | PASS | Giữ Fulfillment | F và W |
| TC31 | Chuyển trạng thái sai | Phần đã hủy hoặc đơn đã đóng | Thử giao phần hủy, thêm đợt vào đơn đóng | Backend từ chối | SQL và domain đều chặn chuyển trạng thái sai. | PASS | Giữ state machine | S và F |
| TC32 | Hủy đơn chưa chế biến | Đơn chờ chưa có hóa đơn, tài khoản Manager | Xác nhận hủy và nhập lý do | Đơn và đợt hủy, lưu lý do | UI thật cập nhật trạng thái. SQL kiểm tra đợt bị rút và audit. | PASS | O-04 | A và web thật |
| TC33 | Hủy đơn đang chế biến | Hóa đơn và phiếu đang làm | Thử hủy đơn tại quầy và hủy hóa đơn | Yêu cầu đi qua quy trình sự cố | API trả 409 `billing.invoice.preparation_started`. Phiếu vẫn đang chế biến và giao dịch trước đó giữ nguyên. | PASS | Chính sách Billing và Fulfillment | A |
| TC34 | Hủy đơn đã thu | Hóa đơn đã có khoản thu | Xem luồng từ chối hủy và duyệt hoàn tiền | Giữ giao dịch gốc | API trả 409 `billing.invoice.payment_exists`. Hóa đơn còn nguyên, 20.000 VND và một khoản thu được giữ lại. | PASS | Chính sách Billing | A |
| TC35 | Thanh toán đủ tiền mặt | Hóa đơn phải thu 100 | Thu đủ và đọc lại hóa đơn | Trạng thái đã thu đủ | SQL trả `DA_THU_DU`, lần thêm đợt tiếp theo mở lại số dư. | PASS | Hợp đồng Billing | B4 |
| TC36 | Khách đưa thiếu tiền | Phải thu 100.000 VND | Thu đủ 100.000 với tiền đưa 99.999 | Từ chối và không sinh khoản thu | SQL từ chối, danh sách giao dịch rỗng. | PASS | Hợp đồng Billing | B |
| TC37 | Tiền thừa | Thu 40.000, khách đưa 50.000 | Ghi khoản tiền mặt và đọc chứng từ | Trả 10.000, ghi thu 40.000 | SQL tính tiền thừa đúng, số thu ròng không cộng khoản dư. | PASS | Hợp đồng Billing | B |
| TC38 | Chuyển khoản thành công | Giao dịch chờ với số tiền đúng | Xác nhận khoản chuyển thử nghiệm | Số thu ròng và trạng thái đổi sau xác nhận | SQL cập nhật đúng. Web fixture chỉ báo thành công khi có phản hồi xác nhận. | PASS | Hợp đồng Billing | B và W |
| TC39 | Chuyển khoản chờ hoặc thất bại | Khoản chuyển chưa đối soát | Đọc trước xác nhận và hủy khoản khác | Chưa ghi đã thu, hủy trả lại hạn mức | SQL ghi số thu ròng 0 khi chờ và trả hạn mức sau hủy. | PASS | Hợp đồng Billing | B |
| TC40 | Thanh toán một phần | Hóa đơn 100.000 VND | Thu 70.000 và đọc số dư | Còn 30.000 | SQL trả đúng số dư và chỉ có một chứng từ thu. | PASS | Hợp đồng Billing | B |
| TC41 | Kết hợp phương thức | Phải thu 100.000 VND | Thu 40.000 tiền mặt và xác nhận 60.000 chuyển khoản | Tổng đủ với hai chứng từ | Hai chứng từ, số thu ròng 100.000, còn thu 0. | PASS | Ca hồi quy bổ sung | B |
| TC42 | Giảm giá hóa đơn | Hóa đơn chưa thu | Thử phần trăm, VND và lưu lại | Đúng điều chỉnh, tránh cộng trùng | SQL kiểm tra thay giá trị trước thu và chặn sau thu. UI qua cả hai chế độ. | PASS | Hợp đồng Billing | B và W |
| TC43 | Gửi thanh toán nhiều lần | Cùng hóa đơn, hai thu ngân và khóa retry | Ghi trùng đồng thời, sau đó gửi lại cùng khóa | Một khoản thu và một phiếu | Một người thắng khi vượt hạn mức. Retry không tạo phiếu thứ hai. | PASS | Idempotency Billing | B |
| TC44 | Hoàn tiền và in lại | Hóa đơn có khoản thu và hoàn một phần | Hoàn khoản hợp lệ rồi đọc tài liệu/luồng in | Sổ gốc còn, in được chứng từ | SQL kiểm tra giới hạn và đối soát hoàn. Web trình bày chứng từ hoàn trên cả hai kích thước. | PASS | Hợp đồng hoàn tiền và chứng từ | B6 và W |
| TC45 | Thiếu quyền hủy | Đăng nhập Staff vào đơn chờ | Gọi trực tiếp endpoint hủy | HTTP 403 | SQL/API trả 403, sau đó Manager hủy cùng đơn thành công. | PASS | O-04 | A |
| TC46 | Truy cập đơn chi nhánh khác | Một cơ sở dữ liệu một nhà hàng | Đối chiếu mô hình đơn và phân quyền | Đánh dấu ngoài nghiệp vụ | Backend có quyền theo vai trò và grant. Hiện không có ID chi nhánh trên đơn. | NOT APPLICABLE | Ngoài mô hình hiện tại | Đối chiếu |
| TC47 | Hết phiên khi đang tạo | Đang soạn giỏ và access/refresh hết hạn | Buộc hết phiên giữa lúc bấm tạo | Không ghi dưới phiên sai, kiểm tra phục hồi giỏ | Trình duyệt nhận 401, yêu cầu đăng nhập lại. Giỏ và bàn phục hồi trong cùng tab, lệnh thử lại dùng cùng khóa và chỉ tạo một đơn. | PASS | O-08 | W và SQL auth |
| TC48 | Mất kết nối khi lưu | Giỏ có món và POST mất phản hồi | Ngắt phản hồi, gửi lại | Giữ giỏ và đúng idempotency key | Web giữ giỏ và dùng lại khóa. SQL với hai POST chỉ tạo một đơn. | PASS | O-02 | A và W |
| TC49 | Đổi giá menu sau khi đặt | Món có giá đã chốt, sau đó Catalog trả giá mới | Xác nhận lại đợt với giá mới và đọc giá lịch sử | Không âm thầm sửa giá snapshot | Unit từ chối xác nhận khi giá đổi. SQL lưu đủ snapshot và các dòng hóa đơn đã xác nhận. | PASS | O-01 | Unit Sales và S |
| TC50 | Nhật ký thao tác | Manager hủy một đơn chưa lập hóa đơn | Mở nhật ký từ trang chi tiết | Có thời điểm, chủ thể, trạng thái, giá trị và lý do | UI thật đọc nội dung hủy. SQL kiểm tra reason gồm MO, số tiền và lý do cùng bản ghi hủy. | PASS | O-04, O-06 | A và web thật |

**Tổng 50 ca** · 48 PASS · 0 FAIL · 0 BLOCKED · 2 NOT APPLICABLE.

## Ca bổ sung đã chạy

| ID | Ca và tiền điều kiện | Kết quả thực tế | Trạng thái |
| --- | --- | --- | --- |
| TC51 | Có đợt chờ gồm hai phần, hủy phần sau đó hết bán, xác nhận phần còn lại | Chỉ định giá và thu nghĩa vụ phần còn hiệu lực | PASS |
| TC52 | Phản hồi tạo đơn không tới quầy, sau đó gửi lại | Một đơn và một đợt với cùng khóa yêu cầu | PASS |
| TC53 | Outbox lần đầu được chèn nhưng lỗi SQL bị tiêm vào giao dịch | Xác nhận và ghi Billing rollback trước khi thử lại | PASS |
| TC54 | Manager đọc đơn hủy, Staff thử hủy bằng HTTP trực tiếp | Manager có nhật ký, Staff nhận 403 | PASS |
| TC55 | Đọc trang rỗng ngoài phạm vi sau lọc | Danh sách rỗng nhưng số đếm còn chính xác | PASS |
| TC56 | Truy vấn từ tài khoản chưa đăng nhập | API danh sách trả 401 | PASS |
| TC57 | Mở liên kết trực tiếp từ bàn khi đơn nằm ngoài trang đầu | Đọc theo phiên một lần, bỏ vòng quét trang | PASS |
| TC58 | Danh sách 390 và 1440 px, điều khiển theo trạng thái | Bố cục vừa viewport, liên kết chi tiết và thu tiền theo trạng thái | PASS |
| TC59 | Đơn chưa thu tiền, nhập lý do hủy hóa đơn và lặp lại cùng khóa | Lý do được lưu trong điều chỉnh Billing và nhật ký đơn. Replay không nhân đôi sự kiện | PASS |
| TC60 | Database Sales ở phiên bản trước có một đơn | Nâng schema giữ mã và ID. Hạ schema xóa các cột bổ sung, giữ đơn | PASS |
