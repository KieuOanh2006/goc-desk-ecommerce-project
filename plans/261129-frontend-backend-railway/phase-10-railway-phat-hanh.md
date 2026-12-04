---
phase: 10
title: "Railway, vận hành và nhóm kiểm thử"
status: pending
effort: "large"
---

# Phase 10: Railway, vận hành và nhóm kiểm thử

## Overview

Chỉ chuẩn bị và deploy sau khi chủ dự án nghiệm thu local, xác nhận commit/push, PR được leader review và merge vào `main`.

## Implementation Steps

1. Xác nhận Railway project/service hiện hành, Node runtime, MySQL version/private networking, persistent volume và backup policy.
2. Cấu hình Web Root `/backend`, MySQL private, `DB_*`, `CLIENT_ORIGIN`, Resend sender/domain đã xác minh.
3. Đặt pre-deploy `npm run db:migrate`, start `npm start`, health `/api/health`; chạy backup và restore drill trước migration.
4. Deploy từ `main` sau PR merge; xác minh `/api/health`, `/api/health/db`, logs và chi phí.
5. Mời nhóm kiểm thử, ghi lỗi và sửa bằng branch/PR mới.

## Success Criteria

- [ ] Leader đã review/merge PR vào `main`; không deploy từ feature branch.
- [ ] Railway project/runtime/network/storage/variables đã xác nhận; không dùng secret mẫu.
- [ ] Deploy và migration thành công, backup/restore/recovery có evidence.
- [ ] Nhóm kiểm thử hoàn tất smoke test và log vận hành/chi phí.

## Risks / rollback

- Không tự tạo hoặc đoán project ID, credentials, domain sender hay mức giá Railway.
- Migrations DDL không tự rollback; dừng deploy khi pre-deploy fail, bảo toàn backup và lập forward-fix có review.
