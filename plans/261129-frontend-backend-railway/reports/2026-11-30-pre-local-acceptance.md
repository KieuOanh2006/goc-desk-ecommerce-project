# Pre-local acceptance status — 2026-11-30

## Current state

- Branch: `feature/frontend-backend-railway`, base snapshot `1bb8729`; implementation remains uncommitted and unstaged.
- Runtime: Node.js `26.13.1`; MySQL `8.0.46`. The owner started `MySQL80`; the original `goc_desk` ledger 001–003 was verified against exact file checksums.
- After a fresh backup and successful isolated restore with matching ledger, migrations 004–006 were applied to the original `goc_desk`. A second migration run reports up to date; all six ledger entries/checksums match the source and `/api/health/db` returns 200.
- Fresh backup: `%LOCALAPPDATA%/Temp/gocdesk-pre-migration-20261129T195123Z.sql`, 69,179 bytes; SHA-256 `42B0713553EE000DB4468CA4A9AF1DBC91430994C3C31DCA97C2A2E51CE3A74F`. The restored clone also upgraded from v3 to v6 and passed backend tests 125/125.
- Backup at `%LOCALAPPDATA%/Temp/gocdesk-pre-migration-20261129T011102Z.sql` exists (62,916 bytes; SHA-256 `DEC10A56F5245BCED9D3062CBC4A77893D0353105E2AD78BE4EEE03C3C5599FB`). It restored successfully into a separate database with 40 application tables, but that snapshot has no `schema_migrations` table.
- The isolated MySQL server has been shut down and port `33306` is closed. Its temporary data directory still exists at `%LOCALAPPDATA%/Temp/gocdesk-restorecheck-20261130T090000Z`; automatic command review rejected deletion. It contains only the isolated restore/test copy, not the original database.
- Follow-up local demo: the existing Member account is active and verified, with a consumed verification token. Local Resend configuration uses the sandbox sender; the sandbox recipient restriction still prevents group-wide email testing without a verified sending domain.
- Checkout was exercised in Chrome against the real local MySQL database. A QA-only `LOCAL_DEMO` rate (0 VND, explicitly labeled) and stock 3 for one `LOCAL-DEMO-*` variant supported quote → COD order → member cancellation. The order remains as `cancelled`, stock returned to 3, and one cart item was restored for the owner to continue the demo. These are local database fixtures only.

## Implemented before this review

- Phases 1–8 have application code for FE/API integration, catalog and content administration, loyalty and commerce settings, cart/checkout/order handling, 3D Studio saved workspaces, support chat, customer activity, reviews, dashboard, customer records, and warranty requests.
- Admin customer data is now read from the API; browser-only sample data and the old local management store were removed.
- Warranty support submissions now have explicit privacy consent, generated reference codes, idempotent creation, and staff assignment endpoints/UI.
- CI workflow provisions an isolated MySQL 8.0.46 service and runs migrations, backend/frontend suites, JavaScript syntax checks, frontend build, and a runtime-image boundary/health check.
- `Dockerfile.local` builds a non-root runtime image from the approved frontend artifact. Its name leaves the selected Railway Node buildpack path under `/backend` unchanged.

## Verification evidence

- Frontend suite: `47/47` passing.
- Backend suite: `125/125` passing against the clean isolated MySQL 8.0.46 database after all six migrations. `/api/health/db` returned `200` there.
- Focused cart/order, commerce/shipping, dashboard, and loyalty tests: `11/11` passing.
- Frontend artifact build: `21` allowlisted pages generated. Static HTTP and artifact boundary tests passed as part of the backend suite.
- The migration runner correctly refused to baseline the older snapshot without a ledger. The fresh backup separately restored with exact ledger 001–003, then upgraded to v6 successfully.
- `node backend/scripts/check-local-acceptance.js` from the project root, or `node scripts/check-local-acceptance.js` from backend, passes on original MySQL: 13 public API GET requests, 21 built HTML pages, 5 private paths returning 404, and 9 protected API paths returning 401. Support creation, consent timestamp, idempotent replay and changed-payload conflict were verified using a real MySQL transaction. Rollback was verified to remove the QA row. Auto-increment values may advance; no business rows are retained.
- Follow-up focused Backend tests: cart/orders/commerce and email provider `8/8` passed. `node scripts/check-local-acceptance.js` passed again: six migration checksums, public APIs, 21 pages, private-file boundaries, guest permissions, and MySQL support transaction.
- Local checkout values verified in MySQL: order total `680000.00`, shipping snapshot `0.00` from the QA-only rate, cart cleared after order, stock `3 → 2`; cancellation changed status to `cancelled` and restored stock to `3`.
- Frontend 47/47 and the 21-page artifact build were rerun successfully during this follow-up.
- Chrome smoke check at the available desktop viewport loaded the local home page; the page surfaced API/DB failure notices while retaining its public static content. Responsive widths `360/768/1366 px` were not verified: Windows computer-use stopped because it could not confidently determine the current URL.
- Local Docker engine is unavailable, and the new GitHub Actions workflow has not run from this uncommitted branch.

## Gates still required before local acceptance

1. Original DB history, fresh backup/restore and upgrade checks are complete; retain the verified fresh backup for rollback planning.
2. Chrome DevTools is available and the local desktop Member checkout/cancel flow was exercised. Responsive visual checks at 360, 768, and 1366 px remain unverified.
3. Docker and Podman are unavailable on this machine. The remote workflow cannot verify this uncommitted source; the agreed owner approval before commit/push still applies.
4. Member checkout/cancel is now verified with a clearly labeled local QA fixture. Admin status update, Loyalty, Studio, and support workflows still need their own local DB/UI demos; do not treat fixtures as business data.
5. Run the CI workflow and Docker runtime check on GitHub or a host with Docker. A passing workflow result is still required; adding its configuration is not evidence that it ran.
6. Check the local site at 360, 768, and 1366 px. The account verification token was consumed on local; sending verification mail to other recipients still requires a verified sender domain. Then demo the remaining approved end-to-end flows to the project owner.

## Release boundary

Local acceptance remains open for responsive browser checks, Docker/CI, email to additional recipients, Admin order status, and the remaining Loyalty/Studio/support flows. Railway deployment must wait for owner approval, PR review, and merge to `main`.

## Temporary data cleanup

Before using the machine again, delete `%LOCALAPPDATA%/Temp/gocdesk-restorecheck-20261130T090000Z` after confirming no `mysqld.exe` process references it. The isolated server is already stopped; direct recursive deletion was rejected by automatic command review, so this cleanup remains manual.
