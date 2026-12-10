# Yêu cầu dự án Góc Desk

## 1. Mục tiêu dự án

Xây dựng website bán phụ kiện góc học tập và làm việc, kết nối việc tìm sản phẩm, thử bố trí trong không gian 3D và đặt hàng. Khách hàng mục tiêu là sinh viên và người mới đi làm sử dụng laptop, có không gian và ngân sách mua phụ kiện giới hạn.

Các mục tiêu kinh doanh và giá trị mang lại cho khách hàng:

- Hỗ trợ lựa chọn các phụ kiện đồng bộ về màu sắc, công năng, kích thước và phù hợp nhu cầu sử dụng.
- Giúp khách hình dung vị trí và mức độ chiếm chỗ khi đặt nhiều món trên cùng một bàn thông qua góc mẫu 3D.
- Cập nhật danh sách sản phẩm và tổng giá khi thêm, bỏ hoặc thay món để khách kiểm soát ngân sách.
- Hỗ trợ kiểm tra kết nối, hệ điều hành hoặc dải kích thước tương thích khi có dữ liệu; đánh dấu rõ trường hợp chưa xác minh.
- Cho phép lưu bộ setup và đưa các món đã chọn vào giỏ, giảm thao tác ghi nhớ và tìm lại từng sản phẩm.
- Tư vấn theo nhu cầu, ngân sách và phong cách bằng chatbot AI; gợi ý sản phẩm hoặc bộ setup từ danh mục cửa hàng, kèm giá, liên kết và lý do lựa chọn.
- Hỗ trợ tích điểm khi đơn hoàn tất, xem số dư và lịch sử điểm, đổi điểm giảm giá và hoàn điểm đã dùng khi đơn bị hủy theo quy tắc.
- Cung cấp chức năng quản trị sản phẩm, giá, tồn kho, đơn hàng, voucher và Dashboard phục vụ hoạt động cửa hàng.

Các khó khăn của khách hàng và mức độ khác biệt với website tương tự là giả định cần được kiểm chứng bằng khảo sát, không được xem là kết quả khảo sát đã hoàn tất.

## 2. Phạm vi

### 2.1. Trong phạm vi đề xuất

- Kinh doanh phụ kiện học tập, làm việc bằng laptop và đồ trang trí nhỏ trên bàn: chuột, bàn phím, giá đỡ laptop, đèn bàn và các vật dụng phù hợp.
- Danh mục khoảng 30–40 sản phẩm mẫu; chọn 8–10 sản phẩm có mô hình phù hợp cho công cụ bố trí 3D. Tường và sàn là bối cảnh mẫu.
- **F01–F03:** Danh mục, tìm kiếm, sắp xếp, bộ lọc; chi tiết sản phẩm; tài khoản, hồ sơ, địa chỉ, sản phẩm đã xem, lịch sử mua và yêu thích.
- **F04–F07:** Giỏ hàng, voucher, tích điểm, đặt hàng, phí vận chuyển theo bảng phí khu vực, thanh toán qua một cổng sandbox, email xác nhận và theo dõi đơn hàng. Điểm được cộng khi đơn hoàn tất; khách xem số dư và lịch sử điểm, đổi điểm giảm giá và được hoàn điểm đã dùng khi đơn bị hủy theo quy tắc.
- **F08–F09:** Quản trị dữ liệu cửa hàng, tài nguyên 3D và Dashboard cơ bản theo dữ liệu đơn hàng.
- **F10:** Một góc mẫu 3D; thêm, di chuyển, xoay, xóa và đổi góc nhìn; giới hạn vị trí trên mặt bàn và giữ kích thước theo dữ liệu sản phẩm.
- **F11:** Lưu và mở lại bố cục; cập nhật tổng giá; kiểm tra điều kiện tương thích có dữ liệu; mua từng món hoặc thêm các món đã chọn của bộ setup vào giỏ.
- **F12:** Chatbot AI tư vấn nhu cầu, ngân sách và phong cách; gợi ý sản phẩm hoặc bộ setup từ danh mục cửa hàng, kèm giá, liên kết và lý do lựa chọn.
- Giao diện desktop và mobile; kiểm tra đầu vào, phân quyền và xác minh giá, tồn kho, voucher, thanh toán ở máy chủ; kiểm thử luồng chính, dữ liệu biên và trường hợp lỗi.

