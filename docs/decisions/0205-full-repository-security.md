# 0205 Keep repository security results with Full

**Accepted.** Amend 0025 now that the repository is public (0054). Call the existing security workflow from Full. Keep Semgrep, zizmor, gitleaks, registry signatures and npm audit on pull requests too. Add CodeQL for JavaScript and TypeScript and OSV for the npm lockfile on a manual run. Pin the tools. Keep the reports inside Actions. No deployment permissions, Cloudflare secrets or test accounts are needed.

Fail CodeQL at a security score of 7 or higher and on unclassified errors. OSV is stricter. Fail on any reported vulnerability because a missing severity must not silently pass. Missing results or a broken scanner also fail. Keep the local permission checks separate from any operational assessment of staging.
