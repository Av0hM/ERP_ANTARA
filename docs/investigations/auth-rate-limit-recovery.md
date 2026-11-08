# Authentication limiter recovery — 2026-11-08

## A. Root cause: UNPROVEN for the production incident

Verified starting HEAD: `2d35cf72f453ec11f24219f68e4bb74ae5a90bb4` (`V 2.5.5`). The working tree was clean. `git log`, `git diff --name-status`, and `git diff --stat` against `c71a23cd69b9a9bf20b6ff8eb8bb784085ce3aa8` showed one commit and 14 files: API limiter **tests**, Web auth/cooldown changes, and the earlier investigation. No identity/refresh guard, identity storage, AuthService, or session-service runtime change existed in that diff.

**Production rejecting bucket: UNKNOWN / UNPROVEN.** No incident log or production artifact was accessed. The operator confirmed single-instance operation is the intended design, but the actual live replica/process count is operator-unverified. Restart-only recovery is evidence consistent with process-local state, not proof of a particular bucket or a specific expiry defect.

Three source defects were established:

1. **6.7.0 hit expiry depends on timer callbacks.** A real-time comparison loaded both downloaded/installed implementations, consumed 20 hits with a 100ms TTL, deliberately kept the event loop occupied for 160ms, and invoked increment before timer callbacks ran. 6.7.0 returned hit 21, blocked; 6.7.1 returned hit one, admitted. This proves expired hits can be counted under delayed timers. It does **not** prove an already-blocked key is permanently blocked: even 6.7.0 checks the absolute block deadline on increment and resets an expired block. Repeated production loops could involve renewed exhaustion, another bucket, clock changes, or different deployed behavior; none is established here.
2. **The capacity wrapper checked Map size before reclaiming expired entries.** It could reject a new key with 503 while expired records awaited the sweeper. This is a distinct availability defect, not proof of the reported HTTP 429 loop. Admission now reclaims expired keys synchronously before enforcing the unchanged 50,000-key cap.
3. **Browser state accepted any positive safe timestamp without a server deadline.** A far-future stored timestamp could cause an implausibly long cooldown. It cannot explain API-only restart recovery, and browser state never determines server error classification. This is fixed separately.

The final persistent Nest fixture recovered after three real 62-second waits, with no application/storage restart, one backend exchange on each recovery, and the same boot identifier. Production recovery still requires the operator smoke check; it is not claimed to be observed locally.

## B. Why API restart can restore access

Restart destroys all of the following process-local limiter state:

- Identity storage's key Map, hit counts/expirations, window markers, block flags/deadlines, and sweep timer; in 6.7.0 also its per-hit timeout-ID Map and outstanding hit timers.
- The default Nest storage instance used by RefreshThrottleGuard and controller ThrottlerGuards, including its counts, expiry/block state, hit timers (6.7.0) or timestamp lists (6.7.1), and sweeper.
- IdentityThrottleGuard's random HMAC secret and RefreshThrottleGuard's separate random HMAC secret. Recreated guards also select new key namespaces.
- Generic RateLimitingMiddleware's independent Map, random HMAC secret, and cleanup interval; its request-scoped pending closures live in a process-local WeakMap. This middleware exempts the auth endpoints and is not an established culprit.

The API also recreates Google's OAuth2Client/certificate cache and database connections. Google verification failures are sanitized to 401, so that cache is not evidence of the observed local 429. Database session rows, refresh digests, revocation/account state, and Redis/BullMQ data survive API restart. The Web's Auth.js cookies, cooldown state, and new in-flight refresh map are in a different process/browser and are not cleared by an API-only restart.

This explains **how** reset can admit an otherwise blocked request: counters disappear and key namespaces change. It does not identify which state caused the production failure. Restart remains an inherent budget reset for in-memory storage, never the intended recovery procedure.

## C. Dependency audit

| Item | Finding |
|---|---|
| Old installed/locked throttler | 6.7.0; API manifest previously allowed `^6.4.0` |
| New installed/locked throttler | **6.7.1**, exact pin in API manifest |
| Nest core | 11.2.5 |
| Local test Node | 24.18.0 |
| Repository Node expectation | >=22.0.0; Docker uses Node 22. Throttler itself requires ^20.19.0, ^22.12.0, or >=24.0.0, so the Node 22 runtime must be at least 22.12.0. This engine restriction already existed in the old lock entry. |
| Unrelated upgrades | None: lockfile changed only API throttler requirement and throttler version/resolution/integrity |