Đây là phạm vi dự kiến theo bản cập nhật Nhiệm vụ 1, gồm 12 chức năng F01–F12. Mức độ ưu tiên, tiêu chí nghiệm thu và giới hạn triển khai được nêu chi tiết tại mục 4 và mục 6.

Thứ tự triển khai dự kiến: hoàn thiện luồng mua hàng, tiếp đến công cụ 3D và lưu thiết kế, sau đó tích hợp chatbot AI gợi ý. Khi dịch vụ AI lỗi, khách vẫn có thể tìm kiếm sản phẩm, chỉnh sửa bố cục và mua hàng. Bố cục và mã sản phẩm là dữ liệu gốc để tính tiền và đặt hàng.

### 2.2. Ngoài phạm vi phiên bản đầu theo bài nộp

- Tạo ảnh AI minh họa phong cách từ bố cục đã chọn.
- Tìm kiếm bằng ảnh và dựng phòng từ ảnh thật.
- AR và flash sale nâng cao.

Các chức năng này được cân nhắc cho giai đoạn sau theo thời gian, nguồn lực và kết quả kiểm thử. Nếu tích hợp tạo ảnh, hệ thống gửi ảnh chụp bố cục 3D, danh sách sản phẩm và phong cách lựa chọn đến dịch vụ AI; hiển thị trạng thái xử lý và cho phép thử lại khi có lỗi. Ảnh chỉ minh họa, có thể khác chi tiết hoặc vị trí so với thiết kế và không thay thế thông số kích thước hoặc căn cứ tính tiền.

**Điểm cần nhóm thống nhất:** Bản cập nhật Nhiệm vụ 1 xếp tạo ảnh AI minh họa vào giai đoạn sau, trong khi [PROJECT_PLAN.md](PROJECT_PLAN.md) vẫn đưa chức năng này vào phiên bản đầu. [Quy trình nghiệp vụ](business-workflow.md) coi đây là hạng mục tích hợp bổ sung sau khi kiểm tra luồng mua hàng và 3D. Cần đồng bộ kế hoạch trước khi cam kết triển khai chức năng tạo ảnh.

## 3. Người dùng

| Vai trò | Nhiệm vụ chính | Quyền hạn và giới hạn |
| --- | --- | --- |
| Quản trị viên (`admin`) | Quản lý toàn bộ hệ thống. | Tạo và khóa tài khoản nhân viên, phân vai trò, cấu hình voucher và quy tắc tích điểm, xem báo cáo doanh thu và truy cập các nghiệp vụ được giao. |
| Nhân viên sản phẩm & nội dung (`product_content_staff`) | Quản lý catalog, Studio 3D và nội dung website. | Thêm, sửa, ẩn sản phẩm và danh mục; cập nhật giá, màu, tồn kho, ảnh và mô hình 3D; quản lý phòng mẫu, bài viết, video, banner và chính sách. |
| Nhân viên đơn hàng & CSKH (`order_support_staff`) | Xử lý đơn và chăm sóc khách hàng. | Xử lý đơn, cập nhật trạng thái giao hàng, xem thanh toán, tra cứu khách, tiếp nhận bảo hành, phản hồi hỗ trợ và duyệt đánh giá. |
| Khách hàng đã đăng nhập (`member`) | Mua hàng và quản lý dữ liệu cá nhân. | Quản lý hồ sơ, địa chỉ, giỏ hàng MySQL, setup đã lưu, lịch sử đơn, điểm thưởng, đánh giá và yêu cầu hỗ trợ. |
| Khách vãng lai (Guest) | Trải nghiệm website và lưu dữ liệu tạm trên thiết bị. | Xem và tìm sản phẩm, giỏ hàng LocalStorage, Studio 3D, bài viết, video và chính sách; gửi hỗ trợ theo phiên; không đặt hàng hoặc đánh giá. |

