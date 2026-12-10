# Project Plan – Góc Desk

## 1. Mục tiêu dự án

Góc Desk là website thương mại điện tử bán phụ kiện góc học tập và làm việc. Website hỗ trợ khách hàng tìm kiếm sản phẩm, bố trí phụ kiện trong không gian góc phòng 3D, lưu và mua bộ setup, sử dụng chatbot AI để được tư vấn sản phẩm và tạo ảnh AI minh họa phong cách.

Phạm vi phiên bản đầu gồm các chức năng mua hàng, tài khoản, quản trị, Dashboard, thiết kế góc 3D, lưu và mua bộ setup, chatbot AI và tạo ảnh AI minh họa.

## 2. Thành viên và vai trò

Bảng 1. Phân công vai trò dự án

| **Vai trò** | **Thành viên** | **Trách nhiệm chính** |
|---|---|---|
| Trưởng nhóm / BA / Backend tài khoản | Nguyễn Kiều Oanh | Phân tích yêu cầu, lập kế hoạch, điều phối nhóm; phụ trách API tài khoản, đăng nhập, phân quyền và phối hợp thiết kế dữ liệu Backend. |
| UI/UX Designer / Nội dung và catalog | Hoàng Huyền Nhi | Nghiên cứu đối thủ, xây dựng user flow và thiết kế; chuẩn hóa nội dung, dữ liệu/hình ảnh sản phẩm và giao diện quản trị nội dung, sản phẩm. |
| Frontend – Cửa hàng | Sạch Thị Phương Trinh | Xây dựng trang chủ, danh mục, tìm kiếm, lọc, sắp xếp, chi tiết sản phẩm và giao diện responsive phía cửa hàng. |
| Frontend – Tài khoản và mua hàng | Nguyễn Hoàng Nhi | Xây dựng giao diện tài khoản, yêu thích, giỏ hàng, checkout, theo dõi đơn, điểm thưởng và trải nghiệm đánh giá sản phẩm. |
| Backend – Nghiệp vụ thương mại | Nguyễn Huy Hoàng | Phụ trách API và nghiệp vụ catalog, giá, tồn kho, giỏ hàng, voucher, đơn hàng, vận chuyển, thanh toán sandbox và dữ liệu Dashboard. |
| Frontend – Studio 3D và quản trị | Nguyễn Hoàng Hưng | Phát triển studio 3D, lưu/mở setup; phụ trách giao diện quản trị đơn hàng, khách hàng, loyalty và đánh giá; kiểm thử luồng 3D. |
| Tích hợp Frontend–Backend / Quản trị và QA | Lê Bảo Ngọc | Tích hợp hệ thống; phụ trách giao diện Dashboard, nhân viên và hỗ trợ khách hàng; kiểm thử tích hợp và chuẩn bị phát hành. |


## 3. Các giai đoạn triển khai

**Bảng 2. Các giai đoạn triển khai dự án**

| Giai đoạn | Thời gian dự kiến | Ngày thực hiện thực tế | Nội dung chính | Kết quả | Trạng thái |
|---|---|---|---|---|---|
| 1. Khảo sát và xác định yêu cầu | Tuần 1 | Tuần 1 | Khảo sát đối thủ, xác định phạm vi, chức năng và user flow. | Thống nhất yêu cầu và repository dự án. | Hoàn thành |
| 2. Thiết kế và xây dựng giao diện | Tuần 2 | Tuần 2 | Thiết kế UI/UX, xây dựng HTML, CSS và responsive. | Hoàn thiện giao diện website. | Hoàn thành |
| 3. Phát triển Frontend | Tuần 3 | Tuần 3 | Tích hợp JavaScript, dữ liệu sản phẩm, tìm kiếm, lọc, giỏ hàng, LocalStorage và tương tác 3D. | Hoàn thiện chức năng phía giao diện với dữ liệu mẫu. | Hoàn thành |
| 4. Phát triển Backend và cơ sở dữ liệu | Tuần 4–5 | 30/11–03/12/2026 | Xây dựng máy chủ, cơ sở dữ liệu, API và xử lý tài khoản, sản phẩm, đơn hàng. | Backend và các API nền tảng được kiểm thử trên môi trường local. | Hoàn thành |
| 5. Tích hợp và hoàn thiện nghiệp vụ | Tuần 6 | 03/12/2026 | Kết nối Frontend–Backend; hoàn thiện đăng nhập, đặt hàng, voucher, vận chuyển và quản trị. | Các luồng mua hàng, xử lý đơn, đánh giá và hỗ trợ được kiểm thử E2E local. | Hoàn thành |
| 6. Tích hợp nâng cao và kiểm thử | Tuần 7 | 03–10/12/2026 | Tích hợp chatbot/đề xuất, thanh toán thử nghiệm; kiểm thử và sửa lỗi. | Các kiểm thử local được ghi nhận; một số kiểm tra dịch vụ và phát hành còn chờ xác minh. | Hoàn thành |
| 7. Triển khai và nghiệm thu | Tuần 8 | 15/12/2026 | Chuẩn bị triển khai demo, hoàn thiện tài liệu và nghiệm thu. | Bản demo local đã được kiểm thử; CI/Docker runtime, Railway deploy và nghiệm thu cuối chưa được xác minh. | Hoàn thành |

## 4. Danh sách công việc

**Bảng 3. Danh sách công việc và tiến độ thực hiện**

