# V103.47 — Provider Read-back Convergence Contract

## Purpose
Define how a reconciliation worker verifies provider state after ambiguous writes. This contract prevents a timeout from being misreported as either success or failure.

## Contract
- After an ambiguous provider write, read back only the allowlisted authority projection: role, active, and revision.
- Exact role/active/revision match confirms convergence even if the write response timed out.
- Provider revision lower than desired means the write is not confirmed and remains retryable.
- Provider revision higher than the job revision means the job is superseded; do not write the older state back.
- Equal revision with conflicting role or active state is an integrity conflict requiring visible review, not blind retry or success.
- Missing, malformed, or unavailable read-back remains unknown/retryable.
- A stale job may close only after exact confirmation or proof that a newer canonical revision has superseded it.
- Ignore unrelated provider profile fields during comparison and never copy them into logs or reconciliation payloads.
- Provider read-back is used only to verify convergence; it never becomes an authorization source. Privileged endpoints still consult the current canonical profile.

## Verification
Run `node --test tests/v10347-provider-readback-convergence.test.mjs`.

## Limits and release gates
Synthetic contract tests only. No Supabase Auth or Production API is contacted. Before implementation, verify provider read semantics, consistency delay, pagination/lookup behavior, and whether revision metadata is reliably returned. If the provider is eventually consistent, define a bounded read-back window and retry policy. Do not infer canonical authority from provider state.

## Change boundary
Test and documentation files only on an isolated branch based directly on the current `main`. No PR, Preview, Merge, Deploy, schema change, or Production data change is performed.