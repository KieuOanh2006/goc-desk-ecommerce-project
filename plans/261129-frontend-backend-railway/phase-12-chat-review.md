---
phase: 12
title: "Chat khách vãng lai và review có xác minh"
status: ready-for-owner-demo
effort: "large"
---

# Phase 12: Chat khách vãng lai và review có xác minh

## Requirements

- Hiện một widget hỗ trợ trên các trang storefront. Member dùng chat đã lưu trong MySQL; khách vãng lai dùng phiên riêng có token, lưu RAM tối đa 120 giây không heartbeat.
- Admin và `order_support_staff` cùng xem/trả lời inbox khách vãng lai. Không lưu email guest, không gọi dịch vụ chatbot hoặc email.
- Chỉ Member có đúng sản phẩm trong đơn `delivered` được gửi review. Mỗi Member chỉ có một review/sản phẩm; review bị từ chối có thể sửa và gửi lại.
- Review mới chụp số điểm thưởng tại lúc gửi. Admin có thể bật/tắt hoặc đổi mức thưởng; lần duyệt đầu cộng điểm và ledger đúng một lần.
- Review công khai phải được duyệt và có bằng chứng mua hàng. Người chưa đủ điều kiện được hướng tới trang sản phẩm/mua hàng.

## Implementation

- Backend: guest chat store/router/schema; route auth/role/origin checks; migration 009 liên kết review với order item và ledger thưởng; API eligibility, resubmit và moderation.
- Frontend: widget chung trên storefront; inbox nhân viên/Admin có tab guest; account hiển thị CTA đánh giá từ đơn giao; trang chi tiết có hướng dẫn điều kiện và trạng thái review; trang Admin cấu hình thưởng và kiểm duyệt.
- Không thay đổi flow xác minh email, tài khoản thực hoặc gửi email trong phase này.

## Verification

- Backend: `npm test` — 171/171 passed. Frontend: `node --test tests` — 61/61 passed. Focused support-chat and recommendation tests — 4/4 passed.
- Regression checks cover stale Admin inbox responses, blocked sessionStorage and retryable guest-chat failures, guest chat memory limits, token rotation without plaintext replay storage, verified review pagination, stale moderation conflicts, migration recovery, and Railway proxy configuration.
- The 2026-12-02 acceptance run verified migration 010, matching migration checksums, all 21 pages, public/private asset boundaries, guest-token handling, support rollback and review lifecycle. Migrations 011–012 were added afterward; this report records the latest QA and source-DB health checks.
- Chrome E2E used separate Member/Admin/order-support sessions on `goc_desk_qa`: Member placed a COD order, staff confirmed it, Admin advanced it to delivered, Member submitted an eligible review, Admin approved it, and the reward appeared in Member points.
- Member opened the storefront widget, sent a message, and received a staff reply. The UI now allows the member to submit without hidden guest identity fields, preserves a draft during polling, and clears it when starting a new thread.
- Role checks: Member receives 403 for Admin endpoints; `order_support_staff` can read orders/payments but receives 403 for dashboard/products; Admin endpoints return success with valid inputs.
- `http://127.0.0.1:3001/api/health/db` and original `http://127.0.0.1:3000/api/health/db` returned 200. No commit or push has occurred.

## Remaining checks

- Owner still needs to inspect the local demo before confirming commit/push. CI/Docker runtime, mobile visual review, real Resend delivery and Railway deployment are pending.
- VNPAY credentials and a public HTTPS IPN callback are deferred to the final setup step at the owner's request. The test here used a local QA-only HMAC key and did not reach a bank/gateway.
- Local QA ran with email delivery disabled, so account and order emails were not sent during the browser flow.

## Files

- API: backend/src/modules/support-chat/, backend/src/modules/customer-activity/, backend/src/modules/loyalty/, backend/src/modules/orders/, backend/src/routes/index.js.
- Database: backend/migrations/009_verified_product_reviews.sql and backend/migrations/010_support_message_cursor_index.sql.
- Storefront/Admin: js/support-chat-widget.js, js/admin-support.js, js/account.js, js/admin-reviews.js and related page styles.
- Regression tests: tests/admin-support-race.test.mjs, tests/support-chat-widget.test.mjs, backend guest chat/review/migration/proxy tests.
- Acceptance: backend/scripts/check-local-acceptance.js.
## Risks / limits

- Guest conversations remain in process RAM, expire after 120 seconds without heartbeat, and disappear after backend restart. A total 8 MiB body-memory cap is enforced per process; horizontal scaling still needs a shared store or affinity.
- Order and review records were created only in `goc_desk_qa` as synthetic demo data; they are not proof of a real bank payment or production purchase.
- Railway proxy-hop behavior has a configurable implementation but needs verification after deployment. Resend delivery remains unverified.
