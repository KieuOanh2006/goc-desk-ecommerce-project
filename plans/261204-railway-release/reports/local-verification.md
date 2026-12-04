# Release preparation verification — 2026-12-04

- Base main4541fa2, branch feature/railway-release in separate worktree.
- npm ci:131 packages, zero reported vulnerabilities; native Argon2 loads.
- Backend full suite182/182, frontend66/66, frontend build21pages; diff check clean.
- First backend attempt without DB environment failed only DB health503;
  rerun with source credentials in process memory + QA database passed.
- Export read-only from goc_desk_qa:16 allowlisted tables,3 products,0 upload
  references. Artifact stored outside repository in user's temporary directory.
- New isolated DB goc_desk_releasecheck_1796361825119 migrated001–012, import
  dryrun and apply passed; two fresh staff accounts created via guarded bootstrap.
- Target contains exactly one admin and one order_support_staff,0 orders,
  0 product_reviews and0 support_conversations. No Member was migrated.
- Test bootstrap passwords were random in-memory values, not recorded or shared.
  Preview database serves read-only acceptance/demo; deployed staff credentials
  must be freshly supplied by owner at production bootstrap.
- Preview3002: account page200, DB health200, auth/config registrationEnabled=false,
  POST registration blocked PUBLIC_REGISTRATION_DISABLED before validation/write.
- Docker CLI unavailable locally. Added CI tests exercise migration inside image,
  real DB health, public page, UID1000 and upload write access on mounted volume.
  No actual Docker/image/volume success claim until that CI runs.
- No original database writes; local source checkout/SMTP server retained.
- Final review identified Windows/Linux migration ledger line-ending differences.
  Runbook now requires production destination initialization by the same Railway
  Linux image pre-deploy before local import; never initialize that target with
  Windows-local migrations. Local smoke proves data selection/import, not Linux
  migration lifecycle, which remains a required container CI/deploy gate.
- No Railway dashboard inspection or provisioning completed (Chrome connection
  unavailable earlier); no remote secrets, service, imports, deployment or backup
  settings changed. After owner review, commit/push/PR and leader merge precede deploy.
