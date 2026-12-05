
## Báo cáo giao diện trước và sau

Giao diện đã được chỉnh trực tiếp trên mã nguồn hiện có và chạy với API, SQL Server, SignalR thật trong Docker. Bản này gửi để bạn kiểm tra trước khi hợp nhất hoặc triển khai production.

Các thay đổi tập trung vào gọi món theo đợt, thu tiền, phiếu Bếp/Bar, báo sự cố, kiểm kê theo quyền, thực đơn và hồ sơ. Màu teal tiếp tục dành cho thao tác chính; amber, xanh dương và xanh lá hỗ trợ nhận biết trạng thái, luôn kèm nhãn chữ.

| Nội dung | Kết quả |
| --- | --- |
| Nghiệm thu backend thật | 15/15 nhóm đạt; không chặn request bằng dữ liệu giả. |
| Kiểm thử tự động | 88/88 unit; 66/66 browser regression. Browser regression dùng fixture và được thống kê riêng. |
| Đối soát | Doanh thu 80.000 VND; tiền kiểm đếm 580.000 VND; chênh lệch 0. |
| Bố cục | 92 tổ hợp vai trò, trang và viewport; không tràn ngang. |
| Trạng thái Git | Nhánh fix/hai-ui-backend-acceptance, PR #140 vào develop; reviewer phuongduy1102. Không tự merge/deploy. |

Tài khoản hai.manager là Quản lý, không phải Admin. Admin thật được kiểm tra bằng tài khoản demo.admin riêng trong Docker. Mật khẩu và token không xuất hiện trong báo cáo hoặc nội dung PR.


## Phạm vi mã nguồn và dữ liệu

