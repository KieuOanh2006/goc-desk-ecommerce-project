# Vai trò người dùng

## Bảng 1. Tổng quan vai trò người dùng

| Vai trò | Giá trị trong `users.role` | Quyền hạn chính | Menu chính |
|---|---|---|---|
| Quản trị viên | `admin` | Quản lý toàn bộ hệ thống: nhân viên, phân quyền, khách hàng, sản phẩm, nội dung, voucher, điểm thưởng, đơn hàng, thanh toán và báo cáo. | Tổng quan · Nhân viên & phân quyền · Khách hàng · Sản phẩm · Đơn hàng · Ưu đãi & điểm thưởng · Hỗ trợ & đánh giá · Nội dung & báo cáo |
| Nhân viên sản phẩm & nội dung | `product_content_staff` | Thêm, sửa, ẩn sản phẩm và danh mục; cập nhật giá, tồn kho, màu, ảnh, mô hình 3D; quản lý Studio 3D, bài viết, banner, video và chính sách; duyệt đánh giá. | Sản phẩm · Danh mục · Studio 3D · Bài viết & video · Nội dung website · Đánh giá |
| Nhân viên đơn hàng & CSKH | `order_support_staff` | Xử lý đơn, cập nhật trạng thái giao hàng, xem thanh toán, tra cứu khách hàng, tiếp nhận bảo hành và phản hồi hỗ trợ. | Đơn hàng · Thanh toán · Tra cứu khách hàng · Hỗ trợ & bảo hành |
| Khách hàng đã đăng nhập | `member` | Mua hàng, thanh toán, đánh giá, quản lý hồ sơ, địa chỉ, giỏ hàng và setup; xem đơn hàng, điểm thưởng và lịch sử điểm. | Trang khách · Giỏ hàng · Thiết kế 3D · Tài khoản · Đơn hàng · Hồ sơ · Điểm thưởng |
| Khách vãng lai | Không có role | Trải nghiệm mua sắm với dữ liệu lưu tạm trên thiết bị; không truy cập các chức năng phát sinh giao dịch thuộc Member. | Trang khách · Giỏ hàng tạm · Thiết kế 3D · Chat hỗ trợ tạm · Đăng ký nhận tin |

## Bảng 2. Quyền hạn Guest và Member

| Chức năng | Guest | Member |
|---|---|---|
| Xem sản phẩm, tìm kiếm và lọc | Được | Được |
| Thêm, sửa, xóa giỏ hàng | Được; lưu LocalStorage | Được; lưu MySQL |
| Đặt hàng và thanh toán | Không | Được |
| Đánh giá sản phẩm | Không | Được; chỉ đánh giá sản phẩm đã mua và hoàn tất |
| Xem bài viết, video và chính sách | Được | Được |
| Sử dụng công cụ 3D | Được | Được |
| Lưu bộ thiết kế 3D | LocalStorage tạm thời | Lưu MySQL và mở lại khi đăng nhập |
| Xem lịch sử đơn hàng | Không | Được |
| Sử dụng điểm thưởng | Không | Được |
| Gửi yêu cầu hỗ trợ | Được; hội thoại tạm trong phiên | Được; hội thoại lưu trong tài khoản |
| Đăng ký nhận bản tin | Được | Được |
| Quản lý hồ sơ và địa chỉ | Không | Được |

**Nguyên tắc:** Guest được trải nghiệm website và lưu dữ liệu tạm trên thiết bị. Các nghiệp vụ phát sinh giao dịch, đánh giá, lưu dữ liệu dài hạn và quản lý hồ sơ bắt buộc yêu cầu tài khoản Member.