Actual distribution source was inspected, not just release notes. The 6.7.1 tarball was obtained with `npm pack @nestjs/throttler@6.7.1 --pack-destination /tmp --ignore-scripts --fetch-retries=0 --fetch-timeout=20000` and its `dist/throttler.service.js` compared to installed 6.7.0 before upgrading.

Relevant differences:

- 6.7.0 maintains `_storage` and `timeoutIds`, schedules a timeout per admitted/threshold-crossing hit, decrements on callbacks, and filters each key's timeout array when each timeout runs. Timers capture their creation async context. Idle eviction refuses keys with pending timeout IDs, so delayed callbacks delay reclamation. Large bursts create many timers and repeated array filtering.
- 6.7.1 maintains `_storage` and `hitExpirations` (key -> throttler-name -> expiry timestamps), prunes expired hits on increment, and uses wall-clock comparisons when sweeping. No per-hit timers remain. One unref'ed sweep interval is started via an AsyncResource bound at storage construction, avoiding retention of the first request's context. Cleanup can lag without making expired hits count on admission.
- Both use milliseconds for supplied TTL/block duration and ceiling-rounded **seconds** for returned expiry values. Positive block duration is set only on entering blocked state; rejected requests do not extend it. Both reset expired blocks during increment. 6.7.1 additionally handles nonpositive block duration as a sliding window without a persisted block; ANTARA does not use that configuration.
- 6.7.1 changes ThrottlerGuard option selection from truthiness to nullish checks, validates/coerces numeric configuration, adds compatible response-header handling, and warns on empty configuration. ANTARA's nonzero quotas and specialized guard policies do not change.
- Raw expired records/counters can remain observable in the default storage until increment/sweep, but active admission uses expiry checks in 6.7.1. A negative `timeToBlockExpire` on an **unblocked** default-store result is not an active block; only `isBlocked` controls admission.

**Upgrade alone is not demonstrated sufficient for the production incident.** It fixes the reproduced delayed-hit defect; it does not fix ANTARA's capacity-admission wrapper, browser state validation, or refresh concurrency. Dependency-only verification was performed before further runtime edits: 54 auth tests passed; the three identity suites passed 20 tests once local listeners were allowed.

## D. Architecture before and after

| Area | Original | Final |
|---|---|---|
| Identity storage | IdentityThrottleStorage subclass of Nest's in-memory service; cap uses Nest Map internals | ANTARA-owned, bounded, timestamp-based sliding hit window and fixed block deadline; implements the guard's increment interface |
| Refresh storage | Default singleton Nest 6.7.0 storage | Default singleton Nest 6.7.1 storage |
| Other controller throttlers | Share the default Nest storage with refresh, using different keys/names | Same wiring; patched dependency |
| Generic middleware | Independent process-local Map with lazy fixed-window expiry and cleanup | Unchanged |
| Identity vs refresh state | Separate stores and secrets | Still separate |
| HMAC lifetime | Random per singleton guard construction/process | Unchanged; no raw credentials in keys/state |
| Single-instance correctness | Intended architecture, vulnerable to timer-dependent hit accounting/capacity wrapper | Tested repeated natural expiry in one instance; no timer callback required for identity admission |
| Multi-instance correctness | Quotas multiply across independent stores/namespaces | Still unsupported as cluster-wide protection |
| Restart behavior | Resets budgets and namespaces | Still resets budgets; natural expiry works without it |

AuthModule declares IdentityThrottleGuard, IdentityThrottleStorage, and RefreshThrottleGuard once with default singleton scope. AppModule declares one global ThrottlerModule; its storage factory produces a separate default instance. No limiter provider or dependency is request-scoped. The old identity subclass was therefore a **second** ThrottlerStorageService instance, not the refresh store. The new identity store is independent of Nest's storage internals.