Tất cả quyền riêng tư và quyền quản trị phải được kiểm tra ở máy chủ. Khách hàng chỉ thao tác dữ liệu của mình và không tự thay đổi giá, tồn kho, quyền tài khoản hoặc trạng thái thanh toán. Chưa tách thêm nhân viên kho hay nhân viên chăm sóc khách hàng trong phiên bản đầu.

## 4. Yêu cầu chức năng

Mỗi mục bên dưới có mã, tên, mô tả, người sử dụng, ưu tiên và tiêu chí nghiệm thu. Phiên bản đầu bao gồm 12 chức năng mua sắm, quản trị, thiết kế góc 3D và chatbot AI gợi ý.

### F01 Danh mục và tìm kiếm

*   **Mô tả:** Trang chủ, nhóm sản phẩm, tìm kiếm, sắp xếp và tối thiểu năm tiêu chí lọc phù hợp với danh mục.
*   **Người sử dụng:** Mọi khách.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Tìm theo tên sản phẩm; kết hợp các bộ lọc theo danh mục, khoảng giá, thương hiệu, màu sắc và nhu cầu sử dụng trên dữ liệu mẫu đã chuẩn hóa.
2. Khi chọn nhiều bộ lọc, kết quả đáp ứng đồng thời các điều kiện; sắp xếp giá tăng hoặc giảm hoạt động đúng.
3. Không có kết quả thì hiển thị thông báo và cách xóa bộ lọc.

### F02 Chi tiết sản phẩm

*   **Mô tả:** Ảnh, mô tả, giá, giá khuyến mãi nếu có, tồn kho, thông số, đánh giá và sản phẩm liên quan.
*   **Người sử dụng:** Mọi khách.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Hiển thị đúng thông tin, giá bán và tình trạng tồn kho của sản phẩm đang chọn.
2. Sản phẩm hết hàng không thể được đặt mua; thông tin kỹ thuật chưa đủ phải ghi "chưa xác minh".

### F03 Tài khoản khách hàng

*   **Mô tả:** Đăng ký, đăng nhập, hồ sơ, địa chỉ, sản phẩm đã xem, đã mua và danh sách yêu thích.
*   **Người sử dụng:** Khách đăng ký, khách hàng đã đăng nhập.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Đăng ký/đăng nhập hợp lệ; email trùng hoặc sai mật khẩu phải báo lỗi.
2. Tài khoản A không đọc hoặc sửa được dữ liệu cá nhân của tài khoản B qua API hay đường dẫn.

### F04 Giỏ hàng, voucher và tích điểm

*   **Mô tả:** Thêm hoặc bỏ món, đổi số lượng, tính lại tiền; kiểm tra điều kiện, thời hạn và lượt sử dụng voucher. Cộng điểm khi đơn hoàn tất; xem số dư và lịch sử điểm; đổi điểm giảm giá theo quy tắc và hoàn điểm đã dùng khi đơn bị hủy.
*   **Người sử dụng:** Mọi khách; khách hàng đã đăng nhập sử dụng điểm.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Cập nhật đúng tổng tiền khi đổi số lượng; đối chiếu tồn kho khi đặt hàng.
2. Voucher phải hợp lệ (còn hạn, còn lượt) mới được áp dụng.
3. Điểm thưởng được cộng đúng khi đơn hoàn thành và hoàn trả chính xác nếu đơn bị hủy.

### F05 Đặt hàng và vận chuyển

*   **Mô tả:** Nhập thông tin nhận hàng, tính phí theo bảng phí khu vực, xác nhận và lưu chi tiết đơn cùng trạng thái giao hàng.
*   **Người sử dụng:** Người mua.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Trước khi xác nhận, hiển thị tiền hàng, giảm giá, phí giao hàng và tổng phải trả.
2. Lưu thành công mã đơn, thông tin người nhận, chi tiết sản phẩm và tổng tiền.

