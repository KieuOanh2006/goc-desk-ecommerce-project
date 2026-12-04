---
phase: 6
title: "Giỏ hàng checkout COD và đơn hàng"
status: in-progress
effort: "large"
---

# Phase 6: Giỏ hàng checkout COD và đơn hàng

## Overview

Giỏ Guest tiếp tục ở localStorage; Member dùng giỏ MySQL. Checkout bắt buộc đăng nhập, dùng phí ship/voucher/loyalty từ database, tạo đơn COD trong transaction và cho Admin/nhân viên hỗ trợ cập nhật trạng thái.

## Implementation Steps

1. Thêm API cart Member với kiểm tra biến thể, số lượng và tồn kho; gộp giỏ Guest nguyên tử, chỉ xóa local cart khi thành công.
2. Thêm API quote và tạo đơn COD; backend khóa giỏ, user, giá/stock, voucher và điểm, rồi snapshot thông tin đơn, trừ stock/điểm và xóa giỏ cùng transaction.
3. Hủy đơn trước khi giao phải hoàn kho, điểm đã dùng và lượt voucher đúng một lần; delivered cộng điểm một lần theo snapshot loyalty.
4. Nối trang giỏ/checkout/account và trang Admin đơn hàng; kiểm tra tổng tiền lại trước khi khách đặt.
5. Thêm trang Admin cấu hình phí giao hàng, voucher và phần thưởng để không phải hardcode giá trị chưa được nhóm xác nhận.
6. Viết test cho phép tính quote, quyền, validate, rollback kho và truyền ghi chú cập nhật trạng thái.

## Success Criteria

- [x] Guest/Member cart, merge, checkout COD, order history/cancel và Admin order status dùng API.
- [x] Admin có thể cấu hình phí ship, voucher và phần thưởng bằng giá trị do nhóm nhập.
- [x] Test tập trung: `cart-orders-commerce.test.js` đạt; quote kiểm tra sale price → voucher → giới hạn điểm → phí giao hàng.
- [x] Test health DB, migration và giao dịch checkout/hủy đơn với MySQL 8.0.46 thật khi MySQL80 chạy.
- [x] Demo Member: thêm giỏ → quote → đặt COD → hủy; đã xác nhận đơn, xóa giỏ, trừ kho và hoàn kho trong DB local.
- [ ] Demo quản trị: Admin cập nhật trạng thái đơn và xác nhận lịch sử trước khi xin phép commit.

## Files

- API: `backend/src/modules/cart/`, `backend/src/modules/orders/`, `backend/src/modules/commerce/`.
- UI: `cart.html`, `checkout.html`, `account.html`, `admin-commerce.html`, `admin-orders.html` và JS/CSS tương ứng.
- Schema: `backend/migrations/002_commerce_rules_and_ledgers.sql`.

## Risks / rollback

- Fixture `LOCAL_DEMO` phí 0đ và tồn kho 3 chỉ tồn tại trong MySQL local để thử giao dịch; không phải phí hoặc tồn kho kinh doanh. Chưa có phí thật thì Admin phải nhập giá trị nhóm đã chốt.
- COD là phương thức duy nhất ở đợt này; payment gateway/sandbox chưa thuộc phase.
- Nếu test MySQL cho thấy migration history không khớp, dừng và kiểm tra DB; không xóa dữ liệu để làm migration chạy lại.
