# Railway internal demo release

> **Không thuộc luồng trình bày hiện tại.** Nhóm đã chuyển sang chạy frontend,
> backend và MySQL local trên máy từng thành viên. Dùng [hướng dẫn local](../huongdan.md)
> để chuẩn bị bản demo; nội dung Railway bên dưới được giữ làm ghi chép cũ.

Release source is `main` after leader review/merge. PR #20 merged at
`4541fa253ed900fb0514021b0224570bfb71384c`; subsequent release-preparation
changes must pass their own PR before deployment. Never upload `.env`.

## Service settings

Create or reuse a project only after inspecting the owner's Railway dashboard.
Use one Web replica and a separate MySQL service in the same region.
Pin MySQL image `mysql:8.0.46`; mount database storage at `/var/lib/mysql`.

| Web setting | Value |
|---|---|
| Source | Repository branch `main` |
| Root directory | Repository root; do not use `/backend` |
| Builder | Dockerfile |
| Dockerfile path | `Dockerfile.railway` |
| Pre-deploy | `node scripts/migrate-database.js` |
| Pre-deploy timeout | 300 seconds |
| Start | Image default entrypoint/CMD; do not override |
| Healthcheck | `/api/health` |
| Volume | `/data` |
| Replicas | 1 |

Build needs HTML, JS, CSS and images outside `backend`; the complete repository
is required as build context. The production image builds public assets once
and does not run npm build at startup. The entrypoint prepares uploads after
mounting the volume and drops privileges before starting Node.

Configure the following Web variables in Railway:

```dotenv
NODE_ENV=production
RAILWAY_DOCKERFILE_PATH=Dockerfile.railway
PUBLIC_REGISTRATION_ENABLED=false
EMAIL_PROVIDER=disabled
UPLOAD_DIR=/data/uploads
DB_CONNECTION_LIMIT=5
```

Until Gmail OAuth is configured, keep registration disabled and email delivery
disabled. `EMAIL_PROVIDER=disabled` makes email-dependent operations fail closed.
After adding the Gmail OAuth variables below, set `EMAIL_PROVIDER=gmail_api`.

Use Railway's injected `PORT`. Remove any `HOST=127.0.0.1` setting.
Reference the MySQL service's private host/port/database/user/password using
Railway reference variables for `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`,
and `DB_PASSWORD`. Generate the Web public domain and set `CLIENT_ORIGIN`
to `https://<that-domain>`. Never use a local verification URL on Railway.
Leave VNPAY credentials unset until the later sandbox integration.

## Data release policy

Source is local `goc_desk_qa`. Back it up before exporting. Export only the
catalog, taxonomy, product media, Studio templates/assets, commerce and Loyalty
configuration selected by the release exporter. Do not restore a complete QA
database onto the public demo.

Exclude Member accounts, sessions, addresses, carts, orders, payment records,
email outbox, support conversations, reviews, points/history and saved setups.
Create exactly Admin and order-support staff with fresh passwords via the
one-shot release bootstrap; never enable development mode in Railway to run
the old test bootstrap. Give credentials to the owner privately.

Keep release artifacts and full backups outside Git and Docker contexts.
Preserve referenced upload filenames; transfer them into `/data/uploads`.
Packaged `images/...` files already travel with the image. Test restore into
an isolated database first and require migration checksum equality.

From `backend`, with source MySQL credentials loaded privately and
`DB_NAME=goc_desk_qa`, export to a new absolute path outside the repository:

```text
node scripts/export-release-data.js --output <absolute-private-artifact.json>
```

Set destination `DB_*` and `CONFIRM_RELEASE_DATABASE` to the exact destination
database name. Initialize the destination through the SAME Linux Railway
image/pre-deploy that will run future migrations. Do not run the Windows-local
migration runner against the Railway destination: it records exact SQL file
checksums and CRLF/LF can differ across platforms. Once Railway pre-deploy has
initialized the schema, validate locally before applying:

```text
node scripts/import-release-data.js --input <absolute-private-artifact.json>
node scripts/import-release-data.js --input <absolute-private-artifact.json> --apply
```

After import, provide distinct strong `RELEASE_ADMIN_PASSWORD` and
`RELEASE_SUPPORT_PASSWORD` through private environment variables (at least
20 characters, mixed case, digits and symbols). Validate then create accounts:

