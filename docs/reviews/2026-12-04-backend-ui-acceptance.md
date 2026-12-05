# Kiểm thử giao diện với backend Docker

## Kiểm thử giao diện với backend Docker

Ngày 04/12/2026. Kết luận: luồng vận hành chính chạy được với API, SQL Server và SignalR thật trên Docker. Giao diện bám hướng phân công theo vai trò và tách công việc đã đề xuất; chưa tương đương toàn bộ mockup về cách trình bày và độ nổi bật.

31/31 nhóm kiểm tra backend thật đạt ở lần xác nhận cuối. Sau khi sửa hai lỗi UI tìm thấy trong nghiệm thu, 88 kiểm thử frontend và 63 kiểm thử Playwright hồi quy đều đạt. Bộ 63 ca dùng API fixture trong trình duyệt; hai bộ hồi quy được thống kê riêng với nghiệm thu backend thật.

| Chỉ số đối soát | Kết quả thực tế |
| --- | --- |
| Đơn DH-0001 | 2 phần: món Bếp 50.000 đồng và đồ Bar 20.000 đồng |
| Thu tiền mặt | 70.000 đồng, 1 khoản thu, hóa đơn còn phải thu 0 đồng |
| Chốt ngày | 500.000 đầu ngày + 70.000 thu = 570.000 đồng kiểm đếm; chênh lệch 0 |
| Báo cáo đã chốt | Doanh thu thuần 70.000 đồng; giữ nguyên sau refresh |

**Môi trường** http://localhost:3187/login. Tài khoản hai.manager dùng mật khẩu đã cung cấp. Bốn tài khoản hai.* được tạo lại trong DB Docker riêng; kết quả không phải bằng chứng dữ liệu hay tài khoản trên website production đã được kiểm tra.

Nhánh fix/hai-ui-backend-acceptance trên develop 1fb335b đã merge PR giao diện #139. Bản sửa nghiệm thu dbdaad448187764096f448da1170253a44dd653d. Frontend Docker dùng cùng nội dung mã đã kiểm thử (git diff so với cdb42e4 bằng 0); backend giữ image từ nền fbf3f26. PR nền đã được Phương Duy approve: https://github.com/Trunghieu220504/restaurant-management-system/pull/139.

Trạng thái bàn giao: Docker đang chạy, đơn và phiên UAT đã đóng, ngày 04/12/2026 đã chốt. Không tự mở ngày giả để tạo dữ liệu trình diễn. Tài khoản UAT phụ đã khóa lại; bốn tài khoản được cung cấp vẫn sử dụng được.


## Phạm vi kiểm thử với backend thật

| Mã kiểm tra | Nội dung và bằng chứng | Kết quả |
| --- | --- | --- |
| M01, ROLE | Đăng nhập bốn vai trò; điểm vào đúng; Kitchen/Bar bị chặn API tài chính bằng 403. | Đạt |
| M02, READ-* (8) | Tổng quan khớp checklist; mở Bàn, Đơn, Thực đơn, Kho, Ngày bán, Báo cáo, Nhân viên, Hồ sơ. | Đạt |
| RESP, FOCUS | 28 tổ hợp trang/viewport; không tràn ngang cấp trang, không nút hiển thị thiếu tên; menu giữ focus và Escape trả focus. | Đạt |
| CAT01–CAT03 | Thêm món 50.000; hết tạm/mở bán; ngừng dùng, lọc lịch sử và khôi phục. | Đạt |
| TAB01, ORD01–02 | Mở phiên bàn, tạo đơn, gửi/xác nhận 2 đợt; số tiền hóa đơn đúng. | Đạt |
| CLOSE-BLOCK | Không chốt khi còn đơn, phiên hoặc món chưa hoàn tất; có liên kết xử lý. | Đạt |
| KDS, SERVE | Hai trạm kết nối realtime, xử lý đúng phiếu; quản lý giao 2 phần; API xác nhận DA_GIAO. | Đạt |
| PAY, ORD-CLOSE | Thu tiền mặt thật, đóng đơn; phiên chỉ đóng khi xác nhận khách rời. | Đạt |
| ACCOUNT, ACCOUNT-RESET | Tạo/đổi vai trò/khóa/mở/reset tài khoản phụ; đăng nhập sau reset; không nâng cấp Manager (403). | Đạt |
| COUNT, FINALIZE, REPORT | Duyệt 2 số đếm tồn; đối soát/chốt ngày; lưu snapshot và báo cáo sau refresh. | Đạt |
| FINAL-READ, FINAL-LAYOUT | Sau sửa Docker: tiền vẫn khớp, header đúng; 20 tổ hợp trang/viewport không tràn ngang. | Đạt |

