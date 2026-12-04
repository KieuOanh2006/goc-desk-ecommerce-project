# Gmail API Mail Delivery

Status: Gmail OAuth authorization and local self-addressed delivery passed. Railway signup remains disabled. The current Google External app is in Testing, and Publishing Status is blocked until Branding is completed.

Complete Gmail API acceptance locally, then activate it on Railway only after Google OAuth is configured for ongoing use and real Railway delivery succeeds. Preserve SMTP and Resend providers, auth links, token handling, and order email outbox behavior. Do not change database schema or public API contracts.

## Phases

1. **Provider and authorization setup — local Cloud setup complete** — Gmail API enabled, External consent configured, sender added as a test user, and a Desktop client created. The local one-time helper uses the Gmail send-only scope, loopback callback, state validation, and PKCE. Credentials stay in ignored local `.env` or Railway Variables.
2. **Mail delivery — complete** — Gmail API sends MIME for verification, staff invitation, password reset, and order confirmation. The email smoke-test command supports all providers and defaults to the sender for Gmail API.
3. **Documentation and automated verification — complete** — Updated environment, local setup, Railway deployment, and prior phase docs. Focused and full Backend suites pass; real OAuth exchange and Gmail API self-addressed delivery also passed.
4. **Local demo checkpoint — pending** — Run real registration and email verification locally, share results, then wait for the user's approval before commit/push.
5. **Google/Railway activation — blocked on owner setup** — Complete Branding, confirm the production path for the limited audience, obtain a fresh token outside Testing, configure Railway, and verify real delivery before enabling registration.

## Dependencies

Google Cloud project `gocdesk-gmail-20261204` with Gmail API enabled, External audience, sender test user, and Desktop OAuth client. External Testing authorization expires after 7 days. The chosen path is to keep this project and limit OAuth to the sender mailbox; Google allows verification exceptions for limited audiences, with an unverified-app warning and user cap. The current console blocks Publish until Branding is complete, and review requirements depend on audience and use of the sensitive `gmail.send` scope. Do not assume the Railway shared hostname is owned by the project. Customers never grant Gmail access. Do not configure Railway with an External Testing token for ongoing use.

## Acceptance criteria

- [x] `gmail_api` validates required settings and sends base64url MIME through `users.messages.send` with Gmail's `gmail.send` scope.
- [x] SMTP and Resend behavior remains supported; `disabled` explicitly fails closed for QA and the initial Railway demo.
- [x] Invalid configuration and Gmail API errors fail without exposing credentials or message tokens.
- [x] `npm run email:test` targets the configured sender by default for SMTP/Gmail API; external recipients require an explicit opt-in.
- [x] Tests cover MIME encoding, OAuth URL/state/PKCE, callback handling, provider errors, and regressions for existing providers.
- [x] Confirm the real OAuth code exchange, ignored local refresh token, and Gmail API email delivery to the configured sender mailbox.
- [x] Document that the Testing token is for local demo only and is not suitable for ongoing Railway mail.
- [ ] Complete OAuth Branding and confirm the allowed production/verification path for the limited audience.
- [ ] Obtain fresh authorization outside Testing; never use the current Testing token for ongoing Railway sending.
- [ ] Configure Gmail API on Railway, verify real delivery, then enable registration and complete deployed signup/link/login acceptance.
- [x] No secret, OAuth token, or database migration is added to the repository.

## Risks and rollback

Gmail API does not provide an idempotency key. A timeout after Gmail accepts a message can lead the existing outbox retry to send a duplicate; retain stable Message-ID and document at-least-once delivery. Rollback is selecting the prior `EMAIL_PROVIDER` value; no schema rollback is needed.
