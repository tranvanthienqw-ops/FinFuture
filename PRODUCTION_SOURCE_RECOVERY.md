# FinFuture Production Source Recovery

Date: 2026-12-05

## Source of truth used for this recovery
- Vercel project: `finfuture`
- Deployment: `dpl_6LsvboGrsanUAsUXZx46EsyY9Mut`
- Deployment state: `READY`, production
- Deployment metadata commit: `014cb58b48bf72d2e303196a7d128afd310edd0`
- Vercel deployment source: CLI upload
- Recovered source root: deployment `src/`
- Destination: `03_build/client/`
- Recovered files: 105 (104 text/source/config files plus the app icon PNG)
- Excluded: `src/dev-server.log` because it is generated runtime output and may contain sensitive operational data.
- No production environment values, API keys, database credentials, or tokens were copied.

## Git history context
- The only remote branch before recovery was `main`, at `d09b499e5173d2cad22b104d518d5db1e17e081d`.
- The deployment metadata SHA `014cb58...` is not present in the GitHub repository's branches or commit history.
- Recovery is therefore applied as a new feature branch from current GitHub `main`, not as a fabricated Git commit or a force-push.
- Existing files in `03_build/client` were compared with the recovered deployment tree; no previously tracked client files were absent from the deployment snapshot.

## Validation after recovery
- `npm ci --no-audit --no-fund`: passed; 365 packages installed.
- `npm test`: passed; 9 test files, 35 tests.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed; Next.js 16.5.0 generated all 39 pages/routes.
- `npm run lint`: failed because the package script still calls `next lint`, which is not a valid command in Next.js 16. This is intentionally left for a separate quality-fix change.
- `git diff --check`: passed.
- Secret-pattern scan across recovered source: no matches for common Google/OpenAI/GitHub/Slack/AWS tokens, private-key blocks, or credential-bearing MongoDB URIs.
- Build used temporary placeholder environment values only. No live database connection or writes were performed.

## Deployment safety
- No Vercel deployment, promotion, rollback, or environment-variable change was made.
- No MongoDB collection/document was modified.
- This branch should be reviewed and merged before configuring Git-based production deployments.
