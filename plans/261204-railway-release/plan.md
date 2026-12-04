# Railway internal demo release

Status: release preparation implemented; GitHub PR and Railway setup pending.

Approved decisions: use root-context Docker + MySQL 8.0.46; migrate only
catalog/configuration from `goc_desk_qa`; fresh Admin/order-support accounts;
Members self-register later when HTTPS email is ready. SMTP stays local.

1. Container and volume permissions — code + CI checks ready; Docker CLI missing locally.
2. Selective export/import + two-account bootstrap — passed real isolated MySQL smoke.
3. Public registration gate and frontend notice — implemented; backend and frontend tests pass.
4. Automated tests — backend 182/182, frontend 66/66; build 21 pages. Final review passed after requiring Railway-image migration initialization in runbook.
5. Local preview is available; branch publication and GitHub CI are pending.
6. Railway project, configuration, import, smoke test and backups — after the release branch is integrated into `main`.

Implementation details: [deployment runbook](../../docs/deployment.md).
Keep original local checkout, secrets and database unchanged.

Preview: http://127.0.0.1:3002/account.html (registration disabled), running
against goc_desk_releasecheck_1796361825119. Original QA on3001 stays separate.
Evidence: [local results](reports/local-verification.md).
