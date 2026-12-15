# AGENTS.md — ฌาปนกิจสงเคราะห์ 4 ตำบล

## Project identity and working baseline

- Repository: `ceonongteenoi/chapanakit90000`.
- Current preview baseline: `v10075-application-authorization-design-preview`.
- This task branch: `v10076-agent-guidelines-preview`.
- Product baseline: preserve the existing V98 application/form behavior and all approved V99/V100 additions. Do not reset the project to an older V98 snapshot or replace the current V100.75 work.
- Backend remains Supabase. A branch name containing “neon” is a Git branch label only; do not migrate the backend to Neon or another provider.
- The live Production site and production Supabase project are out of scope.

## Non-negotiable environment boundary

1. Work only on a clearly named preview/development branch.
2. Never deploy, promote, merge into the production branch, or change a Production alias.
3. Never write, update, delete, or seed real Production records.
4. Never run Production SQL, migrations, RPC changes, RLS/policy changes, Edge Function deployments, Auth changes, Storage changes, or secret/environment-variable changes.
5. Use synthetic fixtures and isolated local tests only. Do not copy real member, applicant, national-ID, beneficiary, payment, signature, or document data into tests, logs, screenshots, or commits.
6. If a task appears to require a Production-side action, stop and produce a read-only impact assessment and a separate approval checklist.

## Preserve existing behavior

- Treat the original application forms, field order/meaning, field IDs/names, data attributes, validation, event handlers, payload shapes, local save path, Supabase Auth/RLS integration, fund rules, duplicate rules, and Thai-language labels as compatibility contracts.
- Do not remove or rename existing fields, handlers, selectors, storage keys, API contracts, or routes without an explicit requirement and regression coverage.
- Keep the application form's approved original wording and business rules. Visual work may improve typography, spacing, grouping, responsive layout, and accessibility without changing form semantics.
- Keep same-fund duplicate applications blocked; cross-fund matches are warnings only, subject to the approved server-side identity contract. Never weaken identity checks or substitute last-four digits/plain SHA-256 as a national-ID duplicate guarantee.
- Do not infer new roles, permissions, fund eligibility, application statuses, or approval powers from UI labels.

## Security and privacy requirements

- Authorization must be enforced server-side; hiding a button or menu is not authorization.
- Derive actor identity, active status, role, permissions, tambon, and fund grants from trusted server-side records. Never trust these values supplied by the browser.
- Fail closed for unknown roles, permissions, actions, states, scopes, malformed actors, and mismatched tambon/fund access.
- Generic intake edits must not write status, decision metadata, actor identity, trusted scope, generated IDs, or server-managed timestamps.
- Final approval/rejection requires explicit `approvals.decide`; admin status alone is not approval authority. Auditors remain read-only.
- Do not expose full national IDs, health details, beneficiary details, signatures, document bytes/data URLs, credentials, or secrets in logs or broad browser queries.
- Do not store sensitive identity values as plaintext JSONB. Do not introduce cryptography or key-handling changes without a reviewed design and isolated tests.
- Do not treat synthetic in-memory authorization tests as proof of Supabase RLS/PostgREST enforcement.

## Ponytail and Google Antigravity

- Use Ponytail only for supported Antigravity workflows and hooks that have been verified in the installed version.
- Hooks are not assumed to be feature-equivalent to Claude Code. Do not assume an unavailable hook ran, and do not rely on hooks as the only safety control.
- Follow this file as the project-wide operating contract even when a plugin hook is unavailable.
- Before a consequential edit, inspect the target file and its callers/tests. After edits, run the narrowest relevant test suite and report exactly what was and was not verified.
- Never let an agent/plugin execute deployment, database mutation, destructive file operations, or secret changes without explicit owner authorization.

## Required development workflow

1. Confirm the checked-out branch is a preview branch and inspect the current diff before editing.
2. Read the relevant design/contract documents and existing tests before implementing a feature.
3. Make the smallest additive change that satisfies the task.
4. Add or update synthetic regression tests for behavior, security boundaries, and compatibility.
5. Run relevant tests and inspect the final diff for accidental changes, sensitive data, and Production configuration.
6. Report changed files, commit/branch, test commands and outcomes, known limitations, and any manual QA still required.
7. Keep preview artifacts clearly labeled as prototypes; do not claim a workflow is production-ready based only on static tests.

## Verification commands

Use the repository's existing Node test conventions. Relevant targeted examples include:

```bash
node --test tests/v10075-authorization-policy.test.mjs
node --test tests/v100*.test.mjs
```

Run only commands supported by the checked-out repository. Do not invent package scripts or install dependencies without first inspecting the project manifest and lockfiles. If a test cannot run in the current environment, state that limitation instead of claiming it passed.

## Current authorization-design guardrails

The V100.75 authorization work is a proposal and synthetic in-memory policy contract, not a deployed authorization implementation. Preserve its open decisions:
- Do not add `returned_for_correction` as a persisted state without approval.
- Do not grant implicit approval authority to administrators.
- Do not treat proposed reviewer/cancellation capabilities as already approved production permissions.
- Do not enable cloud application writes or change the application read path without the required privacy, RLS, idempotency, transaction, recovery, and isolated-environment gates.

## Completion standard

A task is complete only when the code change, relevant tests, and final diff have been checked. Clearly distinguish:
- implemented in preview;
- tested synthetically;
- verified in a browser;
- verified against an isolated backend;
- approved for Production.

These are separate states. Never collapse them into a single “done” claim.