Viewport 320×740, 390×844, 844×390 và 1440×900. Không có lỗi JavaScript pageerror trong các phiên nghiệm thu. Đây là kiểm tra giao diện responsive bằng Chromium, chưa phải chứng nhận WCAG hoặc đo hiệu năng tải cao.


## Đối chiếu với đề xuất giao diện

| Hạng mục | Mức khớp | Nhận xét và hướng cải thiện |
| --- | --- | --- |
| Điểm vào và điều hướng | Đạt | Manager vào tổng quan, Staff vào Bàn, Bếp/Bar vào đúng trạm. Icon và thao tác chính dễ nhận diện. |
| Không gian đơn hàng | Đạt | Tách Gọi món, Chờ xác nhận, Giao món, Thu tiền; giữ ngữ cảnh đơn và ranh giới quyền. |
| Tổng quan | Đạt về logic | Hiển thị việc tồn từ checklist thật. Chưa có KPI tài chính và biểu đồ xu hướng giống mockup; cần API và định nghĩa chỉ số trước khi bổ sung. |
| KDS | Đạt một phần | Có tab và lưới responsive. Cần tăng nổi bật thời gian chờ và ưu tiên phiếu lâu; một phiếu trên ảnh không chứng minh được mật độ khi đông. |
| Màu sắc | Đạt một phần | Teal cho hành động, xanh/hổ phách cho trạng thái, có nhãn chữ. Nên tách rõ màu Mới/Đang làm/Sẵn sàng và đo contrast trên toàn bộ trạng thái. |
| Báo cáo | Đạt về số liệu | Doanh thu và dòng tiền tách rõ. Chưa có biểu đồ xu hướng/so sánh kỳ và bảng món bán chạy như hình đề xuất. |
| Danh mục và tài khoản | Đạt | Vòng đời khác hết tạm; quản lý tài khoản cấp dưới qua UI và server cùng giới hạn quyền. |
| Di động | Đạt phạm vi đo | Không tràn ngang cấp trang, có drawer và điều hướng đáy. Cần kiểm tra máy thật, bàn phím ảo, zoom và screen reader. |

Mức “bắt mắt” được đánh giá bằng cấu trúc, độ nhấn và tính nhất quán nhìn thấy trong ảnh. Chưa thực hiện thử nghiệm với nhân viên thực tế nên chưa kết luận giảm thời gian thao tác hoặc tăng hài lòng.


## Tổng quan: ảnh cũ và bản chạy thật

![Trước: tổng quan trên staging, ảnh từ đợt khảo sát trước](assets/backend-ui/before-manager-dashboard-desktop.png)

![Sau triển khai: tổng quan Docker với checklist backend thật](assets/backend-ui/manager-overview-desktop.png)

*Trái: website cũ từ khảo sát trước. Phải: bản triển khai trong Docker tại đầu lượt nghiệm thu. Hai nguồn dữ liệu khác nhau; không so sánh số lượng nghiệp vụ giữa hai ảnh.*

**Lý do và mức khớp** Tổng quan mới tập trung việc còn tồn, cho quản lý mở đúng nơi xử lý. Thông tin có thứ bậc và khoảng thở rõ; bảng tài chính trong mockup chưa được thêm vì cần nguồn số liệu đúng.

**Hướng cải thiện** Ưu tiên làm đậm các blocker còn tồn và gom hành động liên quan trên cùng hàng. Chỉ thêm KPI bán hàng khi có định nghĩa theo ngày đang mở và API tương ứng; không thay số chưa có bằng 0.


## Đơn hàng: mockup và kết quả nghiệp vụ

![Mockup đề xuất không phải sản phẩm đang chạy](assets/backend-ui/after-staff-orders-desktop.png)

![Bản chạy thật: hóa đơn 70.000 đồng đã thu đủ](assets/backend-ui/manager-paid-order.png)

