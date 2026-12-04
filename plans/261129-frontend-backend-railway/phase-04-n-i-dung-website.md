---
phase: 4
title: "Nội dung website"
status: in-progress
effort: "small"
---

# Phase 4: Nội dung website

## Overview

Nối trang chủ, tin tức/video, chính sách và FAQ với nội dung đã publish trong MySQL; nội dung chưa publish không xuất hiện ở phía khách. Admin gán banner vào một trong ba vị trí trang chủ và video vào vị trí Trang chủ hoặc Tin tức.

## Implementation Steps

1. Public page gọi API articles/website contents; Admin có màn CRUD draft/publish/hide và chọn vị trí banner/video.
2. Render body/media an toàn dưới dạng text/URL đã kiểm tra; không render HTML tùy ý hoặc upload ngoài scope.
3. Kiểm tra quyền Admin/product-content staff, lỗi validation và public visibility.
4. Chạy tests content/catalog và static build.

## Success Criteria

- [x] Trang chủ, news, warranty và FAQ nhận nội dung từ API; Admin content editor dùng API.
- [x] Banner và video dùng vị trí được lưu trong metadata; trang không có slot tương ứng giữ nguyên nội dung sẵn có.
- [x] Backend content tests và Frontend API-content tests đạt trong full suites.
- [ ] Xác minh truy vấn MySQL thật và demo Admin publish → public page.

## Risks / rollback

- Media upload chưa triển khai; chỉ hỗ trợ URL HTTPS hoặc asset công khai được cho phép.
