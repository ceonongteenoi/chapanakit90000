# Notification & Task Center — Sandbox Contract

**Status:** UI and contract use synthetic fixtures only. No real notifications are sent and no source workflow is mutated.

## Purpose
Provide a single operational queue for follow-up work across four tambons and the distinct funds. The task center is a projection of work to be done, not a replacement for member, application, payment, or document records.

## Task envelope
Each task should have a stable task ID, category, source entity reference, fund ID, tambon ID, assigned role/user, priority, due time, status, created/updated timestamps, and a minimal context summary. Do not place national ID numbers, credentials, full beneficiary details, or document contents in notification payloads.

## Categories and fund boundaries
- Review and approval tasks may originate only from the funeral-assistance application workflow.
- Payment/collection follow-ups may originate from either fund when applicable.
- Welfare fund remains collection-only: never create application submission, review, or approval tasks until a separately approved policy changes its purpose.
- Document follow-up must refer to access-controlled source documents; notification content contains only a minimal label and reference.

## Authorization and visibility
- Server derives actor identity and role assignments from trusted authentication state.
- Every task read is filtered by authorized fund and tambon scope on the server; client filters are presentation only.
- Admin can view/manage all task categories subject to audited privileged actions.
- Staff see only assigned tasks and tasks within explicit role/fund/tambon scope.
- Member portal users see only tasks/status explicitly linked to their own records; never expose internal staff queues.
- Re-check authorization on detail fetch and every state-changing action.

## Lifecycle and reliability
Suggested states: open, acknowledged, in_progress, blocked, completed, cancelled. Preserve state history and actor/reason for transitions.
- Generate tasks from committed domain events through a transactional outbox.
- Use idempotency keys to prevent duplicate tasks on event retries.
- Reconcile stale tasks against source records; do not silently delete history.
- Store read/acknowledgement state per recipient, separately from task completion.
- Use server timestamps and stable event IDs; retry delivery with bounded backoff and dead-letter visibility.

## Delivery channels
In-app inbox is the baseline. LINE, email, and push are optional adapters to design later. No delivery credentials or external messages are used by this Sandbox. Respect user preferences, consent, rate limits, and avoid sensitive details in message previews.

## Sandbox limitations
The current UI uses fixed synthetic task fixtures and browser-only filtering. Detail buttons only show guidance. Counts are derived from the visible fixture rows. No role enforcement, notification delivery, database persistence, task acknowledgement, or source workflow transition is implemented.

## Acceptance tests
- NT-01: Admin task view can show fixtures across all four tambons and funds.
- NT-02: Staff task list is server-filtered to explicit role/fund/tambon scope.
- NT-03: Member sees only own permitted status, never staff queues.
- NT-04: Welfare fund generates collection/payment follow-ups only.
- NT-05: Welfare fund never generates application review/approval tasks while collection-only.
- NT-06: Replayed source event does not create duplicate tasks (idempotency).
- NT-07: Task transition records actor, timestamp, previous/new state, and reason when required.
- NT-08: Acknowledgement/read state is distinct from task completion.
- NT-09: Detail fetch re-checks server authorization; client-supplied filters are not trusted.
- NT-10: Notification payloads exclude credentials and unnecessary personal data.
- NT-11: Failed delivery is retried and eventually visible for operator review.
- NT-12: Task completion does not mutate source application/payment unless a separately authorized domain command succeeds.
