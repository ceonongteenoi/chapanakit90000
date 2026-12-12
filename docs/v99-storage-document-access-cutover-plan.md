# V99 Storage document-access cutover plan

**Status: PREVIEW ONLY — NOT APPROVED FOR PRODUCTION — DO NOT APPLY STORAGE POLICY CHANGES**

## Why this plan exists

The live Supabase Edge Function inventory was checked on 2026-12-12. It listed `admin-users`, `v67-user-admin`, `staff-admin`, `v70-sync`, and `member-portal`; it did not list `v67-document-access` or `v67-document-legacy-access`.

The corresponding source files exist in this preview branch, but their presence in GitHub does not mean they are deployed. Therefore, the existing Storage read policy must not be removed or narrowed yet: the current frontend may still depend on direct Storage reads.

The live policy review also found that the current `docs_read` policy allows several staff roles to read objects in the entire `docs` bucket. This is broader than row-level authorization on `public.v67_documents`.

## Target authorization flow

1. A signed-in client calls the document-access Edge Function with a document ID only.
2. The function validates the caller session using the caller JWT.
3. It reads `public.v67_documents` using a Supabase client carrying that same caller JWT. RLS on the document row is the authorization boundary.
4. The function accepts the bucket and storage path only from the RLS-authorized row. It never accepts a storage path from the request body.
5. A server-only signing client creates a short-lived signed URL for that exact path.
6. The legacy resolver may look up a token digest to identify a candidate document, but the mapping itself never grants access. The candidate must be re-read using the caller JWT and pass the same document-row RLS check.

Supabase documents that signed URLs remain usable until expiry and that a signed URL bypasses subsequent Storage policy checks. Therefore the authorization check must happen before signing, and the lifetime should remain short.

## Required rollout gates

### Gate A — Preview code and automated tests

- Keep both Edge Function source files in the preview branch.
- Verify caller authentication, caller-JWT RLS lookup, server-only signing, strict request validation, and rejection of caller-supplied storage paths.
- Confirm `verify_jwt=true` for each function before any deployment.
- Do not deploy functions or change Storage policies in this phase.

### Gate B — Frontend and legacy-flow inventory

- Find every direct `storage.from('docs')` download, signed-URL creation, public URL, and legacy document-token call in the frontend and older flows.
- Migrate every document read to the appropriate authenticated Edge Function.
- Confirm upload, replacement, listing, and deletion flows separately; this plan does not authorize changing their policies.
- Resolve legacy document token mappings and parent-record/document-type relationships before enabling legacy access.

### Gate C — Staging verification

- Deploy only to an isolated Staging project after explicit approval.
- Test permitted and denied users across admin, executive, auditor, registrar, treasurer, collector, and member roles.
- Test inactive profiles, missing profiles, explicit `documents.read=false` overrides, wrong tambon, unrelated member IDs, unknown document IDs, malformed IDs, malformed JSON, oversized bodies, and expired sessions.
- Verify that a user cannot substitute another document ID or storage path to obtain a signed URL.
- Verify the signed URL expires as configured.
- Verify upload/update/delete workflows still work without broadening read access.

### Gate D — Production cutover (requires separate explicit approval)

- Confirm all production frontend clients use the Edge Function and no legacy direct-read path remains.
- Confirm Edge Functions are deployed and healthy with JWT verification enabled.
- Only then propose a narrowly scoped Storage read-policy change for approval.
- Apply no Storage policy change until the user explicitly approves the exact SQL and rollout window.
- Keep rollback SQL and a tested recovery path ready before cutover.

## Non-goals and safety boundaries

- No database rows or files are modified by this plan.
- No Edge Function is deployed by this plan.
- No Auth setting, RLS policy, Storage policy, bucket setting, or production deployment is changed by this plan.
- Upload, update, and delete authorization are out of scope and must be reviewed independently.
- Do not treat a GitHub source file as proof that a function is deployed.
- Do not treat a successful signed-URL response as proof that a caller is authorized unless the document-row RLS check succeeded first.

## Current blocker

The two document-access functions are absent from the live function inventory. The next safe task is to inventory frontend document-read call sites and create a complete migration checklist before any staging deployment or policy cutover.
