# Rà soát FE–BE local — 02/12/2026

## Phạm vi và bằng chứng

- Không sửa source, không commit/push. Chỉ tạo báo cáo này.
- Đã fetch origin: main f3e2c6d; so với HEAD 1bb8729 chỉ thêm README và cấu hình MCP, không có bản Admin mới hơn trên main. Nhánh admin-frontend cũng không cung cấp dashboard live đầy đủ hơn.
- Chrome thật qua Computer Use: đăng nhập Admin thành công; xem Dashboard, Sản phẩm, Nội dung, Nhân viên, Trang chủ, Tích điểm, Studio, Catalog, Chi tiết, Bảo hành, Tin tức và Giỏ hàng rỗng. DevTools MCP không kết nối được (403/không có DevToolsActivePort), không dùng kết quả đó để suy đoán DOM.
- Frontend 50/50. Backend 125/125 với EMAIL_PROVIDER=smtp được đặt riêng trong tiến trình test để test SMTP không vô tình gọi Resend thật. Cấu hình ứng dụng không thay đổi. Cần sửa test cô lập provider thay vì phụ thuộc .env.
- check-local-acceptance đạt: 6 checksum migration; public API; 21 trang HTTP; file private trả 404; guest bị chặn; transaction hỗ trợ trên MySQL rollback thành công.
- MySQL: 8 products/8 variants; 0 articles/website_contents/membership_tiers/rewards/product_3d_models/furniture_assets/room_template_furniture; 3 room_templates; 3 loyalty_rules; một shipping rate LOCAL_DEMO, phí 0.
- Chưa kiểm thử lại mọi thao tác ghi của Member, mọi vai trò trên từng trang, mọi kích thước điện thoại, gửi email thật, Railway/CI/container. Các kết luận source dưới đây không được coi là demo nghiệp vụ hoàn chỉnh.

## Cần sửa trước nghiệm thu

1. **P1 Chi tiết sản phẩm bị ẩn.** Chrome xác nhận product-detail.html#hyperone-gen-2 chỉ có hero/footer. js/product-detail.js:32 tạo article.product-detail không id/default; css/product-pages.css:745 ẩn class này trừ :target/.default-product. Sửa quy tắc hiển thị cho renderer API.
2. **P1 Guest thêm giỏ từ chi tiết sai định danh.** js/product-detail.js:269 Object.assign chép DB id lên catalog.id vốn là slug (js/api-catalog.js:40); local cart tìm bằng slug. Giữ id slug, lưu DB id riêng. Hiện không bấm thử được vì lỗi 1 che UI; nguyên nhân xác nhận từ code.
3. **P1 Phí ship không gắn địa chỉ nhận.** orders.model.js:118–126 chỉ kiểm tra shippingRateId active; địa chỉ được lưu riêng. checkout.js:79–86 cho chọn mọi vùng. Cần ánh xạ địa chỉ–vùng và tính/kiểm tra lại ở server, theo quy tắc nhóm duyệt.
4. **P1/P2 Studio không nhận variantId từ chi tiết.** product-detail.js:145 gửi variantId, setup-3d-scene.js:34–37 chỉ đọc color. Thống nhất tham số và kiểm tra biến thể bán được.
5. **P2 Giỏ khách có thể mất dòng chưa đối chiếu.** cart-store.js:18–21 bỏ dòng không còn trong catalog, add/update/remove ghi lại danh sách đã lọc (:53–65,99–110). addMany có giữ dòng nhưng thao tác thường không giữ. Cần bảo toàn hoặc cho người dùng xử lý rõ ràng.
6. **P2 Nút hủy đơn lệch backend.** account.js:1210 cho confirmed/preparing/shipped; orders.model.js:490 chỉ cho Member hủy pending_confirmation. UI phải theo quy tắc server, báo lỗi tại panel đơn hàng.
7. **P2 Tích điểm đọc sai envelope.** rewards.js:213 đọc data của loyalty/me như overview trực tiếp; controller trả data.overview. Số dư/hạng không đúng; account.js đã unwrap đúng.
8. **P2 Đổi voucher ở Account không hiện mã.** account.js:911–919 bỏ qua voucherCode của kết quả/history (API có ở loyalty.model.js:65). Hiển thị mã ngay sau đổi và trong lịch sử.
9. **P2 PATCH thời gian ưu đãi/phí ship thiếu kiểm tra.** commerce.schemas.js:28–35,57–72 chấp nhận validFrom sau validUntil; model chưa kiểm tra bản ghi sau merge. Cần kiểm tra cả PATCH một đầu thời gian.
10. **P2 Nâng hạng chưa vận hành.** Đơn hoàn tất tăng lifetime_qualifying_spend nhưng không cập nhật membership_tier_id; chưa có quản trị tier đầy đủ. Cần ngưỡng được duyệt, editor và tính lại hạng.
11. **P2 Quà tặng chưa có luồng giao quà.** loyalty.model.js:191 tạo pending; không có API/editor để nhân viên hoàn tất giao quà. Không báo lỗi trừ điểm trùng: migration 002 đã có unique bảo vệ.
12. **P2 Email xác nhận đơn chưa triển khai.** Yêu cầu trong docs/REQUIREMENTS.md:126,132; order controller/service không gửi mail; email.service chỉ có xác thực, lời mời, reset. Cần gửi sau commit với cơ chế thử lại không tạo đơn trùng.
13. **Trước public: giới hạn lần đăng nhập.** auth.routes.js:33 chưa có limiter; mỗi lần chạy Argon2. Đây là bảo vệ endpoint có thật, chưa chạy tải/brute force.