### F06 Thanh toán sandbox

*   **Mô tả:** Tích hợp một cổng thử nghiệm, xác thực kết quả, xử lý thành công, thất bại, hủy và thông báo lặp.
*   **Người sử dụng:** Người mua.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Giao dịch gắn đúng mã đơn và số tiền; xử lý đúng các trạng thái thành công/thất bại/hủy.
2. Thông báo lặp không tạo đơn mới hoặc cộng dồn tiền/tồn kho nhiều lần.

### F07 Theo dõi đơn hàng

*   **Mô tả:** Khách xem lịch sử và trạng thái đơn thuộc tài khoản của mình, có email xác nhận đơn.
*   **Người sử dụng:** Khách hàng đã đăng nhập.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Khách chỉ xem được đơn của mình; hệ thống chặn truy cập đơn chéo bằng mã.
2. Nếu có email hợp lệ, gửi thông báo tiếp nhận đơn chính xác.

### F08 Quản trị cửa hàng

*   **Mô tả:** Quản lý sản phẩm, danh mục, nhóm sản phẩm, người dùng, đơn hàng, khuyến mãi, voucher và tài nguyên 3D.
*   **Người sử dụng:** Quản trị viên.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Các thao tác thêm, sửa, xóa, ẩn dữ liệu được bảo vệ bằng quyền quản trị ở cả giao diện và API.
2. Thay đổi giá hiện tại không làm đổi giá trong đơn đã lưu.

### F09 Dashboard cơ bản

*   **Mô tả:** Thống kê doanh thu đơn hoàn tất, loại trừ đơn hủy, số đơn, sản phẩm bán chạy, đơn chờ giao và số khách hàng.
*   **Người sử dụng:** Quản trị viên.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Cung cấp số liệu chính xác theo khoảng thời gian được chọn; đối chiếu khớp với dữ liệu thực tế.

### F10 Thiết kế góc 3D

*   **Mô tả:** Một góc mẫu và 8-10 sản phẩm có mô hình, thêm, di chuyển, xoay, xóa, đổi góc nhìn và giới hạn vùng đặt.
*   **Người sử dụng:** Mọi khách.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Thêm, di chuyển, xoay, xóa và đổi góc nhìn hoạt động mượt mà; vật thể không đặt ngoài vùng mặt bàn.

### F11 Lưu và mua bộ setup

*   **Mô tả:** Lưu và mở lại bố cục, xem tổng giá, kiểm tra điều kiện tương thích có dữ liệu và thêm các món đã chọn vào giỏ.
*   **Người sử dụng:** Khách hàng đã đăng nhập lưu; mọi khách chọn mua.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Chuyển các món trong không gian thành dòng hàng hợp lệ trong giỏ.
2. Khách chưa đăng nhập giữ bộ setup tạm thời; muốn lưu dài hạn phải đăng nhập.

### F12 Chatbot AI gợi ý

*   **Mô tả:** Tư vấn nhu cầu, ngân sách và phong cách; gợi ý sản phẩm hoặc bộ setup từ danh mục cửa hàng, kèm giá, liên kết và lý do lựa chọn.
*   **Người sử dụng:** Mọi khách.
*   **Mức độ ưu tiên:** Bắt buộc.

**Tiêu chí nghiệm thu:**
1. Gợi ý chính xác danh sách sản phẩm dựa trên ngân sách và nhu cầu khách hàng đưa ra.
2. Đưa ra được lý do lựa chọn hợp lý và dẫn link trực tiếp đến sản phẩm hoặc thêm vào giỏ.

### F13 Chat trực tiếp với nhân viên hỗ trợ

