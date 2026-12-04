# Gmail API Mailer Local Validation

Date: 2026-12-04
Branch: `feature/gmail-api-mailer`
Base: `origin/main` at `35ba68ea3282d167786c2c598378ee7d71042d1d`

## Results

- Focused Gmail/OAuth/provider tests: **12/12 passed**.
- Full Backend suite: **190/190 passed** after using the database credentials from the existing local worktree for the health-route integration test. The selected database was `goc_desk`; the integration test did not change business data.
- Frontend artifact build: **21 approved pages** built successfully.
- JavaScript syntax checks and `git diff --check`: passed.
- Google Cloud CLI installed and verified as version `594.0.1`. The installer's user PATH entry is present; the current shell was opened before that PATH update and needs restarting to resolve `gcloud` by name.
- Independent code review confirmed the Gmail/OAuth client is reused per credential set and that the 10-second timeout covers both token refresh requests and Gmail send requests.

## Google Cloud and real Gmail check

- Created Google Cloud project `gocdesk-gmail-20261204` and enabled `gmail.googleapis.com`.
- Configured Google Auth Platform for External audience in Testing, added the sender mailbox as the sole test user, registered the `gmail.send` scope, and created a Desktop OAuth client.
- The sender completed OAuth consent. The local helper exchanged the code and stored the refresh token in ignored `backend/.env` without printing it.
- `npm run email:test` sent a test email successfully through `gmail_api` to the configured sender mailbox.
- The downloaded OAuth JSON was removed after its client credentials were written to ignored `.env`; no credentials or token are tracked.
- External Testing refresh tokens expire after 7 days. Do not use this token for ongoing Railway mail.
- Google Auth Platform currently shows External/Testing and disables Publish until app name, support email, homepage, and privacy policy are completed in Branding. Limited-audience verification exceptions may apply, with an unverified-app warning and user cap; sensitive-scope review depends on the audience and use.
- Railway's public auth config currently reports registration disabled. Keep it disabled until OAuth is configured for ongoing use and deployed email delivery plus registration verification pass.

All temporary test harness files were removed. No `.env`, token, OAuth credential, or database migration is part of the branch changes.