The owned store retains only domain-separated HMAC keys and numeric hit/window/block timestamps. It checks/prunes expiry synchronously before counting, returns read-only rejection results during a live block, resets expired blocks to hit one, and synchronously reclaims expired capacity before rejecting a new key. One startup interval performs idle-memory cleanup; event-loop delay may postpone reclamation but cannot make stale state govern identity admission. Its Map is bounded and live entries are never evicted to admit an attacker. It is specialized for the guard's single `identity` throttler name; it is not a general multi-policy storage replacement. Wall-clock jumps remain a monitoring risk, as with Nest's Date.now-based implementation.

**Decision: retain in-memory storage temporarily for the explicitly intended single-instance deployment.** No Redis migration or new shared-key secret was introduced. Operator verification of the actual single-process topology is a deployment prerequisite. Before scale-out, use a separately reviewed atomic Redis design with stable secret-derived keys, server-enforced TTL, cross-instance tests, and fail-closed sanitized 503 behavior; none of those distributed guarantees is claimed here.

## Route/error/identity audit

- Generic middleware explicitly exempts POST register/login/google-callback/refresh/logout and GET me. This remains unchanged.
- AuthController's class ThrottlerGuard applies a 20/min policy to register/logout/me. Login and google-callback skip it and use IdentityThrottleGuard; refresh skips it and uses RefreshThrottleGuard. Logout/me are not skipped, despite being exempt from generic middleware. Registration is denied by AuthService when admitted.
- A valid Google exchange consumes source 3000/min, presented credential 20/min, then verified normalized-email identity 20/min. Malformed bodies consume source/malformed quotas. Credential login uses normalized valid email or malformed-source quotas. Identity uses socket.remoteAddress, never forwarded headers. Refresh uses the existing Express req.ip behavior; trust-proxy settings were not changed.
- `/auth/google-callback` and `/auth/login` can return specialized 429. `/auth/refresh` has source/credential/session 429. `/auth/register`, `/auth/logout`, `/auth/me` can return controller-throttler 429. Application requests can return generic 429, but not through its exempt auth routes. Unknown external proxy responses cannot be attributed from source alone.
- Retry-After producers: identity guard (remaining block, or 60 on capacity 503), refresh guard (remaining block), default Nest controller guard (remaining block), generic middleware (window remainder, or window on capacity 503). Web's backendRetryAt parses seconds or HTTP-date into a deadline. Only Google sign-in currently carries that deadline into the cooldown redirect; the credential form retains its existing fixed 90-second UX path, sufficient for the current 60-second local block but not a future longer credential block.
- GoogleIdentityService catches all verifier/certificate-fetch failures and throws sanitized UnauthorizedException (401); a regression explicitly supplies an upstream 429. AuthService verifies again, uses database transactions, and adds no provider-status passthrough. SafeExceptionFilter preserves expected HttpException bodies and turns unexpected provider/database errors into sanitized 500; no interceptor maps them to local 429.
- Local identity and refresh guards now emit `{ code: "AUTH_RATE_LIMITED", ... }` with HTTP 429. SafeExceptionFilter preserves this code (HTTP-tested). Web's sole BackendAuthError mapping now requires **both HTTP 429 and this code** to select `rate_limited`. Unmarked/HTML/provider/proxy 429 is backend_unavailable. BackendSignIn selects cooldown only for that error; the credentials authorize callback passes its safe code to CredentialsSignin, and the form handles it. No classification is retained between calls.
- Google `sub` is verified but the account/upsert, invitation, allowlist, and linking policies are email-authoritative. Changing only the quota to sub could split protection for the same account and introduce policy ambiguity. Verified normalized-email limiting is intentionally unchanged. No unverified claim selects an identity bucket.

## Diagnostics

Identity and refresh rejections now log exactly safe structured metadata: `event`, `operation`, `bucket`, `limit`, `windowMs`, `retryAfterSeconds`, `timeToExpire`, `timeToBlockExpire`, `processUptimeSeconds`, `releaseSha`, `processBootId`. The previous HMAC identifier is removed. Boot ID is a random UUID generated once on module load at API startup, shared by both guards. Release SHA reads `RENDER_GIT_COMMIT`, falling back to optional `RELEASE_SHA`, and accepts only 7–40 hex characters; otherwise it records `unknown`. No identity, digest/key, IP, credential, callback URL/code/state, or cookie is logged. None of this metadata is sent to the browser; only the safe local error code and Retry-After are returned.

