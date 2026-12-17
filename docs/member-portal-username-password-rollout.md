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
