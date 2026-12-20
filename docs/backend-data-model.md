# Mô hình dữ liệu backend dùng cho ERD và BPMN

## Nguồn schema chính thức

Schema đang chạy được tạo tuần tự từ `backend/migrations/001_*.sql` đến migration mới nhất. Sau migration `016_setup_community.sql`, database có **52 bảng nghiệp vụ** và một bảng kỹ thuật `schema_migrations` dùng để theo dõi phiên bản, checksum và thời điểm áp dụng migration. Bảng kỹ thuật không phải thực thể nghiệp vụ trong ERD.

`database/schema.sql` là bản thiết kế baseline ban đầu gồm 40 bảng, không bao gồm các thay đổi về sau. Không dùng riêng baseline này để vẽ ERD hiện trạng hoặc chạy lại trên database đã có dữ liệu. Khi schema thay đổi, migration mới là thay đổi có thẩm quyền; cập nhật tài liệu này để giữ bản đồ thực thể cho nhóm.

## Danh sách 52 bảng nghiệp vụ

| Nhóm | Bảng | Mục đích chính |
|---|---|---|
| Tài khoản và xác thực | `users`, `auth_sessions`, `email_verification_tokens`, `password_reset_tokens`, `membership_tiers` | Tài khoản, vai trò, trạng thái đăng nhập, xác minh email, đặt lại mật khẩu và hạng thành viên. |
| Danh mục và sản phẩm | `categories`, `brands`, `use_cases`, `products`, `product_variants`, `product_images`, `product_use_cases` | Phân loại, thương hiệu, nhu cầu, sản phẩm, biến thể, hình ảnh và liên kết nhu cầu. |
| Hoạt động khách hàng | `cart_items`, `user_addresses`, `product_views`, `customer_favorites` | Giỏ, địa chỉ nhận hàng, lịch sử xem và sản phẩm yêu thích. |
| Đơn hàng và đối soát | `checkout_quotes`, `orders`, `order_items`, `order_status_history`, `payment_transactions`, `order_confirmation_email_outbox`, `product_stock_movements` | Báo giá checkout có hạn, đơn và dòng hàng, lịch sử trạng thái, giao dịch thanh toán, hàng đợi email và lịch sử thay đổi tồn kho. |
| Vận chuyển, ưu đãi và loyalty | `shipping_rates`, `vouchers`, `user_vouchers`, `voucher_usages`, `loyalty_rules`, `rewards`, `reward_redemptions`, `point_transactions` | Phí giao hàng, voucher, đổi thưởng, quy tắc loyalty và sổ giao dịch điểm. |
| Đánh giá | `product_reviews` | Đánh giá sản phẩm, xác minh giao dịch mua và phản hồi kiểm duyệt. |
| CSKH và bảo hành | `support_requests`, `support_conversations`, `support_messages`, `order_item_serials` | Yêu cầu hỗ trợ/bảo hành, chat lưu bền và Serial/IMEI theo từng đơn vị hàng đã mua. |
| Nội dung website và bản tin | `newsletter_subscriptions`, `newsletter_unsubscribe_tokens`, `newsletter_campaigns`, `newsletter_campaign_recipients`, `article_categories`, `articles`, `website_contents` | Đăng ký nhận tin có xác nhận đồng ý, liên kết hủy dùng một lần, bản nháp chiến dịch, trạng thái gửi từng người nhận, bài viết và nội dung theo vị trí. |
| Studio 3D | `room_templates`, `furniture_assets`, `room_template_furniture`, `product_3d_models`, `saved_setups`, `setup_items`, `setup_furniture` | Phòng mẫu, nội thất, mô hình sản phẩm và bố cục Studio đã lưu. |
| Cộng đồng setup | `setup_shares`, `setup_ratings` | Bản chụp một phòng đã chia sẻ, ảnh xem trước, trạng thái kiểm duyệt và điểm sao duy nhất theo Member/bài. |

Mười hai bảng được thêm so với baseline 40 bảng là `support_conversations`, `support_messages`, `checkout_quotes`, `customer_favorites`, `order_confirmation_email_outbox`, `product_stock_movements`, `order_item_serials`, `newsletter_unsubscribe_tokens`, `newsletter_campaigns`, `newsletter_campaign_recipients`, `setup_shares` và `setup_ratings`. Một số migration còn bổ sung cột, chỉ mục và khóa ngoại trên bảng có sẵn; vì vậy không thể đánh giá tính tương thích chỉ bằng số bảng.

Migration `013_optional_shipping_district.sql` cho phép `user_addresses.district` và `orders.shipping_district` nhận `NULL`. Giao diện hiện tại không thu thập quận/huyện; API vẫn đọc và chấp nhận giá trị cũ để giữ tương thích, còn dữ liệu snapshot lịch sử không bị xóa.

Migration `014_product_warranties.sql` lưu thời hạn bảo hành tại sản phẩm, chụp thời hạn đó vào dòng hàng lúc đặt mua và tạo `order_item_serials` để gán một Serial/IMEI cho từng đơn vị. Serial được kích hoạt và bắt đầu tính hạn khi đơn chuyển sang đã giao; API tra cứu công khai được giới hạn lượt gọi và chỉ trả tên sản phẩm, màu sắc cùng trạng thái/ngày bảo hành, không trả mã đơn hoặc thông tin liên hệ khách hàng.

Migration `015_newsletter_management.sql` yêu cầu người đăng ký xác nhận email trước khi nhận tin. Các bản ghi đăng ký cũ chuyển thành `unverified`; chúng không được xem là đã đồng ý. Bản tin quản trị chỉ gửi tới trạng thái `subscribed`, mỗi email có liên kết hủy riêng và chỉ xử lý khi người dùng xác nhận bằng POST.

## Chat CSKH trong BPMN

Chatbot AI F12 là luồng tư vấn sản phẩm. Chat nhân viên CSKH là luồng riêng, đã được triển khai cho khách đăng nhập:

1. Khách đăng nhập mở khung chat, bắt đầu hội thoại (có thể liên kết đơn hàng) và gửi nội dung.
2. Hệ thống lưu hội thoại và tin nhắn, đưa hội thoại chưa xử lý vào danh sách chờ của nhân viên.
3. Nhân viên hỗ trợ hoặc quản trị viên nhận/phân công hội thoại, đọc nội dung và trả lời.
4. Khách xem phản hồi, nhắn tiếp; nhân viên cập nhật trạng thái khi xử lý xong.
5. Lịch sử được giữ trong MySQL. Tải lại trang hoặc đăng nhập lại không làm mất hội thoại.

Khung chat khách vãng lai là kênh tạm riêng, giữ dữ liệu trong bộ nhớ ứng dụng với thời hạn; kênh này không có lịch sử bền vững và không thay thế quy trình CSKH ở trên.

## Kiểm tra schema database

Trong thư mục `backend`, dùng `npm.cmd run db:migrate` để áp dụng migration còn thiếu trên database có lịch sử migration hợp lệ. Kiểm tra trạng thái bằng `GET /api/health/db` và truy vấn bảng `schema_migrations`. Runner từ chối database có bảng nhưng không có migration history hoặc checksum không khớp; khi đó phải xác minh nguồn database và lập phương án baseline/adoption có kiểm chứng trước khi thay đổi.
