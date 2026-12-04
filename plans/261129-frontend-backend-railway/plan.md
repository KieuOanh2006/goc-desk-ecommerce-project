---
title: "Tích hợp FE-BE, nghiệm thu local và phát hành Góc Desk"
description: "Hoàn thiện phạm vi đã duyệt trước nghiệm thu local; giữ luồng branch → test/demo → chủ dự án xác nhận commit/push → PR → leader merge → Railway."
status: in-progress
priority: P1
branch: "feature/frontend-backend-railway"
created: "2026-11-29"
---

# Tích hợp FE-BE, nghiệm thu local và phát hành Góc Desk

## Mục tiêu và quyết định đã chốt

Hoàn thiện các luồng mua hàng, quản trị, tài khoản, Studio và CSKH; xác minh bằng test lẫn MySQL local thật; demo bản local cho anh trước khi commit/push. Railway chỉ triển khai sau PR vào `main` được leader review và merge.

- Một Web Railway phục vụ frontend và `/api` cùng origin; MySQL 8.0.46 là service private. Node.js 26.13.1.
- Gmail API provider implementation is available; Railway stays on its current safe mail setting until Gmail OAuth production requirements are met. See [Gmail API mailer plan](../261204-gmail-api-mailer/plan.md). Guest dùng giỏ/setup local; Member phải đăng nhập trước khi đặt COD.
- Loyalty: 10.000đ tiền hàng sau voucher = 1 điểm; 1 điểm = 100đ; mức đổi tối đa 10% tiền hàng sau voucher. Hủy đơn hoàn đúng một lần tồn kho, điểm đã dùng và lượt voucher còn hạn.
- Chat Member được lưu trong MySQL; chat Guest dùng token riêng, RAM TTL 120 giây và Admin/`order_support_staff` cùng inbox. Review yêu cầu Member nhận đúng dòng hàng; thưởng 5 điểm mặc định khi duyệt lần đầu và Admin có thể cấu hình. Không có chatbot AI trong đợt này.
- Quy trình: đồng bộ `main` → nhánh riêng → tự test → demo anh → anh xác nhận commit/push → PR → leader review/merge → Railway deploy → nhóm kiểm tra.

## Các giai đoạn và trạng thái

| Giai đoạn | Nội dung | Trạng thái |
|---|---|---|
| [1 — Nền tích hợp](phase-01-baseline-v-n-n-t-ch-h-p.md) | Migration, artifact chỉ chứa tài nguyên public | DB gốc đã lên v6, checksum khớp; backup mới restore và nâng cấp cách ly đạt |
| [2 — Auth/Resend](phase-02-email-resend-v-t-i-kho-n.md) | Auth links and prior Resend provider | Local verification flow completed; Gmail API provider implementation is tracked in the [current plan](../261204-gmail-api-mailer/plan.md) |
| [3 — Catalog](phase-03-danh-m-c-v-qu-n-tr.md) | Catalog, sản phẩm, lọc và quản trị | MySQL QA và Chrome: trang chi tiết, biến thể, tồn kho, gợi ý API và thêm giỏ đã qua |
| [4 — Nội dung](phase-04-n-i-dung-website.md) | Nội dung public và quản trị | API, editor và trạng thái rỗng/lỗi có; kiểm tra DB/demo publish còn pending |
| [5 — Loyalty](phase-05-loyalty-v-c-u-h-nh-th-ng-m-i.md) | Shipping, voucher, Loyalty, hạng/reward | Voucher, phí ship và điểm thành viên đã được kiểm tra trên dữ liệu QA trong luồng đặt đơn |
| [6 — Cart/checkout](phase-06-gi-h-ng-checkout-cod-v-n-h-ng.md) | Giỏ, quote, checkout COD, đơn | Member đặt COD; nhân viên xác nhận; Admin chuẩn bị, giao và hoàn tất trên MySQL QA |
| [7 — Studio](phase-07-studio-3d-l-u-v-mua-setup.md) | Studio, lưu và mua setup | Workspace/cart/API và test tự động có; DB thật/demo còn pending |
| [8 — CSKH](phase-08-cskh-review-va-du-lieu-quan-tri.md) | CSKH, đánh giá, dữ liệu quản trị | Review đã được duyệt và cộng điểm; chat Member ↔ nhân viên hỗ trợ đã qua hai chiều trên Chrome |
| [9 — Local QA](phase-09-kiem-thu-ci-docker-backup.md) | Kiểm thử tổng hợp, CI, Docker, backup/restore | Backend 171/171, frontend 61/61; QA MySQL và E2E ba vai trò đạt; CI/Docker runtime còn pending |
| [10 — Railway](phase-10-railway-phat-hanh.md) | Deploy Railway, kiểm tra vận hành và nhóm test | Pending; chỉ sau PR được merge |
| [11 — Sửa phát hiện kiểm toán](phase-11-full-audit-fixes.md) | Sửa các lỗi xác minh trong rà soát FE–BE toàn web | Tự động test và E2E local đã qua; chờ anh xem demo trước khi xác nhận commit/push |
| [12 - Chat Guest and verified reviews](phase-12-chat-review.md) | Storefront chat, shared staff inbox, purchase-gated reviews and rewards | Member, Admin, nhân viên hỗ trợ và review đã qua E2E Chrome trên QA MySQL |

## Chuỗi triển khai trước nghiệm thu local