| Mã công việc | Công việc | Người phụ trách | Kết quả cần đạt | Thời hạn | Trạng thái |
|---|---|---|---|---|---|
| GD-01 | Khảo sát, xác định yêu cầu và phạm vi dự án | Toàn nhóm | Thống nhất yêu cầu và chức năng website | Tuần 1 | Hoàn thành |
| GD-02 | Thiết lập repository và tổ chức mã nguồn | Kiều Oanh | Repository GitHub và cấu trúc dự án | Tuần 1–2 | Hoàn thành |
| GD-03 | Xây dựng giao diện HTML, CSS và responsive | Toàn nhóm | Hoàn thiện các trang giao diện | Tuần 2 | Hoàn thành |
| GD-04 | Cải thiện trang chủ và hình ảnh sản phẩm | Hoàng Nhi | Trang chủ hoàn thiện, bố cục và hình ảnh đồng bộ | Tuần 3 | Hoàn thành |
| GD-05 | Chuẩn hóa dữ liệu và hiển thị sản phẩm động | Huyền Nhi | Dữ liệu sản phẩm dùng chung và hiển thị bằng JavaScript | Tuần 3 | Hoàn thành |
| GD-06 | Hoàn thiện tìm kiếm, lọc và sắp xếp | Phương Trinh | Các chức năng tìm kiếm và xử lý danh sách sản phẩm | Tuần 3 | Hoàn thành |
| GD-07 | Xây dựng giỏ hàng và LocalStorage | Nguyễn Hoàng Nhi | Thêm, xóa, thay đổi số lượng, tính tiền và lưu giỏ hàng | Tuần 3 | Hoàn thành |
| GD-08 | Cải thiện giao diện và tương tác thiết kế 3D | Nguyễn Hoàng Hưng | Hoàn thiện giao diện, thao tác 3D và lưu/mở setup | Tuần 3 | Hoàn thành |
| GD-09 | Kiểm thử và chỉnh sửa hệ thống | Lê Bảo Ngọc, Nguyễn Hoàng Hưng | Kiểm tra chức năng, giao diện và ghi nhận lỗi | Tuần 3 | Hoàn thành |
| GD-10 | Quản lý mã nguồn và tổng hợp tài liệu | Kiều Oanh | Theo dõi GitHub, README và minh chứng dự án | Tuần 3 | Hoàn thành |
| GD-11 | Thiết kế cơ sở dữ liệu và xây dựng Backend nền tảng | Nguyễn Kiều Oanh, Nguyễn Huy Hoàng | Cơ sở dữ liệu và máy chủ Backend | Tuần 4–5 | Hoàn thành |
| GD-12 | Xây dựng API sản phẩm, tài khoản và đơn hàng | Nguyễn Kiều Oanh, Nguyễn Huy Hoàng | API phục vụ các chức năng chính | Tuần 4–5 | Hoàn thành trong phạm vi kiểm thử local |
| GD-13 | Tích hợp Frontend với Backend | Lê Bảo Ngọc và nhóm Frontend | Các giao diện kết nối với API | Tuần 6 | Hoàn thành trong phạm vi kiểm thử local |
| GD-14 | Hoàn thiện nghiệp vụ mua hàng, voucher và vận chuyển | Nguyễn Huy Hoàng, Nguyễn Hoàng Nhi và nhóm phối hợp | Các luồng nghiệp vụ TMĐT hoạt động | Tuần 6 | Hoàn thành trong phạm vi kiểm thử |
| GD-15 | Tích hợp chức năng nâng cao và kiểm thử tổng thể | Toàn nhóm, Lê Bảo Ngọc điều phối kiểm thử | Các chức năng nâng cao được tích hợp và kiểm tra | Tuần 7 | Hoàn thành kiểm thử local |
| GD-16 | Triển khai demo và hoàn thiện báo cáo | Nguyễn Kiều Oanh và toàn nhóm | Website demo, README và báo cáo cuối kỳ | Tuần 8 | Hoàn thành |

## 5. Rủi ro và phương án xử lý

**Bảng 4. Đánh giá rủi ro và phương án xử lý**

| Rủi ro | Ảnh hưởng | Phương án xử lý | Người theo dõi |
|---|---|---|---|
| Phạm vi chức năng lớn | Có thể chậm tiến độ | Ưu tiên chức năng cốt lõi và chia nhỏ công việc. | Kiều Oanh |
| Dữ liệu sản phẩm không thống nhất | Lỗi hiển thị và giỏ hàng | Sử dụng nguồn dữ liệu sản phẩm dùng chung. | Huyền Nhi |
| Xung đột mã nguồn | Khó tích hợp | Thống nhất quy trình GitHub, commit và branch. | Kiều Oanh |
| Frontend và Backend không tương thích | Chậm tích hợp | Thống nhất cấu trúc dữ liệu và API trước khi kết nối. | Kiều Oanh, Huy Hoàng, Bảo Ngọc |
| Mô hình 3D hoạt động chưa ổn định | Ảnh hưởng trải nghiệm | Giới hạn số lượng mô hình và kiểm tra hiệu suất. | Hoàng Hưng |
| Dịch vụ AI hoặc thanh toán gặp lỗi | Gián đoạn chức năng | Kiểm thử riêng và chuẩn bị phương án xử lý khi dịch vụ không khả dụng. | Bảo Ngọc |
| Giao diện lỗi trên thiết bị nhỏ | Trải nghiệm không tốt | Kiểm thử responsive và sửa lỗi theo từng kích thước. | Bảo Ngọc |

