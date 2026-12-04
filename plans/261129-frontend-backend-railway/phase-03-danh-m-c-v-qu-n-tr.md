---
phase: 3
title: "Danh mục và quản trị"
status: in-progress
effort: "medium"
---

# Phase 3: Danh mục và quản trị

## Overview

Nối trang danh mục/sản phẩm với API, giữ lọc/sắp xếp theo biến thể và giá sale hiện tại; Admin/nhân viên sản phẩm có thể quản lý sản phẩm cùng biến thể ẩn cần chỉnh.

## Implementation Steps

1. Dùng catalog API client cho product/category/brand/use case; không fallback sang dữ liệu mẫu khi API lỗi.
2. Giữ filter giá/màu/danh mục/thương hiệu/nhu cầu và sắp xếp trên dữ liệu API.
3. Trang chi tiết chọn variant, ảnh/giá/kho lấy từ variant API; cart action gửi variant ID.
4. Admin tạo sản phẩm cùng ảnh chung trong transaction và đọc/sửa variant của product hidden.
5. Chạy test catalog/product API và build allowlist.

## Success Criteria

- [x] Catalog/Product API frontend adapters và Admin product page dùng dữ liệu API.
- [x] Backend catalog/product unit/API tests đạt trong full suite; ảnh sản phẩm validate URL an toàn.
- [ ] Local MySQL test với sản phẩm/variant thật và kiểm tra quyền role.

## Risks / rollback

- Khi catalog API lỗi, giao diện hiển thị trạng thái lỗi thay vì dữ liệu tĩnh cũ; không ẩn lỗi bằng fixture.