The source/credential/identity buckets are distinguishable without identifying users. Correlate timestamp, release, boot ID, bucket, and decreasing block expiry. A fresh block after expiry can indicate renewed traffic, not necessarily stale storage. The verified-identity bucket in the longevity fixture is **not evidence** that production hit that bucket.

## Web behavior and separate refresh change

Google OAuth still has one application backend exchange: Auth.js validates the OAuth response, calls signIn once, backendSignIn exchanges once, and JWT copies the resulting backend identity/tokens. Session callbacks do not exchange; later JWT refresh calls only `/auth/refresh`. No React effect, middleware, retry loop, or callback replay was added. Tests exercise the real callback implementations and count fetches. The real-time HTTP fixture invokes the actual web helper against Nest, with Google verifier/session issuance mocked; it is not live Google OAuth. Proxy retries and independently accepted callback requests are outside the one-transaction application guarantee.

Cooldown storage now rejects corrupted/negative/unsafe or implausibly far-future timestamps. Without retryAt it accepts only a live timestamp within the 90-second fallback horizon. Expired state is removed and treated as ready, never as a new block. Longer supplied retryAt deadlines are not capped. The cooldown page stores the effective deadline in its own URL (and strips unrelated query fields), so clearing expired storage/reloading cannot restart the timer. On a new cooldown, the existing 90-second floor is retained; reload preserves the established deadline. Return navigation is clean `/login`. This URL is a UX deadline, not a signed authorization or backend security input.

**Refresh race is proven in code and existing PostgreSQL tests:** access tokens last 15 minutes; JWT refresh starts 30 seconds before expiry. Backend refresh locates a digest, locks the User row, re-reads the digest, rotates to a new random credential and updates the session. One parallel request wins; the old credential fails for the loser. Refresh failure sets RefreshAccessTokenError and can cause reauthentication. Session rows have a seven-day rotating expiry; concurrent/focus/multi-tab Auth.js requests can explain perceived early logout independently of Google rate limiting.

`backend-refresh.ts` now coordinates concurrent requests by SHA-256(api URL, refresh credential), with a bounded 1000-entry in-flight Map and the existing 10-second fetch timeout. Callers await one validated response and merge it into their own token. Entries are deleted on success/failure. There is no completed-result cache, automatic retry, backend replay grace, or change to revocation/inactive-account checks. Separate Web processes and stale requests arriving after completion can still race; this is deliberately a limited single-process concurrency fix, not a guarantee against every tab/cookie race.

## E. Exact changed files

### API runtime

- `apps/api/src/modules/auth/auth-limiter-diagnostics.ts` — new process/release metadata helper.
- `apps/api/src/modules/auth/identity-throttle.storage.ts` — owned deterministic expiry/capacity implementation.
- `apps/api/src/modules/auth/identity-throttle.guard.ts` — sanitized rejection fields and local error code.
- `apps/api/src/modules/auth/refresh-throttle.guard.ts` — matching diagnostics and local error code.

### API tests

- `apps/api/src/modules/auth/google-identity.service.spec.ts`
- `apps/api/src/modules/auth/identity-throttle.guard.spec.ts`
- `apps/api/src/modules/auth/identity-throttle.http.spec.ts`
- `apps/api/src/modules/auth/identity-throttle.storage.spec.ts`
- `apps/api/src/modules/auth/identity-throttle.realtime.spec.ts` (new)
- `apps/api/src/modules/auth/identity-throttle.longevity.spec.ts` (new)

### Web runtime

- `apps/web/src/lib/backend-auth.ts`
- `apps/web/src/lib/backend-refresh.ts` (new; separate refresh fix)
- `apps/web/src/lib/auth-callbacks.ts`
- `apps/web/src/lib/login-cooldown.ts`
- `apps/web/src/components/auth/login-cooldown.tsx`

### Web tests

- `apps/web/tests/backend-auth.spec.ts`
- `apps/web/tests/backend-sign-in.spec.ts`
- `apps/web/tests/backend-refresh.spec.ts` (new)
- `apps/web/tests/login-cooldown-state.spec.ts` (new)
- `apps/web/tests/login-cooldown.spec.ts`

