---
phase: 9
title: "Kiểm thử tổng hợp, CI, Docker và backup/restore"
status: in-progress
effort: "large"
---

# Phase 9: Kiểm thử tổng hợp, CI, Docker và backup/restore

## Overview

Xác minh code/build trên MySQL sạch lẫn database local hiện có, giữ database local an toàn, khôi phục thử backup vào database cách ly, kiểm tra responsive và chuẩn bị CI/container. Không đánh dấu đạt chỉ dựa trên test giả lập.

## Implementation Steps

1. Khi MySQL80 chạy, xác minh version, database, migration history và backup trước khi áp dụng migration 004–006.
2. Chạy Backend/Frontend tests, migration/health/HTTP checks và luồng giao dịch thực trên MySQL local.
3. Restore backup vào database cách ly; so sánh checksum/lịch sử và xác minh backup gốc không bị sửa.
4. Kiểm tra trang ở 360, 768, 1366 px; ghi lại lỗi và kết quả.
5. Dùng `.github/workflows/local-acceptance.yml` chạy clean migration, tests, build và runtime image trên runner cô lập.
6. Build/chạy `Dockerfile.local`, kiểm tra health và ranh giới file trong container.

## Success Criteria

- [x] Backend suite xanh với DB integration trên clean isolated MySQL 8.0.46: 125/125.
- [x] Frontend suite đạt 47/47; build tạo 21 trang public theo allowlist, có stylesheet font và font Roboto nhưng không chép tài liệu font.
- [x] Migrations 001–006 apply thành công trên clean isolated MySQL 8.0.46.
- [x] Backup restore drill hoàn tất trên database cách ly; snapshot có 40 application tables, nhưng không có `schema_migrations` nên migration runner từ chối baseline an toàn.
- [x] Workflow CI cấu hình MySQL 8.0.46, migration, tests, build và image check; chưa chạy remote do branch còn uncommitted.
- [x] `Dockerfile.local` và `.dockerignore` giữ container chạy non-root và chỉ chép API/migrations/allowlisted frontend artifact vào runtime.
- [ ] Chạy CI remote và build/run image trên Docker host thật; Docker CLI chưa cài local, workflow remote chờ branch được push.
- [x] DB gốc đã xác minh ledger/checksum 001–003; backup mới restore cách ly đạt trước khi áp dụng 004–006; ledger hiện v6, health DB 200.
- [x] Script `backend/scripts/check-local-acceptance.js` đạt: 13 API public, 21 trang HTTP, 5 đường dẫn private trả 404, 9 API bảo vệ trả 401, transaction bảo hành thực có consent/idempotency/conflict và rollback không giữ dòng QA.
- [ ] Chạy luồng đặt hàng, hủy đơn, Loyalty, lưu/mua setup bằng database/fixture được chủ dự án xác nhận; DB hiện chưa có sản phẩm và phí giao hàng.
- [x] Responsive home, catalog, account và Studio tại 360/768/1366 px; không tràn ngang. Đã chuyển cụm điều khiển setup cloud sang grid một cột trên mobile.

## Risks / rollback

- MySQL local đang chạy; backup mới có ledger đã restore và nâng cấp cách ly đạt. Không dùng snapshot cũ thiếu ledger để baseline; giữ backup mới trước mọi migration tiếp theo.
- CI và Docker config chưa có runtime evidence đến khi workflow chạy trên GitHub hoặc Docker host.
- `Dockerfile.local` chỉ dùng local/CI; Railway giữ lựa chọn Node buildpack tại root `/backend`.