*   **Mô tả:** Khách hàng đã đăng nhập có thể mở cuộc hội thoại với nhân viên hỗ trợ đơn hàng, gửi và xem tin nhắn, liên kết cuộc hội thoại với đơn hàng khi cần. Nhân viên hỗ trợ hoặc quản trị viên tiếp nhận, phản hồi và cập nhật trạng thái cuộc hội thoại.
*   **Người sử dụng:** Khách hàng đã đăng nhập, nhân viên hỗ trợ đơn hàng và quản trị viên.
*   **Mức độ ưu tiên:** Đã triển khai cho bản demo hiện tại.

**Tiêu chí nghiệm thu:**
1. Khách chỉ xem và gửi tin nhắn trong cuộc hội thoại thuộc tài khoản của mình; nhân viên chỉ truy cập chức năng hỗ trợ theo quyền được cấp.
2. Tin nhắn và trạng thái cuộc hội thoại được lưu để tiếp tục sau khi đăng nhập lại.
3. Tin nhắn của khách tạo cuộc hội thoại cần được đưa vào hàng đợi tiếp nhận; nhân viên có thể nhận xử lý, trả lời và đóng/mở lại cuộc hội thoại.

Chat trực tiếp CSKH là quy trình riêng với chatbot AI F12 hiện có. Khách vãng lai có thể dùng kênh chat khách vãng lai trong phiên; kênh đó lưu tạm trên bộ nhớ ứng dụng và không thay thế lịch sử hội thoại được lưu trong MySQL cho khách đã đăng nhập.

### 2.3. Đặc tả yêu cầu chi tiết

#### 2.3.1. Yêu cầu chức năng

Website Góc Desk có ba nhóm đối tượng chính: Khách vãng lai (Guest), thành viên đã đăng nhập (Member) và nhóm người dùng quản trị gồm Quản trị viên (Admin), nhân viên sản phẩm & nội dung và nhân viên đơn hàng & chăm sóc khách hàng.