### Dependencies/config/docs

- `apps/api/package.json` — exact dependency pin and opt-in longevity script.
- `package-lock.json` — only throttler dependency change.
- `apps/web/playwright.auth.config.ts` — include new regressions and existing password/error UX tests.
- `docs/investigations/auth-rate-limit-recovery.md` — this report.
- `docs/investigations/google-auth-rate-limit-loop.md` — link the follow-up; retain historical findings.

No migration, schema, OAuth validation, generic limiter, auth/session service, deployment configuration, or worker runtime changes.

## F. Commands and results

These are separate runs, not additive counts. Root cwd unless explicitly stated. The interruption reset `/tmp`; earlier results below were captured in tool output before that reset, not reconstructed from missing logs.

### Dependency-only baseline (before runtime edits)

- `npm run test:auth --workspace @antara/api` — **54 passed**, six suites.
- `npm run test --workspace @antara/api -- --runTestsByPath src/modules/auth/identity-throttle.guard.spec.ts src/modules/auth/identity-throttle.storage.spec.ts src/modules/auth/identity-throttle.http.spec.ts` — **20 passed**, three suites. The first sandboxed attempt could not bind HTTP; the permitted local rerun passed.

### Final API tests

- `npm run test:auth --workspace @antara/api` — **55 passed**, six suites (includes the new provider-429 sanitization test).
- `npm run test:authorization --workspace @antara/api` — **196 passed**, two suites.
- `npm run test --workspace @antara/api -- --runTestsByPath src/modules/auth/identity-throttle.storage.spec.ts src/modules/auth/identity-throttle.realtime.spec.ts src/modules/auth/identity-throttle.guard.spec.ts src/modules/auth/identity-throttle.http.spec.ts` — **26 passed**, four suites on the final rerun. Storage tests use fake time for exact 59/60/90s boundaries/capacity; guard tests mix immediate admission and fake-time boundaries; HTTP tests include a Date.now-controlled 90s recovery. The realtime suite has five tests: real short TTL/event-loop-delay tests against both stores and separate child-process lifecycle behavior. Earlier child-process execution was blocked by the sandbox; it passed with permission. A new diagnostic assertion initially failed strict typechecking (possibly undefined mock call); the corrected assertion passed in a 13-test guard-only rerun and then in this final 26-test run.
- `npm run test:auth:limiter-longevity --workspace @antara/api` — **1 passed**, three cycles within that test; 186,278ms test time, 189.082s suite time. Three actual 62-second sleeps, same Nest app/store/boot ID, unique credential tokens selecting the same verified identity, 20 admitted then 21st blocked per cycle, successful service invocation and one backend fetch on recovery. Opt-in via AUTH_LIMITER_LONGEVITY; otherwise skipped by normal Jest discovery. No fake time or app/storage recreation during recovery. The first sandboxed attempt could not bind HTTP.
- `AUTH_TEST_DATABASE_URL=postgresql://sammo@127.0.0.1:55451/antara_phase2_test_limiter npm run test:auth:integration --workspace @antara/api` — **58 passed**, real isolated PostgreSQL plus Nest HTTP. Includes concurrent rotation with exactly one winner, revoked/expired/invalid session rejection, inactive/deleted account checks, owner-quorum rules and actual limiter endpoints. An initial setup attempt used `/postgres`; the suite correctly rejected that name before tests could run. It was rerun against the required dedicated `antara_phase2_test*` database; no test safety check was removed.
- `AUTHORIZATION_TEST_DATABASE_URL=postgresql://sammo@127.0.0.1:55451/antara_phase1b_test_limiter npm run test:authorization:integration --workspace @antara/api` — **7 passed**, real isolated PostgreSQL.

The PostgreSQL fixture was initialized with `initdb -D /tmp/antara-auth-limiter-pg -A trust --no-locale`, started using `pg_ctl -D /tmp/antara-auth-limiter-pg -l /tmp/antara-auth-limiter-pg.log -o '-h 127.0.0.1 -p 55451 -k /tmp' start`, and dedicated databases created with `createdb -h 127.0.0.1 -p 55451 <fixture-name>`. Existing migration files were only executed in isolated test schemas; none were modified.

