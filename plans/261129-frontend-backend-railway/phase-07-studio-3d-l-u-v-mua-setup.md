---
phase: 7
title: "Studio 3D, lưu và mua setup"
status: in-progress
effort: "large"
---

# Phase 7: Studio 3D, lưu và mua setup

## Overview

Guest tiếp tục dùng workspace trên thiết bị; Member lưu và mở workspace ba phòng qua MySQL. Mỗi vật thể có variant ID độc lập để setup có thể được đối chiếu tồn kho rồi thêm vào giỏ.

## Implementation Steps

1. Migration tạo JSON workspace; giữ đúng ba room template hiện có, không thêm sản phẩm mẫu.
2. Validate workspace, tọa độ/rotation/số vật thể và variant thuộc sản phẩm đang hoạt động.
3. CRUD setup Member có kiểm tra quyền sở hữu và transaction khi thay workspace.
4. Nối nút lưu/mở trong Studio và danh sách setup trong tài khoản; Guest giữ localStorage.
5. Nối dữ liệu asset từ API và thêm từng variant của setup vào cart qua API sau khi xác minh.
6. Test quyền, validation, transaction và migration dữ liệu cũ của Studio.

## Success Criteria

- [x] Guest workspace giữ trạng thái riêng trên thiết bị; Member có thể tạo, mở, sửa và xóa setup của chính tài khoản qua API.
- [x] Dữ liệu asset tải từ API; mỗi vật thể giữ variant ID riêng và setup được thêm vào cart sau kiểm tra API.
- [x] Unit/API tests và frontend Studio tests chạy đạt trong suite hiện tại.
- [ ] Kiểm tra save/load, migration và checkout setup trên MySQL 8.0.46 thật.
- [ ] Demo Member lưu/mở setup, thêm setup vào giỏ và đặt hàng trước khi xin phép commit.

## Files

- API: `backend/src/modules/saved-setups/`.
- UI: `setup-3d.html`, `account.html`, `js/setup-3d-scene.js`, `js/setup-3d-cloud.js`.
- Schema: `backend/migrations/003_saved_studio_and_support_chat.sql`.

## Risks / rollback

- Workspace giới hạn theo geometry/layout renderer hiện tại; camera pose và GLB asset loading chưa thuộc phần này.
- Không thêm variant giả để làm setup demo. Nếu database chưa có asset hợp lệ, giao diện phải báo thiếu asset.