*Trái: mockup trong đề xuất trước. Phải: giao diện đang chạy bằng tài khoản quản lý, tab Thu tiền. Khác vai trò, tab và dữ liệu; đối chiếu tổ chức thao tác, không đối chiếu pixel hoặc số tiền.*

**Kết quả** Luồng đã giữ danh sách đơn, ngữ cảnh bàn và tab công việc. Thu tiền hiển thị tổng nghĩa vụ, đã thu, còn phải thu; sau thu chỉ có một giao dịch và còn phải thu bằng 0.

**Hướng cải thiện** Khi hóa đơn thu đủ, nên thu gọn vùng nhập khoản thu đang bị vô hiệu hóa và nhấn rõ hành động “Đóng đơn đã xử lý xong”. Cách này giảm khoảng trống và giúp người quản lý thấy bước tiếp theo.


## Bếp và Bar: đúng trạm, cần tăng độ nổi bật

![Bếp: phiếu sẵn sàng trước bản sửa múi giờ](assets/backend-ui/kitchen-ready.png)

![Bar: phiếu sẵn sàng trước bản sửa múi giờ](assets/backend-ui/bar-ready.png)

*Ảnh nghiệp vụ thật chụp trước bản sửa nghiệm thu. Con số “7 giờ” trên ảnh là lỗi đã tìm thấy, không phải thời gian chế biến thực. Hai trạm không có nút Giao món.*

**Đã sửa** SQL trả timestamp UTC không có hậu tố múi giờ, ví dụ 2026-12-04T08:23:42.3632526. Trình duyệt tại Việt Nam hiểu như giờ địa phương, làm đồng hồ cộng thêm 7 giờ. Đã chuẩn hóa timestamp thiếu zone thành UTC khi tính thời gian chờ; giữ nguyên giá trị đã có Z hoặc offset.

**Kiểm chứng** Kiểm thử đơn vị với timestamp SQL và offset +07:00, cùng Playwright trong timezone Asia/Ho_Chi_Minh đều đạt. Đây là bằng chứng hồi quy bằng fixture; không ghi nhận ảnh ở trang này là ảnh sau sửa.

**Hướng cải thiện** Bổ sung badge thời gian theo ngưỡng vận hành và mức ưu tiên bằng cả chữ/icon và màu; thống nhất nhấn nút Bắt đầu/Hoàn thành. Cần kiểm thử 20–50 phiếu thật để xác nhận mật độ.


## Danh mục và tài khoản: logic đã được đối chiếu

![Hết tạm giữ món trong vòng đời đang dùng](assets/backend-ui/manager-menu-soldout.png)

![Tài khoản UAT đã kiểm tra reset và khóa lại](assets/backend-ui/manager-disposable-account-locked.png)

*Hai ảnh lấy từ API và DB Docker thật. Mật khẩu, cookie và access token không nằm trong báo cáo.*

**Danh mục** Món hết tạm vẫn active trong Catalog; Availability ghi soldOut và có thể bật bán lại. Ngừng dùng có bộ lọc riêng và khôi phục được, không làm mất lịch sử.

**Tài khoản** Manager tạo tài khoản cấp dưới, đổi sang Bếp, khóa/mở, reset và đăng nhập bằng mật khẩu mới. API từ chối nâng tài khoản này thành Manager bằng 403. Tài khoản thử đã khóa lại sau kiểm thử.

**Hướng cải thiện** Đổi các tên rút gọn như “QL món ăn” thành tên nghiệp vụ nhất quán; tối ưu hàng thao tác tài khoản khi danh sách dài. Các tên nguyên liệu HAI_DEMO_* và món UAT chỉ là dữ liệu thử.


## Báo cáo: số liệu khớp sau chốt ngày

![Bản sửa cuối: báo cáo 70.000 đồng và header chưa mở ngày bán](assets/backend-ui/final-reports-desktop.png)

*Ảnh sau bản sửa Docker. Doanh thu thuần và tiền đã thu đều 70.000 đồng; hóa đơn, snapshot và Reporting API được kiểm tra chéo. Header không còn báo Đang bán khi ngày đã chốt.*

Giá vốn bằng 0 vì dữ liệu demo khởi tạo tồn bằng 0, chưa có nhập kho/giá mua và định mức tiêu hao. Lợi nhuận gộp 70.000 đồng ở đây chỉ là kết quả của bộ dữ liệu thử, chưa chứng minh tính đúng giá vốn nhà hàng thực tế.


