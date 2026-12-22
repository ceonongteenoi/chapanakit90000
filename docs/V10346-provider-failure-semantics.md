# V103.46 — Provider Failure Semantics Contract

## Purpose
Specify safe handling of Auth Provider outcomes during derived metadata reconciliation. Canonical staff profiles remain the only authorization source.

## Contract
- Mark a provider operation completed only after an explicit confirmed-success response.
- Treat timeout as an ambiguous outcome and retry with the same stable subject-and-revision idempotency key; never infer failure or success from a timeout alone.
- Treat provider unavailability and rate limiting as retryable.
- Treat explicit permanent rejection as a visible dead-letter outcome requiring review; never silently mark it complete.
- Unknown, malformed, or incomplete responses fail closed to a retryable/unknown state.
- Telemetry is restricted to bounded allowlisted error codes and a validated correlation identifier. Do not persist raw provider messages, tokens, passwords, email addresses, or arbitrary response bodies.
- Retries for the same subject and canonical revision reuse the same idempotency key; a newer revision gets a distinct key.
- Provider metadata remains non-authoritative. All privileged requests must independently check the current canonical profile and capability.

## Verification
Run `node --test tests/v10346-provider-failure-semantics.test.mjs`.

## Limits
These are synthetic contract tests. They do not call Supabase Auth, exercise real provider idempotency support, modify Production, or prove deployed endpoint behavior. The idempotency key is a local contract; before implementation, verify the provider's actual API semantics and whether an external idempotency header is supported. A timeout can still mean the provider applied the write; reconciliation must read the latest canonical state and safely converge.

## Release blockers
Do not implement or deploy this contract until the provider API behavior, retry limits/backoff, dead-letter operator workflow, secret handling, and production observability are reviewed. Do not rely on provider metadata for authorization.