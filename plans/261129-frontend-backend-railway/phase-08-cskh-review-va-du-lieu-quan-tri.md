---
phase: 8
title: "CSKH, đánh giá và dữ liệu quản trị"
status: in-progress
effort: "large"
---

# Phase 8: CSKH, đánh giá và dữ liệu quản trị

## Overview

Dashboard, danh sách thành viên, bảo hành, review, favorites, lịch sử xem và chat phải đọc/ghi qua API có kiểm tra role, quyền sở hữu và lỗi rõ ràng. Yêu cầu bảo hành là ticket CSKH, không tuyên bố tự xác thực bảo hành.

## Implementation Steps

1. Nối dashboard và trang khách hàng với truy vấn MySQL; không dùng localStorage hay dữ liệu mẫu làm nguồn.
2. Nối public reviews và member submit; chỉ nhân viên nội dung được duyệt/ẩn review.
3. Thêm favorites và view history riêng tư, gộp/deduplicate lịch sử theo cửa sổ đã định.
4. Thêm warranty support request có đồng ý lưu dữ liệu, idempotency, mã tham chiếu và phân công nhân viên.
5. Nối chat Member–nhân viên hỗ trợ, giới hạn owner, assignment/status và polling văn bản.
6. Thêm chat guest trên mọi trang cửa hàng; token riêng và dữ liệu RAM có TTL, Admin/nhân viên hỗ trợ dùng chung inbox.
7. Chỉ cho review sau khi Member nhận đúng sản phẩm; hỗ trợ gửi lại khi bị từ chối và thưởng điểm một lần sau khi duyệt.
8. Kiểm tra role boundaries, lỗi/empty state và build artifact.

## Success Criteria

- [x] Dashboard và customer list/detail hiển thị dữ liệu API, không tải sample data; hồ sơ không lộ địa chỉ giao hàng.
- [x] Review, favorites, view history và support chat dùng API với các vai trò tương ứng.
- [x] Warranty intake lưu consent, reference và idempotency; trang nêu rõ đây là yêu cầu hỗ trợ.
- [x] Unit/API và frontend tests liên quan đều đạt; tổng frontend suite hiện đạt 47/47.
- [ ] Kiểm tra truy vấn/quyền trên MySQL 8.0.46 thật và demo Member–staff/Admin.

## Files

- API: `backend/src/modules/admin/`, `customers/`, `customer-activity/`, `support-chat/`, `support-requests/`.
- UI: `admin-dashboard.html`, `admin-customers.html`, `admin-reviews.html`, `admin-support.html`, `admin-support-requests.html`, `warranty.html`.
- Schema: `backend/migrations/005_customer_activity_and_support_workflow.sql`, `006_support_request_consent_and_assignment.sql`.

## Risks / rollback

- Dashboard revenue chỉ tính đơn delivered; ticket bảo hành chưa thay thế quy trình kiểm tra bảo hành nội bộ.
- Chat là văn bản với polling, không có chatbot AI, file upload hoặc WebSocket trong đợt này.
- Guest chat tạm thời nằm trong RAM và biến mất sau Backend restart; review thưởng mặc định 5 điểm theo rule Admin cấu hình được.