## Đối soát và lịch sử ngày bán

![Đối soát thật trước xác nhận chốt](assets/backend-ui/manager-settlement-preview.png)

![Lịch sử snapshot sau sửa header](assets/backend-ui/final-day-history.png)

*Trái: chuẩn bị chốt ngày, 570.000 đồng dự kiến. Phải: lịch sử doanh thu ngày đã chốt. Ngày mới chưa được mở.*

**Kết quả** Chốt bị khóa khi còn đơn, phiên, món hoặc kiểm kê chưa duyệt. Sau khi hoàn tất tất cả điều kiện, kiểm đếm 570.000 đồng cho chênh lệch 0 và lưu snapshot phiên bản 1. Lịch sử truy xuất lại đúng 70.000 đồng doanh thu.

**Đã sửa và kiểm chứng** Lỗi header giữ trạng thái cũ sau chốt đã được sửa bằng sự kiện đồng bộ ngày bán sau đọc và thay đổi trạng thái. Playwright đã kiểm tra yêu cầu chốt, hủy yêu cầu và xác nhận chốt không cần chuyển trang; bản Docker cuối được đọc lại với ngày đã đóng.


## Di động: bố cục giữ được các tác vụ chính

![Tổng quan mobile trước chốt](assets/backend-ui/manager-overview-mobile.png)

![Danh mục mobile trong lượt baseline](assets/backend-ui/manager-menu-mobile.png)

![Báo cáo mobile sau sửa và chốt ngày](assets/backend-ui/final-reports-mobile.png)

*Ảnh 390×844 px ở các thời điểm nghiệp vụ khác nhau. 28 phép đo baseline và 20 phép đo sau sửa không phát hiện tràn ngang cấp trang; không suy ra mọi bảng con đều không cần cuộn.*

Menu điện thoại giữ focus khi Tab, Escape đóng và trả focus. Điều hướng đáy giữ tác vụ chính trong tầm chạm. Cần kiểm tra tiếp trên iPhone/Android thật và khi mở bàn phím ảo; bộ nghiệm thu này chưa đo contrast toàn trang hoặc kiểm tra đọc màn hình.


## Việc còn lại và điều kiện phát hành

| Ưu tiên | Đề xuất | Lý do và điều kiện xác nhận |
| --- | --- | --- |
| P1 | Nhấn thời gian chờ và phiếu ưu tiên ở KDS | Trạng thái hiện vẫn dựa nhiều vào tab; cần ngưỡng vận hành do nhà hàng thống nhất và thử với nhiều phiếu. |
| P1 | Nghiệm thu giá vốn với nhập kho và định mức thật | Bộ demo tồn 0 không kiểm chứng tính giá; cần dữ liệu đầu kỳ, giá mua, xuất/hoàn và chênh lệch kiểm kê. |
| P2 | Thu gọn form thu tiền sau khi thanh toán đủ | Nổi bật bước đóng đơn, giảm vùng nhập đã vô hiệu hóa. |
| P2 | Hoàn thiện nội dung và bộ màu trạng thái | Bỏ “Dữ liệu Inventory API thật”, thống nhất tên trang; đo contrast và thêm dấu hiệu không chỉ dựa màu. |
| P2 | Xu hướng và so sánh kỳ trong báo cáo | Bổ sung sau khi định nghĩa chỉ số/API rõ; không tạo biểu đồ từ dữ liệu giả. |

**Giới hạn** Chưa nghiệm thu backend thật cho: chuyển khoản/đối soát ngân hàng, hoàn tiền đầy đủ, giảm trừ, sự cố chế biến, chuyển/gộp bàn trong ngày đã có tiền, QR khách đặt món, upload R2, đa thiết bị vật lý, mất mạng giữa transaction, tải lớn và tính giá vốn thực tế. Một số đã có test fixture, không gộp thành kết quả backend thật.

**Tính minh bạch** Các lần chạy đầu gặp 429 do tự động tải lại quá nhanh, mã món thử trùng, giả định sai về quyền đọc queue và đọc snapshot trước khi outbox cập nhật xong. Đã sửa harness và xác nhận lại; giữ đầy đủ lịch sử PASS/FAIL. Lượt kiểm tra reset đầu tiên dùng chung cookie jar với quản lý khiến đổi phiên sang tài khoản phụ; đã tách context và chạy lại thành công.

