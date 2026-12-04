---
phase: 11
title: "Sửa các lỗi xác minh trong rà soát toàn web"
status: ready-for-owner-demo
effort: "large"
---

# Phase 11: Sửa các lỗi xác minh trong rà soát toàn web

## Context

- Findings and evidence: [full web audit](reports/2026-12-02-full-web-audit.md).
- Requirements: `docs/REQUIREMENTS.md`, `docs/business-workflow.md`, `docs/user-roles.md`.
- Keep the current branch and existing local changes. Do not commit, push, merge, or deploy before the owner reviews the local demo and confirms.

## Scope and acceptance

1. Restore public product detail and keep catalog slug, variant identity, and cart rows stable; preserve unresolved cart rows and provide related products.
2. Ensure checkout uses only a shipping rate valid for the submitted destination; enforce full effective date ranges on commerce create/update; align cancellation UI with the Member API; send an idempotent order-received email after commit; rate-limit login attempts.
3. Read Loyalty responses correctly, show redeemed voucher codes, apply configured membership tiers on qualifying completion, and provide an authorized fulfillment path for pending rewards. Do not invent tier thresholds or reward/shipping data.
4. Render CMS slots only where they exist, distinguish CMS content from static editorial fallback, align media URL handling, remove unsupported sales claims, and connect Studio metadata/availability to APIs while keeping the agreed procedural 3D renderer.
5. Restore truthful Admin workflows and consistent navigation; make missing analytics explicitly unavailable instead of showing invented values. Keep operational writes protected by existing role permissions.
6. Verify changed paths with focused tests, full frontend/backend suites, local build and HTTP/MySQL smoke checks, then open the local browser demo for owner review. No commit/push in this phase.

## Execution groups

- 11.1 Buyer journey: detail, cart, product media, related products, checkout/shipping, cancellation.
- 11.2 Commerce and Loyalty: validation, email, login protection, membership and reward fulfillment.
- 11.3 CMS, content and Studio: placement/fallback, media, sales claims, asset metadata.
- 11.4 Admin and release: admin navigation/workflows, test isolation, docs and local demo.

## Constraints and unresolved inputs

- No new shipping region, rate, stock, tier threshold, reward, or product performance claim without owner-approved business data.
- Keep public API contracts backward compatible except where validation must reject an invalid destination/rate pair.
- Email delivery failures must not roll back a committed order; retries must not create duplicate orders or messages.
- Follow repository architecture and preserve all pre-existing local work.

## Implementation and verification

- Buyer flow: product detail renders API products with a matching hash target; common encoded text entities display as characters while content stays in `textContent`. Catalog slugs remain cart identities; unresolved cart rows are preserved; related products load from the catalog. Account cancellation now follows `pending_confirmation`; errors stay visible to the customer. Loyalty screens read the API envelope and show redeemed voucher codes/history.
- Commerce: checkout validates the shipping rate against the normalized address; validity windows are checked after PATCH merges; login is rate-limited. Configured membership thresholds are applied on qualifying order completion. Pending rewards have a role-protected fulfillment workflow. Order email is queued after commit with retries and an outbox migration.
- Content and Studio: CMS fetches only for present page slots, removes unused static promo slots when CMS content is present, and avoids exposing technical empty-state copy to shoppers. Supported video formats are checked at the backend. Studio reads room/product/furniture metadata and variant identity; the agreed procedural renderer remains in use.
- Admin: product list filters/sorts and CSV export work on the filtered result; variant stock edits require a reason and write append-only inventory history atomically. Loyalty tier settings are Admin-only; order support can fulfill rewards. Dashboard labels and exports no longer imply unavailable analytics.
- Data claims: removed the unconfigured free-shipping threshold and unsupported “best seller” wording. No tier threshold, shipping rate, product stock or reward was fabricated.
- Validation (latest): backend `npm test` — 171/171; frontend `node --test tests` — 61/61; focused chat/recommendation tests — 4/4; `build:frontend` produced 21 pages. QA DB health at `:3001` and original DB health at `:3000` returned 200; the original DB was not used for E2E writes.
- Browser E2E: isolated Member, order-support staff and Admin sessions verified same-origin API calls, role boundaries, product/variant/cart, voucher/shipping quote, COD fulfillment, delivered-order review and approval, reward ledger, and two-way live support chat. Admin dashboard/order/review screens used the appropriate role.
- VNPAY verification used only local QA HMAC credentials and a signed callback simulation. No bank/gateway transaction, real Merchant Code/Hash Secret, Resend delivery, Railway, CI or Docker runtime was tested. Owner review of the running local demo remains before any commit/push.

## Owner-approved inputs still needed

- The original `goc_desk` DB remains isolated and has limited demo data. `goc_desk_qa` contains clearly synthetic products, membership, rewards, voucher and shipping configuration for local E2E; do not copy QA data into the original DB without owner approval.
- Real email to arbitrary recipients still needs a verified sending domain. The Resend sandbox flow and Railway runtime/deployment have not been exercised in this phase.
- CI/Docker runtime, phone-size visual review, serial/IMEI warranty lookup, newsletter, external payment gateway and AI chatbot remain unverified or deferred. The local Member/staff/Admin write-through demo is complete on the isolated QA DB.
- No commit, push, merge or deployment has been performed. This phase is ready for the owner’s local demo review.