| Mã | Chức năng | Đối tượng sử dụng | Nội dung yêu cầu và kết quả mong đợi |
|---|---|---|---|
| CN01 | Hiển thị thông tin và điều hướng | Guest, Member | Hiển thị thương hiệu, banner, danh mục và sản phẩm nổi bật; khi chọn menu, biểu tượng hoặc liên kết, hệ thống mở đúng trang hoặc khu vực tương ứng. |
| CN02 | Tìm kiếm sản phẩm | Guest, Member | Nhập từ khóa, hiển thị sản phẩm phù hợp và số lượng kết quả; không có kết quả thì thông báo rõ và cho phép thay đổi từ khóa. |
| CN03 | Lọc và sắp xếp sản phẩm | Guest, Member | Kết hợp lọc theo danh mục, khoảng giá, thương hiệu, màu sắc và nhu cầu; sắp xếp giá tăng dần, giá giảm dần hoặc tên A-Z; cập nhật danh sách và số kết quả khi đổi hoặc xóa lọc. |
| CN04 | Xem chi tiết và chọn biến thể | Guest, Member | Hiển thị tên, hình ảnh, giá, thông số và thông tin sử dụng; chọn màu cập nhật tên màu, giá, tồn kho và ảnh riêng nếu có; cho phép chọn số lượng và xem sản phẩm liên quan. |
| CN05 | Gửi đánh giá sản phẩm | Member | Chấm 1-5 sao, viết nhận xét, tối đa một đánh giá cho mỗi tài khoản trên mỗi sản phẩm; đánh giá được lưu chờ duyệt và chỉ công khai sau khi duyệt. |
| CN06 | Thêm sản phẩm vào giỏ | Guest, Member | Chọn biến thể màu và số lượng; cộng số lượng khi thêm lại cùng biến thể, thêm dòng riêng cho biến thể khác; mỗi dòng từ 1-99 sản phẩm và biểu tượng giỏ cập nhật. |
| CN07 | Cập nhật và tính tiền giỏ hàng | Guest, Member | Đổi số lượng trong giới hạn 1-99, xóa dòng và tiếp tục mua sắm; tính thành tiền theo giá hiện hành nhân số lượng và tổng tạm tính; giỏ trống hiển thị thông báo và liên kết đến danh mục. |
| CN08 | Lưu và khôi phục giỏ hàng, thiết kế 3D | Guest, Member | Guest lưu giỏ hàng và thiết kế trong localStorage của cùng trình duyệt/thiết bị; Member lưu giỏ hàng trong MySQL và thiết kế theo tài khoản để mở lại trên thiết bị khác; đăng nhập gộp giỏ theo biến thể trong giới hạn 99 và chỉ xóa giỏ cục bộ sau khi lưu thành công. |
| CN09 | Thiết kế không gian 3D | Guest, Member | Chọn một trong ba phòng mẫu, đặt sản phẩm theo màu đã chọn, di chuyển, xoay, cất món, chỉnh nội thất và màu bàn/tủ; thu phóng, đổi góc nhìn và đặt lại phòng; mỗi bản lưu gắn phòng mẫu; cùng biến thể giữ vị trí và góc xoay riêng sau khi mở lại. |
| CN10 | Xem tin tức và nội dung tư vấn | Guest, Member | Lọc bài viết theo chủ đề, đọc bài, xem video và truy cập công cụ 3D từ bài viết liên quan. |
| CN11 | Quản lý tài khoản và lịch sử cá nhân | Guest, Member | Guest được đăng ký, đăng nhập và khôi phục mật khẩu; Member được đăng xuất, cập nhật hồ sơ, quản lý địa chỉ, xem đơn hàng, sản phẩm đã xem, lịch sử điểm và thiết kế đã lưu; xác định tài khoản từ phiên đăng nhập. |
| CN12 | Xem quyền lợi điểm và đổi thưởng | Guest, Member | Guest và Member xem chính sách, hạng thành viên và phần thưởng; chỉ Member xem số dư/lịch sử điểm, tích điểm từ giao dịch đủ điều kiện và đổi thưởng; ghi nhận lượt đổi, trừ điểm và cập nhật số dư. |
| CN13 | Tra cứu và gửi yêu cầu hỗ trợ | Guest, Member | Xem chính sách bảo hành, quy trình hỗ trợ và FAQ; nhập họ tên, email, loại yêu cầu, tiêu đề, nội dung để gửi; xác nhận sau khi lưu; yêu cầu Member gắn tài khoản và có thể liên kết đơn hàng. |
| CN14 | Áp ưu đãi, đặt hàng và thanh toán | Member | Xác nhận người nhận, địa chỉ và phương thức thanh toán; kiểm tra lại giá, tồn kho, phí giao hàng và ưu đãi; tối đa một voucher hợp lệ; tạo mã đơn duy nhất, gắn tài khoản và lưu giá/màu/số lượng tại thời điểm mua; ghi nhận thanh toán theo đơn; Guest chuyển sang đăng nhập. |
| CN15 | Đăng ký nhận bản tin | Guest, Member | Đăng ký bằng email hợp lệ và hủy đăng ký; thông báo kết quả; quản lý trạng thái nhận tin trên một bản ghi duy nhất cho mỗi email. |
| CN16 | Đăng nhập và phân quyền quản trị | Admin, NV sản phẩm & nội dung, NV đơn hàng & CSKH | Ba vai trò đăng nhập/đăng xuất khu vực quản trị; kiểm tra trạng thái tài khoản và quyền cho từng thao tác; hiển thị menu theo vai trò; chỉ Admin tạo tài khoản nhân viên, gán vai trò và khóa/mở khóa nhân viên. |
| CN17 | Quản lý sản phẩm và danh mục | Admin, NV sản phẩm & nội dung | Thêm, sửa, ẩn sản phẩm/danh mục; gán thương hiệu và nhu cầu; quản lý SKU, màu, giá, thời gian khuyến mãi và tồn kho; cập nhật thông số, ảnh chung và ảnh biến thể; phản ánh thay đổi trên trang liên quan. |
| CN18 | Quản lý đơn hàng | Admin, NV đơn hàng & CSKH | Tìm kiếm, lọc, xem chi tiết đơn và thanh toán; khi xử lý, giao hoặc hủy đơn, ghi trạng thái cũ/mới, thời điểm và người thực hiện; chỉ cập nhật thanh toán trực tuyến sau khi xác thực phản hồi cổng thanh toán. |
| CN19 | Quản lý khách hàng | Admin, NV đơn hàng & CSKH | Tra cứu hồ sơ, đơn hàng và lịch sử giao dịch cần hỗ trợ; chỉ Admin khóa/mở khóa tài khoản khách hàng; lịch sử đơn vẫn tra cứu sau khi khóa tài khoản. |
| CN20 | Quản lý nội dung website | Admin, NV sản phẩm & nội dung | Quản lý bài viết/video theo chủ đề và banner/chính sách/FAQ theo mã nội dung; thêm, sửa, ẩn và xuất bản; trang công khai chỉ hiển thị nội dung đã xuất bản. |
| CN21 | Kiểm duyệt đánh giá và xử lý hỗ trợ | Admin, NV đơn hàng & CSKH | Duyệt, từ chối và phản hồi đánh giá Member; phân loại, phản hồi và cập nhật trạng thái yêu cầu hỗ trợ/bảo hành của Guest/Member; ghi tài khoản phản hồi và thời điểm. |
| CN22 | Quản lý ưu đãi và thành viên | Admin | Cấu hình mã giảm giá, thời hạn, giá trị đơn tối thiểu, giới hạn lượt dùng và phạm vi cấp mã; quản lý hạng thành viên, quy tắc điểm và phần thưởng; tra cứu lượt dùng voucher và lịch sử tích/đổi điểm. |
| CN23 | Quản lý tài nguyên 3D | Admin, NV sản phẩm & nội dung | Quản lý phòng mẫu, nội thất và bố trí nội thất mặc định; mỗi sản phẩm tối đa một mô hình 3D kèm kích thước/bề mặt đặt; khi đưa vào thiết kế, lấy màu theo biến thể đã chọn. |
| CN24 | Quản lý đăng ký bản tin | Admin | Tra cứu email, trạng thái và thời điểm đăng ký/hủy đăng ký; danh sách gửi chỉ chọn email còn đăng ký. |
| CN25 | Xem báo cáo thống kê | Admin | Chọn khoảng thời gian xem số đơn, doanh thu các đơn đủ điều kiện, số sản phẩm bán ra và số khách mua; tổng số lượng từ dòng hàng; doanh thu mỗi đơn chỉ tính một lần dù có nhiều giao dịch thanh toán. |