## Giao diện và nội dung

14. **Dashboard chưa giữ thiết kế GitHub.** Thiếu nhóm báo cáo, tab, xuất CSV và preset ngày. Bản GitHub dùng dữ liệu mẫu: khôi phục bố cục và chỉ nối báo cáo có API thật; báo cáo chưa có API phải ghi nhận thiếu.
15. **Product Admin mất một số luồng giao diện cũ.** Các màn tồn kho/cảnh báo tồn thấp/lịch sử cập nhật/CSV và bộ lọc cũ không còn đầy đủ; sửa biến thể vẫn có. Cần chốt các mục phải giữ, không coi báo cáo mẫu cũ là backend đã có.
16. **Khung Admin chưa đồng bộ.** Chrome thấy Nhân viên không có sidebar chung, nút mặc định và mã quyền/trạng thái tiếng Anh. Dashboard còn link skip hiển thị thô và sidebar có khoảng trống lớn.
17. **CTA Rewards lỗi thời.** points.html:29,37 mở popover nói tài khoản chưa nối thay vì dẫn đăng ký/đăng nhập. rewards.js còn chữ database/API/Backend trong nội dung khách.
18. **Thông báo CMS sai ngữ cảnh.** api-content.js:280–318 lấy mọi loại nội dung và báo thiếu banner/video trên cả Bảo hành/Tin tức không có slot. Chrome xác nhận nhiều dải cảnh báo kỹ thuật trước hero. Chỉ tải/báo lỗi ở vùng cần dùng; trạng thái rỗng dùng lời phù hợp khách.
19. **Fallback CMS cần quy tắc rõ ràng.** Khi danh sách publish rỗng, renderer giữ bài/FAQ/chính sách/banner/video tĩnh. Ẩn hết trong admin không làm trang public hết nội dung tĩnh. Đây là hành vi fallback hiện có, không phải backend lộ bản nháp. Cần phân biệt nội dung nền cố định với nội dung CMS và xử lý hide/delete đúng ý nhóm.
20. **Media validator không thống nhất.** Backend sản phẩm chấp nhận đường dẫn có khoảng trắng/Unicode, api-catalog.js:16 và product-detail.js:263 chỉ nhận ASCII. Ảnh hợp lệ lưu qua admin có thể bị thay fallback. Video slot giữ type video/mp4 dù có thể nhận URL dạng khác; thống nhất định dạng và thông báo lỗi.
21. **Chi tiết thiếu sản phẩm liên quan.** Renderer mới ẩn legacy chứa related products nhưng chưa tạo phần thay thế (README F02 có yêu cầu).
22. **Nội dung bán hàng còn tĩnh.** layout.js:33 quảng cáo freeship từ 499.000đ không dựa bảng phí; Trang chủ vẫn gọi một số sản phẩm là bán chạy dù chưa có đơn hoàn tất. Catalog còn câu giá tham khảo/phiên bản gốc. Cần dùng cấu hình/dữ liệu thật hoặc sửa nội dung trung thực.

## Dữ liệu, Studio và phát hành

23. **Studio asset FE chưa nối đầy đủ API.** scene hardcode phòng, nội thất, kích thước theo category (setup-3d-scene.js:416–430, setup-3d-presets.js); không tải room/furniture/product model API cho scene. Cần nối metadata/kích thước/availability và trạng thái thiếu mô hình. GLB nâng cao không tự thêm vào scope. Kế hoạch đang ghi hoàn thành phần này quá sớm.
24. **Thiếu dữ liệu nghiệm thu có duyệt.** CMS/hạng/quà/model rỗng; 7/8 sản phẩm hết hàng; ship duy nhất LOCAL_DEMO=0. Đây là dữ liệu QA, không đủ nghiệm thu kinh doanh hay deploy công khai. Không tự đặt ngưỡng/quà/phí ship/tồn kho.
25. **Giới hạn đã biết cần ghi đúng.** Resend sandbox chưa gửi cho người nhận bất kỳ khi chưa có domain; Serial/IMEI chưa có kho dữ liệu tra cứu (form yêu cầu hỗ trợ có backend); newsletter chưa nối; thanh toán sandbox/chatbot AI đang để sau theo phạm vi đã chốt. Không gộp các mục này thành regression.
26. **Test và release còn cổng mở.** Test hiện không bắt lỗi CSS làm mất chi tiết. Cần smoke UI thực sau mỗi phần, demo Member–staff với DB thật; test email phải cô lập provider. Rà docs Resend/Studio/trạng thái nghiệm thu; xác minh Railway artifact lấy được root FE khi dùng root backend, runtime, migration/backup/HTTPS/cookie sau PR merge. Chưa xác nhận deployment hỏng khi chưa thử.

## Thứ tự đề xuất

Chi tiết/giỏ/biến thể → phí ship/hủy đơn/Loyalty → CMS/media/Studio → khung Admin/nội dung → dữ liệu được duyệt và demo xuyên suốt → anh xác nhận commit/push → PR leader review/merge → Railway.
