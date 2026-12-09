# Operational state: THE HEAVENS ARE AT WAR
Project ID: westkitty/heavens_war
Revision: 1
Date: 2026-12-09

## Authority and baseline
- Repository: https://github.com/westkitty/heavens_war; main.
- Imported archive SHA-256: ec3418c07fd0e0bceddd65548a48729a3e83861f5a0ce5372ba974a399496a08.
- Runtime revision: 8e5b05c8ca7d75ec5e03f7074ae379f27c6479f903658d2228619e81009058be (32 files).
- Preserve game runtime bytes, local runtime resources, gameplay, battle/sandbox, preferences, observatory and recovery behavior. No gameplay edits in import.

## Verification
- Verified: 25 static module checks and six unit tests passed; rebuilt runtime matches supplied manifest.
- Historical: quality/ retains original archive QA evidence; not independently reproduced by import.
- Fresh browser smoke: sandbox administrator policy blocked navigation; CI configured for fresh packaged-browser smoke.
- Pending: Actions deployment, live HTTP and exact manifest readback, browser CI result.
- Unknown: physical GPU performance, touchscreen hardware, complete assistive-technology access.

## Deployment
- Pages uses GitHub Actions, URL https://westkitty.github.io/heavens_war/.
- Build release/ from explicit runtime allowlist. Generated release copies, older shots, nested ZIPs, old root logs and backup HTML omitted from Git; original ZIP intact.
- Run npm run check, npm run test:unit, npm run build, npm run test:release. Full regression: npm test.