#### 2.3.2. Yêu cầu phi chức năng

| Mã | Tiêu chí | Nội dung yêu cầu |
|---|---|---|
| PCN01 | Tính dễ sử dụng | Dễ nhận biết thông tin sản phẩm, giá và thao tác chính; thông báo kết quả/lỗi rõ ràng; chỉ dẫn bước tiếp theo. |
| PCN02 | Nhất quán giao diện | Đồng nhất nhận diện thương hiệu, thanh điều hướng, cách hiển thị giá, trường nhập liệu và nút thao tác. |
| PCN03 | Thích ứng màn hình | Hiển thị và thao tác được trên máy tính, máy tính bảng và điện thoại; không che khuất chức năng chính hoặc phát sinh cuộn ngang toàn trang. |
| PCN04 | Tương thích trình duyệt | Luồng chính hoạt động trên Chrome, Edge, Firefox và Safari; phần 3D thông báo phù hợp nếu thiết bị không hỗ trợ. |
| PCN05 | Tốc độ phản hồi | Tìm kiếm, lọc, sắp xếp và cập nhật giỏ hàng phản hồi nhanh; hình ảnh, video và tài nguyên 3D được tối ưu. |
| PCN06 | Hiệu năng không gian 3D | Có trạng thái tải, hạn chế làm chậm nội dung còn lại và duy trì thao tác liên tục trên thiết bị hỗ trợ. |
| PCN07 | Chính xác và nhất quán dữ liệu | Thông tin sản phẩm/số tiền nhất quán giữa các trang; dữ liệu đã lưu được khôi phục đúng trong phạm vi hỗ trợ. |
| PCN08 | Độ tin cậy và phục hồi | Xử lý giỏ trống, dữ liệu lưu thiếu/không hợp lệ và tài nguyên tải thất bại mà không làm toàn bộ trang ngừng hoạt động. |
| PCN09 | Bảo mật và quyền riêng tư | Sử dụng HTTPS, xử lý an toàn dữ liệu đầu vào, không lưu mật khẩu hoặc thông tin thanh toán nhạy cảm trong bộ nhớ trình duyệt; kiểm soát truy cập phía máy chủ. |
| PCN10 | Khả năng tiếp cận | Thao tác chính hỗ trợ bàn phím, có trạng thái lấy nét, trường nhập có nhãn và ảnh mang thông tin có mô tả thay thế. |
| PCN11 | Minh bạch thông tin | Ghi rõ giá tham khảo, màu minh họa, kích thước 3D và chức năng chưa vận hành tại vị trí liên quan. |
| PCN12 | Khả năng bảo trì và mở rộng | Tổ chức tập trung dữ liệu sản phẩm và thành phần dùng chung để thuận tiện cập nhật và bổ sung chức năng. |

