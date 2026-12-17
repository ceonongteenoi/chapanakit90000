# Member portal Username + Password rollout

## Current state
- Production `member-portal` is still version 8 and accepts national ID + a staff-issued 6-digit PIN.
- This branch adds source code for member-selected Username + Password. It has not been deployed.
- The SQL migration in this folder has not been applied to Production.
- No member, payment, credential, session, or staff records were read or modified during this implementation.

## User flow
1. A registrar/Admin issues a one-time activation PIN through the existing staff-only `set_pin` action.
2. The member verifies their national ID and one-time PIN once, then chooses a Username and Password.
3. The activation update stores a PBKDF2-SHA256 hash and salt, retires the one-time PIN, and creates a member portal session.
4. Future logins use Username + Password. The national ID is not used as a login name.
5. Members can change Username (current Password required) and Password (current Password required).
6. Staff re-issuing an activation PIN clears the old Username/Password credential and revokes existing member sessions; the member activates again with a new Username/Password.

## Credential policy
- Username is normalized to lowercase and limited to 4–20 ASCII letters, digits, and underscores.
- A unique index on `lower(username)` prevents case-insensitive duplicates.
- Password is 6–128 characters. The application never stores plaintext passwords.
- Password hashing uses PBKDF2-HMAC-SHA256 with a per-password random 16-byte salt and 310,000 iterations.
- Five failed attempts lock the credential for 15 minutes.
- Member portal sessions retain the existing 12-hour absolute expiry and 30-minute idle timeout.
- Error responses for unknown usernames and incorrect passwords are intentionally generic.
- Staff/Admin authentication remains individual Supabase Auth Email + Password accounts and retains role checks from `v67_profiles`.

## Deployment order — requires explicit approval
1. Back up and review the Production schema.
2. Apply `20261217084500_member_portal_username_password.sql`.
3. Deploy the reviewed `member-portal` Edge Function source.
4. Publish the frontend that uses Username + Password.
5. Test with a designated non-production member account, including activation, duplicate username, lockout, password change, username change, logout, and staff PIN reset.
6. Only then enable member access broadly.

Do not publish the frontend before both the migration and Edge Function are deployed. The old Production function cannot process the new Username + Password actions.

## Lockout hardening added in the development branch
- Failed attempts are serialized by PostgreSQL row locks through two narrowly granted RPCs. Concurrent failures cannot overwrite one another's counter.
- The fifth failed attempt locks the credential for fifteen minutes. Expired lock reset and successful authentication are serialized by the same credential row.
- Credential lifecycle events (activation, login, PIN issue, username/password changes, logout) must be recorded; an audit-write error fails the request rather than being silently ignored.
- Username or Password changes revoke the member's other active sessions; the current session remains active after the change.
- Login and activation use the same generic authentication failure response to avoid revealing whether a username/member exists.
- Unknown, inactive, and currently locked credentials execute a dummy PBKDF2 workload to reduce timing-based account enumeration.
- Activation checks that the credential is still unlocked at the moment it retires the one-time PIN.
- The RPCs are executable only by `service_role`; no direct grants are given to `anon` or `authenticated`.

## Remaining security check
A gateway-level/IP-based rate limit for the public Edge Function still needs to be configured and verified before broad rollout. Application-level account lockout does not replace request-rate limiting against distributed or unknown-username traffic. This source change does not claim that such a gateway limit is active.


## Isolated lifecycle integration coverage (source branch)

- The Edge Function now exports an injectable request handler; production still starts it only when the module is the entry point. This permits exercising the same request handler without starting a server or using Production credentials.
- `tests/member-portal-lifecycle.integration.test.ts` runs against an in-memory Supabase-compatible test double. It covers first activation (ID-card hash + one-time PIN), username/password login, case normalization, changing username, changing password, current-session continuity, revocation of other sessions, logout, failed-password lockout and IP request limits.
- The test double uses real Web Crypto PBKDF2/HMAC/SHA-256 operations but does not connect to Supabase or read/write any real member/payment data. Its RPC behavior is a deterministic simulation; it does not prove PostgreSQL locking, RLS, gateway header provenance, or deployed Edge Function behavior.
- GitHub Actions runs this isolated Deno suite separately. A later non-production Supabase smoke test is still required to validate actual migrations, RPC grants, schema compatibility, gateway headers and real PostgREST behavior before any Production rollout.
- Member profile/tambon and staff authentication, profile and member lookups propagate infrastructure/database errors instead of disguising them as invalid sessions, permission denials or missing records.
- Activation no longer resets failed-attempt counters a second time after the atomic success RPC. Session lookup, activity refresh, expiry/idle revocation and staff PIN-reset revocation errors now fail closed. A staff PIN reset revokes existing sessions before replacing the credential, so a failed revocation cannot silently leave an old member session active while changing the credential. Username/password changes also check credential-read and session-revocation errors.

## Production schema readiness check (read-only, 2026-12-17)

A read-only metadata query against the linked Production Supabase project confirmed that the base credential, session and event tables exist, but the credential table still has only the original PIN columns. The Username/Password columns are not present. The IP rate-limit counter table is not present, and none of the three required RPCs (`record_failed_attempt`, `record_success`, `check_ip_rate_limit`) currently exists there.

This is expected because the rollout migrations have not been applied. No rows were read from member/financial tables and no Production DDL, grants, Auth settings, Edge Functions or data were changed. Production must remain on the existing deployed behavior until a separately approved non-production validation and release sequence is completed.