### Web tests (cwd apps/web)

- `npx playwright test --config playwright.auth.config.ts --timeout=60000` — final expanded config **69 passed**, 38.8s. This mixes helper tests (429 classification, deadline parsing, refresh concurrency, corrupted/negative/expired/extreme storage), installed OAuth-parser tests, and browser tests (cooldown/reload/cleanup/password/error pages). An earlier narrower run passed 49; these overlap and must not be summed.
- `PHASE5_TEST_DATABASE_URL=postgresql://sammo@127.0.0.1:55451/antara_phase5_test npx playwright test --config playwright.shell.config.ts --grep 'logout revokes|revoked backend session'` — **4 passed**, 14.5s against the built standalone Web artifact, Nest, and isolated PostgreSQL: owner/admin/member logout and revoked-session access rejection.
- `tests/login.spec.ts` is an older, separately gated seeded-demo-account suite requiring `E2E_REAL_BACKEND=true` and `dummy-credentials.local.json`; it was not run against an existing account database. The isolated shell tests above exercise real sign-in/session/logout for all three roles. No full live-Google browser transaction or unrelated full-product E2E suite was claimed.

### Typecheck/build/style

- `npm run lint --workspace @antara/api` — passed.
- `npm run build --workspace @antara/api` — passed, including postbuild fixture copy; rerun after final API edits.
- `npm run lint --workspace @antara/web` — passed.
- `NEXTAUTH_SECRET=local-build-auth-fixture NEXTAUTH_URL=http://127.0.0.1:3105 API_URL=http://127.0.0.1:4105/api NEXT_PUBLIC_API_URL=http://127.0.0.1:4105/api NEXT_FONT_GOOGLE_MOCKED_RESPONSES=/home/sammo/Desktop/Projects/ERP_ANTARA-main/apps/web/tests/fixtures/auth-fonts.cjs npm run build --workspace @antara/web` — passed (Next.js 15.5.27); local URLs and offline font fixture, no production calls. Built artifact was used for the four session browser checks.
- `node node_modules/prettier/bin/prettier.cjs --check <changed .ts/.tsx paths>` — passed over all changed/new TypeScript files. Repository has no CI formatter; Prettier was scoped to touched files.
- `git diff --check` — passed.

## G. Deployment impact (nothing deployed)

| Item | Required to activate changes? |
|---|---|
| API redeploy | **Yes**, once to load patched dependency, owned storage, diagnostics and error code; never as recurring expiry recovery |
| Web redeploy | **Yes**, for precise local-429 classification, cooldown repair and single-flight refresh |
| Worker redeploy | No separate worker runtime change |
| New required environment variable | None |
| Optional release metadata | Set RELEASE_SHA only if RENDER_GIT_COMMIT is unavailable; otherwise diagnostics show `unknown` |
| Redis/config change | None; verify single API process before deploying |
| Database migration | None |

Deploy API before Web: new Web requires AUTH_RATE_LIMITED on a backend 429; an old API's unmarked 429 will safely show service-unavailable instead of a login cooldown. No compatibility fallback guesses that every proxy 429 is a user quota.

### API/Web version skew and unavailable messages

API-first deployment is required to preserve the intended cooldown behavior during rollout. Verify the API contract in a controlled environment before enabling the new Web build. Successful authentication is unchanged; new Web with an old API fails safely on an unmarked 429, without creating a session or automatically retrying. This is a compatibility requirement, not evidence that every login will fail.

The current IdentityThrottleGuard response is HTTP 429 with `Retry-After: <positive integer seconds>` and:

```json
{
  "statusCode": 429,
  "code": "AUTH_RATE_LIMITED",
  "message": "Too many authentication attempts",
  "error": "Too Many Requests"
}
```

The legacy response omits `code`. In `backend-auth.ts`, `locallyLimited` requires both HTTP 429 and the exact code. Legacy 429 (even with Retry-After), wrong-code/malformed 429, HTTP 500/502/503/504, fetch timeout/network failure, and malformed successful auth responses produce `BackendAuthError("backend_unavailable")`. Only marked 429 produces `rate_limited` and propagates Retry-After to an absolute retryAt. HTTP 401/403 instead produce `credentials`.