```text
node scripts/bootstrap-release-accounts.js
node scripts/bootstrap-release-accounts.js --apply
```

Default account addresses are `admin@example.com` and
`order.staff@example.com`. Remove bootstrap password variables immediately
afterward. Repeat imports/account creation must fail instead of replacing data.
Migration-seeded configuration rows are recognized explicitly; changed or
unrecognized existing data must fail validation.

For the first deployment, initialize a new destination database with the Railway
image's pre-deploy migrations,
import the selected data once, then bootstrap the two accounts before sharing
the URL. Imports must reject targets with existing business data. Keep Web
unavailable to the group until import and account checks pass. If public MySQL
access is temporarily required for import, disable it immediately afterward.

## Registration and email

`GET /api/auth/config` exposes `registrationEnabled` only. Set
`PUBLIC_REGISTRATION_ENABLED=false` for the internal demo: register and resend
verification return a clear service-unavailable response before writes/mail;
staff login continues to work. Do not manually mark arbitrary Members verified.

Gmail API code is available, but do not use an External app's Testing refresh
token for ongoing Railway sending: it expires after 7 days. For a local demo,
configure External audience, add the sender mailbox as a test user, create a
Desktop OAuth client, and authorize only
`https://www.googleapis.com/auth/gmail.send`. The local helper
`npm run gmail:authorize` exchanges the one-time code and saves the refresh
token only in ignored `backend/.env`.

The selected ongoing-use path keeps the existing External project and limits
OAuth authorization to the sender mailbox. Google documents verification
exceptions for limited audiences, although unverified apps still show a warning
and have an OAuth user cap. The current Publishing Status control is disabled
until app name, support email, homepage and privacy policy are completed in
Branding. Sensitive-scope review requirements depend on the app's audience and
use. Railway's shared hostname is not presumed to be owned by the project.
Keep Railway Gmail and registration disabled until the owner completes the
required Google setup, obtains a fresh token outside Testing, and proves real
delivery from Railway. Customers never grant Gmail access.

Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`,
`GMAIL_SENDER_EMAIL`, `MAIL_FROM`, `CLIENT_ORIGIN`, and an HTTPS
`EMAIL_VERIFICATION_URL` in Railway Variables. `MAIL_FROM` must use the same
mailbox as `GMAIL_SENDER_EMAIL`. Never put OAuth credentials in Git or chat.
After publishing/configuring OAuth for the intended audience, the Google
account owner should create a fresh refresh token and enter it directly into
Railway Variables. Read [OAuth app
publishing states and verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview),
[OAuth policy requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance),
[refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration),
and [Gmail API sending](https://developers.google.com/workspace/gmail/api/guides/sending).
`gcloud auth login` is separate from this Gmail OAuth grant and does not replace it.

Keep `PUBLIC_REGISTRATION_ENABLED=false` until a real email test succeeds on
Railway and the team completes registration, link verification, and login from
the deployed site. VNPAY Merchant Code/Hash Secret and public IPN are a separate
acceptance step.

## Acceptance and recovery

- Build, migrations/checksums and `/api/health` + `/api/health/db` succeed.
- Product pages, images and Studio use deployed same-origin APIs.
- Exactly two staff accounts exist; privileges and login are correct.
- Registration is visibly unavailable and protected on the API.
- Uploaded image and database records survive restart/redeploy.
- Review desktop/mobile layout and logs; record actual deployed commit.
- Enable daily database and upload backups; test a restore and set cost alerts.
- Member checkout/chat/review and cross-device Studio acceptance waits for
  Member registration via verified HTTPS email; do not claim these deploy tests
  complete based on local QA alone.

If migration fails, stop the rollout. Do not delete data, edit applied checksums
or run reverse DDL. Restore only into an isolated target for diagnosis; prefer
a reviewed forward fix. Application rollback must remain schema-compatible.

References: [Railway monorepos](https://docs.railway.com/deployments/monorepo),
[Dockerfiles](https://docs.railway.com/builds/dockerfiles),
[pre-deploy](https://docs.railway.com/deployments/pre-deploy-command),
[volumes](https://docs.railway.com/volumes),
[outbound email](https://docs.railway.com/networking/outbound-networking).