Đã fetch develop và đối chiếu mốc 1fb335b (đã gồm PR #139). Nhánh hiện tại kế thừa phần sửa timer UTC và đồng bộ ngày bán của PR #140; các thay đổi chưa commit trong thư mục gốc được giữ nguyên trong quá trình làm ở worktree riêng.

Mốc mã nguồn đã kiểm thử: c5a1aea0d480442dd6d79a91a677c4d94a143792. Trước sửa: d96e1cca. URL nghiệm thu cục bộ: http://localhost:3187. Dữ liệu cũ được giữ lại; đợt này dùng cơ sở dữ liệu RestaurantDemo riêng.

| Vai trò | Hành vi được giữ đúng |
| --- | --- |
| Quản lý | Tổng quan, bàn, gọi món, thu tiền, quản lý cấp dưới, kiểm kê/duyệt, chốt ngày, báo cáo. |
| Nhân viên | Bàn, gọi/xác nhận đợt, giao món, thu tiền, trạng thái món, nhập số đếm. Không có nút duyệt tồn. |
| Bếp và Bar | Hàng đợi và thao tác đúng trạm, báo sự cố, trạng thái món. Không có quyền tài chính hoặc giao món. |
| Admin | Vào thẳng quản lý tài khoản; thấy vai trò theo Identity. Không được tự cấp quyền vận hành/tài chính. |

Tên Demo food, Demo tea và nguyên liệu demo là bản ghi thử đã lưu trong SQL qua API. Đây là dữ liệu nghiệm thu cục bộ, không phải dữ liệu kinh doanh production và không phải dữ liệu giả gắn trong component.

Các ảnh TRƯỚC/SAU ban đầu dùng cùng DB, cùng đơn và trạng thái nền. Ảnh kiểm kê cuối được chụp lại sau chốt ngày để xác nhận hết lỗi Forbidden; ảnh duyệt số đếm ghi nhận lúc ngày còn mở. Các ảnh giao dịch có số phần, thời gian chờ và số tiền thay đổi theo thao tác thực tế.


## Kết quả nghiệp vụ trên backend thật

| Nhóm | Kết quả xác nhận |
| --- | --- |
| SETUP | Dữ liệu chuẩn bị được ghi thật vào SQL qua API: Đạt |
| ROLES | Năm vai trò đăng nhập và phân quyền đúng: Đạt |
| CART | Soạn nhiều món, giữ đúng đơn, gửi một đợt thật: Đạt |
| AVAILABILITY | Hết tạm được đồng bộ vào gọi món và mở bán lại đúng: Đạt |
| SIGNALR | Bếp và Bar nhận phiếu và xử lý đúng trạm qua SignalR: Đạt |
| INCIDENT | Hộp sự cố giữ focus, Bếp gửi và Quản lý xử lý bằng API thật: Đạt |
| SERVE | Nhân viên giao đủ bốn phần và backend xác nhận: Đạt |
| TRANSFER | Khoản chuyển khoản chờ được giữ riêng và hủy đúng: Đạt |
| CASH | Thu tiền mặt, tính tiền trả khách và ẩn form sau thu đủ: Đạt |
| CLOSE | Đóng đơn và phiên bàn độc lập bằng UI: Đạt |
| COUNTS | Nhân viên lưu nháp, Quản lý duyệt đúng giá trị đã lưu: Đạt |
| ACCOUNTS | Quản lý tạo và khóa cấp dưới; Admin thấy đúng quyền cấp vai trò: Đạt |
| FINALIZE | Chốt ngày và báo cáo giữ nguyên sau tải lại: Đạt |
| INVENTORY-READ | Kiểm kê không gọi API danh mục sai quyền và không hiện Forbidden: Đạt |

Chuỗi giao dịch: 2 đợt, 4 phần món, 2 trạm; một chuyển khoản chờ được hủy; sau đó thu tiền mặt đủ. Đơn và phiên đóng độc lập, số đếm được Nhân viên lưu và Quản lý duyệt, ngày bán được chốt, báo cáo vẫn đọc đúng sau refresh.


## Kiểm thử, điều chỉnh và giới hạn

| Kiểm tra | Kết quả |
| --- | --- |
| Production Docker build | Next.js và TypeScript đạt trên mã nguồn sửa; chạy qua Nginx/API thật. |
| Unit và browser | 88/88 unit và 66/66 browser. Thêm giỏ nhiều dòng, giữ đúng đơn, giữ giỏ khi lỗi, trang vào Admin và chặn gọi catalog sai quyền. |
| Chất lượng mã | Lint 0 lỗi, 2 cảnh báo có sẵn; Prettier, API client sync, git diff --check đạt. |
| Bàn phím | Menu di động và dialog sự cố giữ focus, Escape trả focus. Lỗi thoát focus phát hiện lúc nghiệm thu đã sửa và chạy lại. |
| Kích thước | 320×740, 390×844, 844×390, 1440×1000. Kiểm tra mọi vai trò, không tràn ngang. |

Lịch sử chạy giữ cả lỗi harness ban đầu: đường dẫn mở phiên, thiếu idempotency, xác nhận switch bất đồng bộ, selector trùng nút và chờ sai cấp heading. Kết luận dựa trên kết quả cuối của từng nhóm, không xóa lịch sử thất bại.

Một lượt CI phát hiện bài đăng nhập Admin thiếu fixture đọc danh sách tài khoản. Đã bổ sung phản hồi đúng hợp đồng và chờ trang tài khoản tải xong; kiểm tra lặp 8 lần đạt. Đây là sửa bài kiểm thử; đăng nhập Admin với backend thật đã đạt riêng.

Kiểm tra ảnh phát hiện trang số đếm gọi thêm inventory/catalog dù tài khoản không có inventory.catalog.manage. Đã ẩn tab danh mục và ngừng gọi API này với Nhân viên/Bếp/Bar; kiểm tra lại backend thật xác nhận không có thông báo Forbidden.

Chưa nghiệm thu tải lớn, Safari thật, thiết bị cảm ứng thật, toàn bộ hoàn tiền/miễn thu/làm lại món và R2 production. Luồng ảnh WebP/JPEG đã được hồi quy với fixture; DB local chưa cấu hình kho ảnh nên ảnh món trống được giữ đúng theo dữ liệu.

Số đếm trong seed là tồn đầu ngày bằng 0; kết quả này xác nhận lưu và duyệt theo quyền, chưa chứng minh giá vốn hoặc lợi nhuận thực. Màn gọi món trên điện thoại vẫn có thể cần cuộn khi danh mục dài; nên đánh giá với menu vận hành thực trước khi bổ sung bộ lọc nhóm hoặc tối ưu thêm.

Bản triển khai được điều chỉnh theo API hiện có: không thêm KPI/biểu đồ hoặc trường tài khoản không có nguồn dữ liệu; không biến Admin thành Quản lý. Hồ sơ bỏ các công tắc/ngôn ngữ/nút sửa chưa có chức năng thật.


## Gọi món và đợt đang soạn - Trước

Trước: thực đơn tách khỏi khu xử lý đơn, gửi từng lựa chọn và khó kiểm tra tổng đợt.

![TRƯỚC. Bản Docker trước đợt sửa; dữ liệu SQL cục bộ.](assets/implemented-ui/before-staff-orders-desktop.png)


## Gọi món và đợt đang soạn - Sau

Sau: tìm món, cấu hình biến thể/topping/ghi chú, thêm nhiều dòng, tăng giảm số lượng và xem tạm tính trước khi gửi. Giữ draft riêng cho từng đơn; giá cuối do backend quyết định.

![SAU. Giao diện đã triển khai với backend thật; cùng DB nền.](assets/implemented-ui/after-staff-orders-desktop.png)


## Phiếu trạm Bếp - Trước

Trước: thông tin phiếu, ghi chú, đồng hồ và nút thao tác có cùng mức nhấn mạnh.

![TRƯỚC. Bản Docker trước đợt sửa; dữ liệu SQL cục bộ.](assets/implemented-ui/before-kitchen-desktop.png)


## Phiếu trạm Bếp - Sau

Sau: tên món lớn hơn, viền theo trạng thái, ghi chú có nền riêng và footer tách đồng hồ khỏi nút. Luồng start/ready, rowversion và ACK SignalR được giữ.

![SAU. Giao diện đã triển khai với backend thật; cùng DB nền.](assets/implemented-ui/after-kitchen-desktop.png)


## Phiếu trạm Bar - Trước

Trước: thao tác trạm và phần sự cố xuất hiện như một khối dài.

![TRƯỚC. Bản Docker trước đợt sửa; dữ liệu SQL cục bộ.](assets/implemented-ui/before-bar-desktop.png)


## Phiếu trạm Bar - Sau

Sau: phiếu có phân cấp tương tự Bếp; báo sự cố mở trong dialog riêng. Bar chỉ xử lý phiếu đúng trạm và không có nút giao món.

![SAU. Giao diện đã triển khai với backend thật; cùng DB nền.](assets/implemented-ui/after-bar-desktop.png)


## Hóa đơn và thu tiền - Trước

Trước: ba số tiền và form thu có cùng trọng lượng; form còn xuất hiện khi đã đủ tiền.

![TRƯỚC. Bản Docker trước đợt sửa; dữ liệu SQL cục bộ.](assets/implemented-ui/before-staff-payment-desktop.png)


## Hóa đơn và thu tiền - Sau

Sau: nhấn mạnh số còn phải thu, tính tiền trả khách, giữ riêng khoản chờ, ẩn form khi không còn tiền có thể thu và hiện đóng đơn khi đã xử lý nghĩa vụ.

![SAU. Giao diện đã triển khai với backend thật; cùng DB nền.](assets/implemented-ui/after-staff-payment-desktop.png)


## Nhập và duyệt số đếm - Trước

Trước: Nhân viên nhìn thấy nút Duyệt và lỗi Forbidden từ API danh mục ngoài quyền; phản hồi lỗi lưu dùng màu thành công.

![TRƯỚC. Bản Docker trước đợt sửa; dữ liệu SQL cục bộ.](assets/implemented-ui/before-staff-counts-desktop.png)


## Nhập và duyệt số đếm - Sau

Sau: tab/API danh mục chỉ dành cho đúng quyền, nút lưu/duyệt theo permission. Ảnh cuối chụp sau chốt ngày nên không có form nhập mới; việc lưu/duyệt đã nghiệm thu khi ngày còn mở.

![SAU. Cùng DB đã chốt ngày; không gọi catalog sai quyền, không còn Forbidden.](assets/implemented-ui/after-staff-counts-desktop.png)


## Thực đơn theo công việc - Trước

Trước: mọi vai trò nhìn tiêu đề quản lý và các tab cấu hình danh mục.

![TRƯỚC. Bản Docker trước đợt sửa; dữ liệu SQL cục bộ.](assets/implemented-ui/before-staff-menu-desktop.png)


## Thực đơn theo công việc - Sau

Sau: Nhân viên/Bếp/Bar thấy Trạng thái món; tab cấu hình chỉ dành cho người có catalog.menu.manage. Phân biệt hết tạm và ngừng dùng được giữ.

![SAU. Giao diện đã triển khai với backend thật; cùng DB nền.](assets/implemented-ui/after-staff-menu-desktop.png)


## Hồ sơ theo dữ liệu Identity - Trước

Trước: có biểu tượng sửa trường chưa có API, chọn ngôn ngữ và giữ màn hình chỉ thay đổi state cục bộ.

![TRƯỚC. Bản Docker trước đợt sửa; dữ liệu SQL cục bộ.](assets/implemented-ui/before-profile-desktop.png)


## Hồ sơ theo dữ liệu Identity - Sau

Sau: hiển thị tài khoản, email, vai trò từ Identity; chỉ giữ đổi mật khẩu và đăng xuất có luồng thật.

![SAU. Giao diện đã triển khai với backend thật; cùng DB nền.](assets/implemented-ui/after-profile-desktop.png)


## Gọi món trên điện thoại

Bố cục chuyển từ các khối ngang sang một cột. Menu, form và đợt soạn vẫn thao tác bằng API thật; ảnh đầu trang không đại diện cho toàn bộ nội dung khi cuộn.

Ảnh chụp viewport 390 × 844. Bộ ảnh gốc trong tệp ZIP đi kèm để phóng lớn.


## Phiếu Bếp trên điện thoại

Tên món, ghi chú và nút thao tác được phân cấp rõ; đồng hồ không chồng lên nút.

Ảnh chụp viewport 390 × 844. Bộ ảnh gốc trong tệp ZIP đi kèm để phóng lớn.


## Kiểm kê trên điện thoại

Trước: Nhân viên thấy nút Duyệt và Forbidden. Sau: không còn gọi API ngoài quyền; ảnh sau chụp khi ngày đã chốt nên hiển thị yêu cầu mở ngày thay cho form nhập.

Ảnh chụp viewport 390 × 844. Bộ ảnh gốc trong tệp ZIP đi kèm để phóng lớn.


## Hồ sơ trên điện thoại

Nội dung rút gọn theo dữ liệu thật; không còn các công tắc chưa có backend.

Ảnh chụp viewport 390 × 844. Bộ ảnh gốc trong tệp ZIP đi kèm để phóng lớn.


## Admin và Quản lý tài khoản

Admin vào /staff sau đăng nhập và có mục Tài khoản trong điều hướng. Quản lý vẫn chỉ tạo/quản lý Staff, Kitchen, Bar. Backend trả 403 khi Quản lý thử cấp Manager; tài khoản kiểm thử bị khóa sau khi dùng.

![SAU. Vai trò trên form Admin đúng theo Identity; tài khoản demo riêng, không phải hai.manager.](assets/implemented-ui/after-admin-role-form.png)


## Báo sự cố theo vai trò

Hộp báo sự cố tách khỏi hàng đợi nhưng vẫn dùng IncidentPanel và API hiện có. Đã kiểm tra Tab/Shift+Tab, Escape trả focus, Bếp gửi báo cáo và Quản lý từ chối báo cáo thử. Không thay đổi giá trị đơn vì đây là tình huống nghiệm thu.

![SAU. Sự cố đã lưu trên backend; các trường và danh sách phiếu lấy từ API thật.](assets/implemented-ui/after-incident-dialog.png)


## Đợt nhiều món đã gửi thật

Hai dòng món được thêm từ thực đơn API. Khi gửi, giao diện chuyển thành các phần món theo hợp đồng Sales hiện tại; draft chỉ xóa sau phản hồi thành công. Test thất bại mạng xác nhận draft vẫn còn và mã chống trùng được giữ.

![SAU. Đợt đang soạn trước khi gửi; sau đó đã được lưu và xác nhận trên SQL.](assets/implemented-ui/after-draft-desktop.png)


## Số đếm đã được duyệt trong ngày mở

Ảnh này ghi nhận tài khoản Quản lý duyệt số đếm sau khi Nhân viên lưu nháp. Hai giá trị 0 được đọc lại từ SQL; đây là dữ liệu seed để kiểm tra quy trình, chưa xác nhận giá vốn với nguyên liệu có tồn và đơn giá thực.

![SAU. Quản lý duyệt hai số đếm thật trước khi chốt ngày.](assets/implemented-ui/after-counts-approved.png)


## Chuyển khoản chờ và tiền trả khách

Khoản chuyển khoản chờ giữ tiền riêng, không cho thu trùng phần đã giữ và không hiện đóng đơn. Sau khi hủy khoản chờ, hệ thống cho thu tiền mặt. Tài khoản thử không phát sinh thanh toán ngân hàng thực.

![SAU. Chuyển khoản chờ được ghi thật trong Billing; chưa tính là đã thu.](assets/implemented-ui/after-transfer-pending.png)


## Thu đủ và đối soát ngày

Đã thu 80.000 VND; còn phải thu 0; form thu được ẩn. Tiền đầu ngày 500.000 VND cộng thu tiền mặt bằng tiền kiểm đếm; chênh lệch 0. Báo cáo ngày vẫn khớp sau refresh.

![SAU. Hóa đơn đã thu đủ và nút đóng đơn; ảnh chụp trước khi đóng phiên/chốt ngày.](assets/implemented-ui/after-paid-desktop.png)


## Cách kiểm tra bản gửi duyệt

Mở http://localhost:3187 và dùng các tài khoản hai.manager, hai.staff, hai.kitchen, hai.bar đã cung cấp. Ngày nghiệm thu đã chốt nên không gọi món mới được trên ngày cũ; xem lịch sử ngày và báo cáo để kiểm tra số liệu đã lưu. Giữ nguyên dữ liệu này để đối chiếu.

PR: https://github.com/Trunghieu220504/restaurant-management-system/pull/140. Reviewer: phuongduy1102. Chỉ triển khai production sau khi bản này được kiểm tra và quy trình Git của dự án chấp nhận.

Tệp ZIP kèm theo chứa toàn bộ ảnh trước/sau và các ảnh giao dịch thành công, không chứa ảnh lỗi chẩn đoán hoặc thông tin xác thực. Các màn tổng quan, bàn, tài khoản và menu Quản lý được giữ để đối chiếu với phần đã có trên Git; thay đổi chính của đợt này được giải thích trong các trang trước.

Hướng cải thiện tiếp: bổ sung ảnh món thật qua luồng R2 đã có; đánh giá menu dài trên điện thoại; nhập hàng và công thức có giá vốn thực để nghiệm thu kho/lợi nhuận; thực hiện UAT thiết bị thật và các nhánh hoàn tiền/miễn thu/làm lại theo quy trình nhà hàng.
