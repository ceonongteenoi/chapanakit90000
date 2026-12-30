# V104.63 — Isolated Preview and Local UI Test Runbook

## Scope and safety boundary

This branch is for front-end and interaction checks only. It must not connect to the shared Supabase project or write to any remote service.

- Vercel Preview and local hosts are guarded against all requests to the project's Supabase endpoint, including Auth, REST reads/writes, Storage, Edge Functions, and Realtime.
- The application uses synthetic seed data in browser storage for non-production hosts.
- Browser storage is origin-specific. The Vercel Preview and `localhost` keep separate local data.
- Use synthetic names and values only. Do not paste real member details, ID-card numbers, phone numbers, payment records, or documents.
- Do not attempt staff login, member login, account activation, cloud sync, uploads, or database diagnostics in this isolated UI mode. Those require a separately approved staging environment.
- Production hostnames are not changed by this guard.

## Vercel Preview

Use the branch Preview URL shown on the pull request or Vercel deployment card. The branch alias is preferred over a one-off deployment URL because it follows the latest Preview deployment for this branch.

Recommended checks:
1. Confirm the login shell and responsive layout render.
2. Check desktop and mobile widths.
3. Navigate the available local/demo screens.
4. Check client-side form validation and confirmation dialogs with synthetic values.
5. Confirm local-only changes remain in browser storage and do not appear on another origin.
6. Do not test remote authentication or data submission here.

## Local test on Windows 11 + WSL2

The project is a static `index.html` application; no Node package installation is required for a basic UI smoke test.

From Ubuntu/WSL2:

```bash
git clone https://github.com/ceonongteenoi/chapanakit90000.git
cd chapanakit90000
git fetch origin
git switch ops/v10463-isolated-preview-local-runbook
python3 --version
python3 -m http.server 4173 --bind 0.0.0.0
```

Open this address in the Windows browser:

```text
http://localhost:4173/
```

Stop the local server with `Ctrl+C`.

The guard blocks Supabase traffic on `localhost` and `127.0.0.1`. The local app is therefore suitable for layout and client-side workflow checks only. Do not add real credentials or create a local `.env` file for this runbook.

## Pass criteria

- Page loads without a JavaScript syntax error.
- Desktop and mobile layouts remain usable.
- Local demo state can be created and refreshed within the same browser origin.
- Any attempted Supabase request is rejected by the isolation guard.
- No Production URL, Production deployment, Supabase schema, RLS, Auth, Storage, secrets, or real records are modified.