**Phát hành** Docker build/TypeScript đạt; 88 unit/integration đạt; 63 Playwright hồi quy đạt; lint 0 lỗi và 2 cảnh báo có sẵn; format:check và git diff --check đạt. Không thay schema, migration hoặc API backend. Không tự merge hoặc deploy production. CI của commit mới phải được xem trên PR trước khi merge.


## Phụ lục: danh sách kiểm tra cuối

| Mã | Nội dung kiểm tra | Kết quả |
| --- | --- | --- |
| M01 | Quản lý đăng nhập thật vào tổng quan | PASS |
| M02 | Tổng quan khớp checklist backend | PASS |
| READ-tables | Quản lý mở /tables và nhận dữ liệu thật | PASS |
| READ-orders | Quản lý mở /orders và nhận dữ liệu thật | PASS |
| READ-menu | Quản lý mở /menu và nhận dữ liệu thật | PASS |
| READ-inventory | Quản lý mở /inventory và nhận dữ liệu thật | PASS |
| READ-sales-day | Quản lý mở /sales-day và nhận dữ liệu thật | PASS |
| READ-reports | Quản lý mở /reports và nhận dữ liệu thật | PASS |
| READ-staff | Quản lý mở /staff và nhận dữ liệu thật | PASS |
| READ-profile | Quản lý mở /profile và nhận dữ liệu thật | PASS |
| RESP | Bố cục quản lý tại 320 390 844 và 1440 px | PASS |
| FOCUS | Menu điện thoại giữ focus và Escape trả focus | PASS |
| CAT01 | Quản lý thêm món có biến thể giá và đúng trạm | PASS |
| CAT02 | Hết tạm chỉ đổi availability và mở bán lại được | PASS |
| CAT03 | Lọc ngừng dùng giữ lịch sử và khôi phục món | PASS |
| ROLE | Bốn vai trò nhận đúng trang vào và quyền API thật | PASS |
| TAB01 | Quản lý mở phiên bàn trên UI và đối chiếu SQL qua API | PASS |
| ORD01 | Quản lý tạo đơn tại bàn bằng API hiện hành | PASS |
| ORD02 | Gửi và xác nhận hai đợt món bếp và bar giữ giá chốt | PASS |
| CLOSE-BLOCK | Ngày bán khóa chốt khi còn đơn món và phiên bàn | PASS |
| KDS | Bếp và Bar nhận phiếu qua SignalR và chế biến đúng trạm | PASS |
| SERVE | Hai phần giao món đã được backend xác nhận | PASS |
| PAY | Thu tiền mặt thật khớp hóa đơn và còn phải thu bằng không | PASS |
| ORD-CLOSE | Đóng đơn vẫn giữ phiên bàn cho đến khi khách rời | PASS |
| ACCOUNT | Quản lý tạo, đổi vai trò, khóa và mở lại tài khoản cấp dưới | PASS |
| COUNT | Lưu nháp và duyệt số đếm tồn cho hai nguyên liệu thật | PASS |
| FINALIZE | Đối soát tiền mặt, chốt ngày và lưu snapshot | PASS |
| REPORT | Báo cáo ngày khớp doanh thu đã chốt và tồn tại sau tải lại | PASS |
| ACCOUNT-RESET | Đặt lại mật khẩu tài khoản thử, đăng nhập được và không nâng quyền Quản lý | PASS |
| FINAL-READ | Bản sửa Docker giữ số liệu thật, header phản ánh ngày đã đóng | PASS |
| FINAL-LAYOUT | Giao diện sau sửa không tràn ngang với dữ liệu đã chốt | PASS |

Nguồn bằng chứng: output/playwright/backend-connected/results.json, workflow-state.json và ảnh cùng thư mục; báo cáo tổng hợp lần cuối cho từng mã, không xóa lần thất bại trước. Tham chiếu thiết kế: docs/reviews/2026-12-04-ui-ux-improvement-proposal.docx. UI UX Pro Max dùng để đánh giá thứ bậc, phản hồi trạng thái và thông tin không chỉ bằng màu; Playwright dùng để điều khiển/chụp/đo giao diện.
