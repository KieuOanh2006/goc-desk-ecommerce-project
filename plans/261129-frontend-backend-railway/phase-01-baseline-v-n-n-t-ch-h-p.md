---
phase: 1
title: "Baseline và nền tích hợp"
status: in-progress
priority: P1
dependencies: []
---

# Phase 1: Baseline và nền tích hợp

## Overview

Bắt đầu từ `main` mới nhất, xác minh môi trường MySQL/test nền và chuẩn bị một origin chung cho FE/API. Tạo frontend artifact từ mã nguồn gốc với danh sách cho phép, để Railway không phục vụ mã nguồn, tài liệu hoặc file cá nhân của repo.

## Requirements

- Giữ nguyên file local chưa commit; không stage hay xóa `__codex-figma-scene.html`.
- Nhánh riêng `feature/frontend-backend-railway`; không tự merge hoặc push.
- Node.js 26.13.1, MySQL 8.0.46; giữ cookie hiện có và hợp đồng API.
- Tạo artifact trong thư mục build bị ignore; chỉ đưa trang/tài nguyên website cần dùng.
- Không dùng schema.sql làm lệnh chạy mỗi deploy; migration phải có version/checksum và một tiến trình chạy.

## Implementation Steps

1. Từ trạng thái sạch ngoài file scene untracked, fetch, fast-forward `main`, tạo nhánh riêng. Đã cập nhật nhánh tới `1bb8729`.
2. Khởi động MySQL80, xác minh phiên bản, DB và `/api/health/db`; sửa/ghi rõ test baseline. Dịch vụ hiện dừng và lần start bị Windows từ chối quyền.
3. Tạo `js/api-client.js` để thống nhất base URL, `credentials: include`, lỗi mạng/JSON và kiểm tra response; chuyển account/admin fetch hiện có sang client dùng chung.
4. Tạo build script tạo `backend/dist/public` từ allowlist trang, JS/CSS/font/ảnh/video; tuyệt đối không copy toàn repo hoặc phục vụ `backend/public` snapshot cũ.
5. Đổi Express static root sang artifact; thêm script build/serve và healthcheck Railway. Thêm ignore cho artifact.
6. Thêm migration runner nhỏ có version/checksum, lock chạy một lần và fail-fast; chỉ bootstrap schema trống sau khi kiểm tra. Không tự nhập lại database đang dùng.
7. Cập nhật README backend và quy trình Git/PR theo quyết định hiện hành; sửa ghi chú Hobby/Resend.

## Test và demo gate

- Test unit build allowlist: mọi trang/tài nguyên được tham chiếu tồn tại; file `.env`, `.git`, SQL, docs, plans, backend.md, AGENTS.md, prompt/JSON nội bộ và file nháp không xuất hiện.
- Test FE API client: same-origin, credentials cookie, JSON/HTTP lỗi, timeout/mất mạng.
- Test HTTP: trang chính và `/api/health` trả 200; DB health trả 200 sau khi MySQL lên; đường dẫn nhạy cảm trả 404.
- Test backend/frontend nền và trình duyệt desktop/mobile; kiểm tra đăng nhập Admin/member.
- Trình diễn trang local từ artifact, xác minh FE/API cùng origin. Chưa commit trước khi anh xem và xác nhận.

## Risks / rollback

- Nếu Windows không cho khởi động MySQL, xin anh khởi động MySQL80 qua Services với quyền quản trị; không bỏ qua test DB.
- Nếu asset bị thiếu, cập nhật allowlist theo reference thực rồi tái kiểm tra. Không chuyển sang serve toàn bộ repo.
- Giữ artifact build ngoài Git để tránh xung đột hai bản frontend. Có thể rollback bằng cách trở lại commit trước khi Railway deploy.
