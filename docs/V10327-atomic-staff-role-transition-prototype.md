# V103.27 — Disposable Atomic Staff Role Transition Prototype

Date: 2026-12-21
Base: main at \`01fd815c7613bf3b81c7304e3f76ac07b509419c\`
Scope: synthetic PostgreSQL 17 fixture and CI only.

## V103.26 CI correction findings

The V103.26 workflow ran and failed two static assertions because the regular expressions did not match the contract's actual wording. The design contract itself was not disproven; the tests were brittle. This prototype does not rewrite or push to the V103.26 branch.

## What the prototype exercises

- Actor identity is obtained from a test shim for \`auth.uid()\`; the command has no actor UUID or role argument.
- Active Admin + explicit staff-management capability is required.
- A transaction-scoped global advisory lock serializes role transitions.
- Target profile version is checked before mutation.
- A unique idempotency key is bound to actor and request payload; same request replays the original operation.
- Profile update, operation record, and audit insert share one transaction.
- A disposable-only failure injection proves rollback after profile update.
- The last active Admin cannot be demoted or deactivated.
- Two independent PostgreSQL sessions race to demote each other; exactly one transition must commit.

## Explicit limitations

This is a synthetic schema, not the live \`v67_profiles\` schema. The test \`auth.uid()\` shim reads a session setting and is not a cryptographically verified Supabase JWT. It does not reproduce Supabase Auth, production RLS, grants, Edge Functions, or deployed legacy writers. It does not prove the real SECURITY DEFINER command is safe or deployed.

No Supabase Production SQL, Edge Function, Auth, frontend, or data was changed. No Preview, Merge, or Deploy was requested or performed. Production implementation remains blocked on V103.26 design review, actual schema/source inventory, and explicit approval.
