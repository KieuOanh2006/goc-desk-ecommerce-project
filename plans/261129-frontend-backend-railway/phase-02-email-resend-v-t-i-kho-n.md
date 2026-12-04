---
phase: 2
title: "Auth and Resend (superseded)"
status: superseded
effort: "medium"
---

# Historical Phase 2: Auth and Resend

This phase records the earlier Resend option and completed account-link work.
Gmail API is now implemented for local use. Railway activation is pending
production OAuth readiness; current implementation and acceptance criteria are
in the [Gmail API mailer plan](../261204-gmail-api-mailer/plan.md).

## Completed in the earlier phase

- Resend HTTPS provider and mock tests were added while evaluating verified sender domains.
- Auth links for verification, staff invitation and password reset remained same-origin.
- Email tokens are stored hashed, and send failures do not return tokens to clients.
- Local email verification was confirmed against the account and token records.

The Resend sender-domain check was not completed and is no longer a release
dependency. There are no active tasks in this historical phase.
