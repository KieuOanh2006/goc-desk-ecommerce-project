---
phase: 5
title: "Loyalty và cấu hình thương mại"
status: in-progress
effort: "medium"
---

# Phase 5: Loyalty và cấu hình thương mại

## Overview

Đọc Loyalty rule/reward/tier từ MySQL; áp dụng defaults đã chốt, không tự đặt hạng/phần thưởng. Admin chỉnh tỷ lệ tích/đổi điểm; checkout snapshots rule theo đơn.

## Implementation Steps

1. Dùng ledger `point_transactions` làm nguồn số dư và đảm bảo redeem reward khóa user trong transaction.
2. Thêm các rule `order_earn_rate=10000`, `point_discount_value=100`, `redemption_cap=10%`; không seed ngưỡng tier hay reward giả.
3. Nối trang điểm thưởng và màn Admin Loyalty; reward chưa cấu hình thì không hiện.
4. Thêm Admin commerce UI để nhóm nhập phí ship, voucher và reward thật.
5. Test loyalty, percent voucher validation, Admin auth và migration checksums.

## Success Criteria

- [x] Member rewards/transactions và Admin rule configuration dùng API.
- [x] Sửa query cũ không còn dùng cột `membership_tiers.description` không tồn tại.
- [x] Backend Loyalty/API test đạt trong full suite; quote tests xác nhận tiền hàng sau voucher và cap.
- [ ] Xác minh migration/rules/redeem trên MySQL thật.

## Risks / rollback

- Tier thresholds, reward values, shipping rates và voucher campaigns là dữ liệu nhóm nhập; ứng dụng không tự tạo giá trị thương mại.
- Rule values được snapshot vào đơn để thay đổi tương lai không đổi cách tính đơn cũ.
