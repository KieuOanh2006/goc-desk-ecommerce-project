---
phase: 2
title: "Email Resend và tài khoản"
status: in-progress
effort: "medium"
---

# Phase 2: Email Resend và tài khoản

## Overview

Giữ API tài khoản hiện có, dùng Resend HTTPS provider cho xác minh email trên hosting và đảm bảo Frontend xử lý link/token an toàn. Gửi mail thật cần domain sender đã xác minh.

## Implementation Steps

1. Giữ `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `MAIL_FROM`, `CLIENT_ORIGIN` trong môi trường; không lưu secrets vào Git.
2. Kiểm tra xác minh, gửi lại xác minh, reset mật khẩu và invitation đều dùng link Frontend same-origin.
3. Test provider request, lỗi provider không lộ response/token và API auth schemas.
4. Kiểm tra gửi email thật sau khi nhóm cấu hình sender domain; hiện chưa có sender domain được xác minh.

## Success Criteria

- [x] Resend HTTPS provider và test mock đạt trong full Backend suite.
- [x] Token email chỉ lưu hash; lỗi gửi không trả token.
- [x] Luồng xác minh trên local đã hoàn tất: tài khoản active, `email_verified_at` có giá trị và token xác minh đã được tiêu thụ.
- [ ] Kiểm tra gửi tới người nhận khác sau khi xác minh domain gửi; sandbox `resend.dev` chỉ cho phép gửi đến email của chủ tài khoản Resend.

## Risks / rollback

- Sender sandbox hiện dùng được cho tài khoản chủ Resend để kiểm tra luồng. Gửi cho thành viên khác vẫn cần domain gửi được xác minh; không đưa API key vào Git.