For Google, `backend-sign-in.ts` maps backend_unavailable to `/login/error?reason=service-unavailable`; `auth-ux.ts` renders **“The sign-in service is temporarily unavailable. Your sign-in was not completed. Please start a new attempt shortly.”** A marked 429 instead redirects to `/login/rate-limited` with retryAt when available.

The exact text **“The sign-in service is unavailable. Please try again shortly.”** belongs to the credentials form's `result?.code === "backend_unavailable"` branch in `login-form.tsx`. It is not the current Google error-page wording. Version skew explains the unavailable classification, but does not by itself establish why a Google attempt reportedly displayed the credentials wording. Live versions, response bodies, and the production cause remain unverified; no production access was used.

If Web has already been rolled out first, bring API to the matching contract (or restore a compatible Web build) through the normal deployment process. Do not broaden classification to arbitrary 429 responses, and do not replay failed OAuth callbacks. Validate a fresh attempt after versions match.

## H. Remaining risks and boundaries

- Exact production cause/bucket and deployed topology remain unproven; no production commands, logs, configuration, traffic, or accounts were accessed.
- Process-local limits reset on restart and multiply across API replicas; single-instance is intended, operator verification is required. No Redis outage/fail-open semantics apply because auth limiter state was not migrated to Redis.
- Shared source flood quotas can legitimately re-exhaust while one user waits; targeted identity/token abuse can also produce new blocks. Rejected requests themselves do not prolong a block. Do not increase thresholds to conceal renewed traffic.
- Wall-clock jumps, saturation, upstream routing/deployment differences, and multiple processes are production conditions not ruled out by a three-minute regression. Normal admission now handles delayed hit timers correctly; it is not a guarantee against arbitrary process starvation.
- Refresh coordination is process-local and in-flight-only; multi-Web-process and late stale-cookie requests remain possible. No refresh replay grace was added. Invalid/revoked/inactive sessions remain denied by the backend.
- Browser query deadlines are UX-only and can be manually edited; they never authorize or classify authentication. Long server deadlines are preserved. Credentials continue to use their existing 90-second UI path; a future longer credentials limiter would also need deadline propagation through CredentialsSignin.
- The generic error UX utility still maps HTTP 429 to its general `RATE_LIMITED` presentation code for ordinary API calls. It does not construct BackendAuthError, invoke Google auth, or navigate to the login cooldown. OAuth error feedback is separately tested not to infer cooldown from arbitrary error strings.
- Default controller throttling and generic middleware were not rewritten. Identity cleanup retains at most the configured bounded key set and never evicts live budgets. Production capacity 503 remains distinct from authentication 429.

## I. Operator smoke checklist (instructions only; not executed)

1. Record the actual API/Web deployed SHAs and confirm exactly one API process/replica. Confirm diagnostics resolve releaseSha rather than `unknown`.
2. Perform a completely fresh Google login with a controlled account; confirm one backend `/auth/google-callback` exchange and a valid session.
3. In a controlled non-production environment, safely exhaust a fixture account's quota using distinct verified tokens; avoid real user accounts and never replay failed production OAuth callbacks.
4. Confirm `auth_rate_limited`, operation, and exact bucket in sanitized API logs. Record processBootId and uptime.
5. Confirm HTTP 429, AUTH_RATE_LIMITED, and the remaining Retry-After; check the UI honors at least its normal floor and any longer deadline.
6. Stop traffic to that bucket, wait beyond expiry, and perform a fresh login **without API restart**. It must succeed.
7. Capture processBootId from a second controlled cycle and confirm it is unchanged, with increasing uptime and naturally decreasing expiry before recovery.
8. Confirm a second independent user remains able to authenticate behind the same source (unless the deliberate source flood ceiling itself was exhausted).
9. After access-token expiry, exercise concurrent session reads in one Web process and verify a single backend refresh, successful rotation, and continued rejection of revoked credentials.
10. Inspect logs and browser responses for absence of emails, IPs, tokens, passwords, cookies, OAuth code/state, raw keys and HMAC identifiers. Only the safe error code/Retry-After should cross the diagnostic boundary.

No commits, pushes, deployments, production actions, limits weakened, cooldown-duration workaround, OAuth verification bypass, reset endpoint, or migration edits were performed.