## 5. Yêu cầu phi chức năng

| Mã | Yêu cầu | Cách kiểm tra dự kiến |
| --- | --- | --- |
| NFR01 | Giao diện và khả năng sử dụng | Giao diện đáp ứng nhiều kích thước màn hình (360, 768, 1366 px). Chữ, nút không bị che hoặc tràn ngang. Có trạng thái trống, đang tải và lỗi. |
| NFR02 | Kiểm tra đầu vào | Dữ liệu đầu vào được kiểm tra ở cả giao diện và máy chủ. Thông báo đủ để người dùng sửa lỗi. |
| NFR03 | Phân quyền và bảo vệ tài khoản | Các chức năng quản trị được phân quyền chặn API trái phép. Mật khẩu được băm an toàn; bí mật hệ thống chỉ đặt ở máy chủ. Không công khai thông tin bí mật. |
| NFR04 | Tính nhất quán dữ liệu | Tính tiền ở máy chủ; đơn lưu giá tại lúc mua; thao tác lặp không tạo đơn hoặc thanh toán lặp. |
| NFR05 | Hiệu năng | Đo bằng Lighthouse trang chủ, danh mục, chi tiết trong cùng điều kiện. Đo riêng thời gian tải 3D và phản hồi AI. |
| NFR06 | Mã nguồn và khôi phục | Mã nguồn được tổ chức rõ ràng. Có hướng dẫn chạy, bản sao lưu hoặc script tạo dữ liệu mẫu. |
| NFR07 | Dịch vụ bên ngoài | Có hạn mức API và xử lý lỗi; AI sập không làm mất đơn hàng. |

## 6. Giới hạn và giả định

*   **Thời gian và nguồn lực:** Lịch dự kiến kéo dài 8 tuần theo Project Plan với 7 thành viên. Các ưu tiên cốt lõi phải được hoàn thành trong các tuần đầu tiên.
*   **Công nghệ:** Backend, CSDL, thư viện 3D, và API AI sẽ sử dụng các công nghệ được nhóm thống nhất; tích hợp API AI yêu cầu kiểm soát chi phí và hạn mức chặt chẽ.
*   **Phạm vi 3D:** Giới hạn cung cấp 8-10 sản phẩm có mô hình 3D mẫu trong một góc phòng định sẵn. Không hỗ trợ AR hay quét căn phòng thực tế trong phiên bản MVP này.
