# Backend commerce fixes

## Completed

- Checkout now requires the selected active shipping rate to match one of the submitted ward, district, or province values. Matching normalizes accents and common Vietnamese administrative prefixes while preserving exact region matching; unmatched destinations return a clear 422 response. No shipping regions or rates were added.
- Shipping-rate and voucher create/PATCH operations validate the effective `valid_from`/`valid_until` pair. PATCH loads the existing values in a transaction and validates the merged result before updating.
- Order creation writes a unique confirmation-email outbox entry in the same transaction as the order. Email dispatch starts only after that transaction commits. A lease and claim token prevent concurrent duplicate sends; sent records are not claimed again. Failures leave the order committed and schedule bounded retries. Resend receives a stable idempotency key; SMTP receives a stable Message-ID.
- Login attempts are limited per IP using an in-process window and return 429 with `Retry-After` after the limit.
- Delivery completion assigns the highest active membership tier whose configured, non-null database threshold has been reached. No threshold values or seed tiers were introduced.
- Staff fulfillment is available to `admin` and `order_support_staff` through:
  - `GET /api/admin/loyalty/redemptions?status=pending` → `{ success: true, data: { redemptions: [...] } }`
  - `PATCH /api/admin/loyalty/redemptions/:id/fulfillment` with `{ "status": "fulfilled" }`
- Admin tier management is available through `GET`/`POST /api/admin/loyalty/tiers` and `PATCH /api/admin/loyalty/tiers/:id`. Thresholds are nullable and supplied only by an Admin. Existing tier fields support name, rank/order, benefits, and active state; tiers are deactivated rather than deleted.
- Email tests explicitly isolate provider settings and clear the Resend key; SMTP tests inject SMTP behavior and do not call Resend. The default order service also disables its retry timer and default-provider sends under Node's test runner; delivery tests inject a stub mailer.

## Schema and migration

Added `backend/migrations/007_order_confirmation_email_outbox.sql`, a forward-only additive table with a unique order reference, retry state, lease, claim token, and delivery timestamps. The runner checksum test covers migration 007 and verifies the new migration has no destructive schema/data statements. Migration 008 for stock history was added separately by the parent implementation. No migration was applied to a database; business data remains untouched.

The existing reward-redemption schema has no fulfillment note or fulfillment actor columns, so the fulfillment contract accepts only the supported status and records the existing fulfilled state/time.

## Verification

Focused command from `backend/`:

```text
node --test test/orders-commerce-fixes.test.js test/commerce-validity.test.js test/cart-orders-commerce.test.js test/loyalty.test.js test/auth.test.js test/email-service.test.js test/staff.test.js test/migrate-database.test.js
```

Result: 71 tests passed, 0 failed. No broad test suite was run.

## Operational limit

The outbox prevents application-level concurrent and post-success duplicate sends. Resend supports provider-side idempotency; SMTP has no provider-independent idempotency contract, so the stable Message-ID cannot guarantee deduplication if an SMTP server accepts a message but the connection fails before the app records success. Failed sends do not affect the committed order and remain retryable.
