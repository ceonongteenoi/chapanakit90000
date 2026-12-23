# V103.68 — Application document upload API candidate

Status: repository-only Edge Function candidate. It is not deployed and is not wired into the application UI.

## Scope

This endpoint handles only application attachments (`card`, `house`, `med`, `consent`, `other`) for an already-persisted `public.v67_applications.id`. It does not handle payment proof, member-card intake outside an application, claim documents, or the legacy KV blob namespace `docs/b/<hash>`.

## Server authorization

- Requires a Supabase Auth bearer token and re-validates it with `auth.getUser(token)`.
- Resolves the active caller from `v67_profiles`; does not trust JWT user metadata for role or permission.
- Allows only active Admin or Registrar profiles with both `applications.create` and `documents.create`.
- Registrar must match the application's `tambon_id`; every linked fund must also be active, application-eligible, and in that tambon.
- Requires an existing application in `draft`, `submitted`, or `under_review` state.
- Requires at least one exact `v67_application_funds` link. It does not infer fund identity from a name, path, or tambon.

## File and Storage behavior

- Accepts multipart form data containing only `application_id`, `document_type`, and `file`; bucket and object path are never caller-controlled.
- Detects PDF and supported image formats from file bytes, then checks the declared MIME type against the detected type.
- Requires the non-secret Edge Function configuration value `APPLICATION_DOCUMENT_MAX_BYTES`. The current private `docs` bucket has no configured file-size limit, so the endpoint deliberately refuses to operate until an explicit cap is set.
- Uses a server-generated, content-hash path under `applications/<application UUID>/<document type>/...`; does not overwrite existing objects.
- Uploads the bytes first, then registers the exact bucket/path in `v67_documents`. The V103.67 trigger derives the document/fund relationship from the persisted application-fund links.
- Repeated identical uploads are idempotent only when both the matching metadata row and matching Storage object exist.
- If metadata insertion fails, the function attempts to remove the just-uploaded object. A failed compensation is logged; it can leave an orphan object that requires a separate audited reconciliation.

## Known release blockers

1. **Not connected to the current wizard.** The current `saveApp()` path stores a local application object and local ID; it does not create a normalized `v67_applications` row or return its UUID. This endpoint therefore cannot yet be called from the live wizard. The normalized application create/update pipeline must be implemented first.
2. **No durable upload-intent/outbox.** The Storage upload and Postgres metadata insert are not one transaction. Best-effort deletion is not a substitute for a durable recovery queue.
3. **No document audit trigger.** Current `v67_documents` has a fund-link refresh trigger but no audit-row trigger. An audited upload lifecycle must be added before Production use.
4. **Five-file count is a preflight check, not an atomic lock.** Concurrent uploads can pass the count check together. A durable upload-intent reservation with an atomic per-application limit is required before Production use.
5. **No download/read endpoint or UI integration.** A separate authorization-checked read operation must issue short-lived signed URLs after rechecking the document parent and actor scope.
6. **No real Supabase Storage integration test.** The repository test checks the source contract only. It does not prove runtime JWT validation, file signature behavior in Deno, Storage API behavior, RLS, or signed URL expiry.

## Explicit non-actions

- No SQL migration was added or applied.
- No Supabase Edge Function was deployed or modified.
- No Storage object, bucket policy, RLS policy, Auth setting, secret, or Production row was changed.
- No Vercel Preview or Production deployment was run.
- No payment-proof or legacy `b/<hash>` file was migrated or altered.

The function is a review candidate only. It must not be deployed until the release blockers above are addressed and the user explicitly approves the deployment and any required Supabase schema changes.