1. Giữ DB hiện có trên cổng 3000; tạo DB `goc_desk_qa` riêng để seed sản phẩm, voucher, phí ship và tài khoản QA.
2. Chrome Member đã xem chi tiết/biến thể, thêm giỏ, áp dụng voucher và phí ship, đặt COD. Nhân viên xác nhận; Admin chuẩn bị, giao và hoàn tất đơn.
3. Sau giao hàng, Member gửi đánh giá đủ điều kiện; Admin duyệt; điểm thưởng và lịch sử điểm được cập nhật trong QA DB.
4. Chat Member → nhân viên → Member đã lưu và hiển thị qua lại. Polling không còn xóa bản nháp khi hội thoại chưa được tạo.
5. VNPAY chỉ được kiểm tra bằng chữ ký HMAC cục bộ với khóa giả lập QA; IPN lặp trả kết quả idempotent. Chưa kết nối cổng/ngân hàng thật.
6. Node test: backend 171/171; frontend 61/61; frontend build 21 trang. QA DB health ở cổng 3001 và DB gốc health ở cổng 3000 đều 200. CI/Docker runtime, Railway và email gửi thật còn pending.
7. Anh xem bản local rồi mới xác nhận commit/push. PR vẫn theo luồng leader review/merge trước khi Railway deploy.

## Tiêu chí nghiệm thu local

- Các luồng browser đã chạy trên DB QA thật; dữ liệu sản phẩm và tài khoản được ghi rõ là dữ liệu demo, không nhầm với dữ liệu cửa hàng gốc.
- Vai trò Guest/Member/Admin/product_content_staff/order_support_staff và quyền sở hữu được test. Giá, tồn kho, ưu đãi, địa chỉ và chuyển trạng thái do backend kiểm tra.
- Cart merge không mất dòng; quote hết hạn/giá đổi bắt khách xác nhận; thao tác lặp không tạo đơn, ledger, voucher usage hay tin nhắn trùng.
- DB cửa hàng gốc ở cổng 3000 không bị dùng cho E2E; health QA MySQL ở cổng 3001 trả 200. Migration/backup/restore đã có bằng chứng trong các báo cáo trước.
- Build và test backend/frontend đạt; CI/Docker runtime, kiểm tra responsive 360/768/1366 px, email thật và kết nối ngân hàng chưa được xác nhận.
- Demo và giới hạn còn lại được anh xem trước mọi commit/push. VNPAY merchant credentials/HTTPS IPN sẽ cấu hình ở bước cuối theo yêu cầu của anh; chưa triển khai thanh toán thật.

## Cổng phát hành Railway

Một Web `/backend` cùng MySQL private, Node 26.13.1/MySQL 8.0.46 được xác nhận khả dụng; variables DB/CLIENT_ORIGIN/Gmail API OAuth; migration chạy ở pre-deploy một tiến trình; health `/api/health`; persistent volume, backup trước migration và restore đã thử; auto deploy từ `main` sau PR merge; nhóm test và theo dõi log/chi phí. Giữ đăng ký tắt cho tới khi xác minh gửi mail Gmail API thật.

## Ghi nhận môi trường

- Nhánh hiện tại `feature/frontend-backend-railway`, HEAD `1bb8729`; thay đổi local đang chờ chủ dự án xem demo, chưa commit.
- Node `26.13.1` và MySQL `8.0.46` đã xác minh. MySQL80 đang chạy; DB gốc `goc_desk` hiện ở schema v8 sau khi backup và áp dụng migrations 007–008.
- Bản backup trước migration mới `%LOCALAPPDATA%/Temp/gocdesk-pre-audit-migration-20261202T094059Z.sql` (83,802 bytes; SHA-256 `3afd1ef07d3798011ef2f05e9cc5506a31f320e7b4850487eb18251cfeaa6276`). Ledger migrations 001–008/checksum khớp sau khi áp dụng. Giữ backup ngoài repo.
- Backend `148/148`, frontend `55/55`; `backend/scripts/check-local-acceptance.js` và HTTP/MySQL smoke checks đạt; artifact build `21` trang. Đây là kiểm thử trên môi trường local; email thật, CI/Docker runtime và Railway chưa xác minh.
- Backup mới `%LOCALAPPDATA%/Temp/gocdesk-pre-migration-20261129T195123Z.sql` (69,179 bytes; SHA-256 `42B0713553EE000DB4468CA4A9AF1DBC91430994C3C31DCA97C2A2E51CE3A74F`) restore cách ly với ledger 001–003 khớp; clone nâng cấp v6 và backend 125/125 đạt. Backup cũ không có ledger chỉ dùng để kiểm tra runner từ chối baseline.
- `reports/2026-11-30-pre-local-acceptance.md` ghi bằng chứng nghiệm thu trước; `reports/2026-12-02-full-web-audit.md` ghi phát hiện; `reports/2026-12-03-local-e2e.md` ghi E2E mới nhất. CI/Docker, email thật và Railway còn pending; chưa commit/push.
- MySQL temporary server đã dừng và port 33306 đóng. Data directory isolated còn tại `%LOCALAPPDATA%/Temp/gocdesk-restorecheck-20261130T090000Z`; command review từ chối xóa đệ quy, cần dọn thủ công sau khi xác nhận không còn mysqld dùng thư mục đó.
- Trước deploy, kiểm tra lại DB, backup, service versions và Railway project hiện hành; không chạy baseline/migration lại trên DB có dữ liệu hoặc lịch sử không khớp.


## Latest local verification

- 2026-12-03: Backend suite 171/171 and frontend suite 61/61 passed; frontend build produced 21 pages. Three isolated Chrome contexts completed member checkout/review, Admin moderation/fulfillment, and order-support chat reply on `goc_desk_qa`. Both the QA DB (`:3001`) and original DB health (`:3000`) returned 200. Local signed VNPAY simulation passed; real merchant credentials and HTTPS IPN are deferred to the final setup step. No commit or push has occurred.
