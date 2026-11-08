# Refresh session safety and concurrency investigation

## Classification

- **HAR stale-session bug: PROVEN.** The supplied sanitized observations show a session with a refresh error and expired backend access token reaching a protected request. The pre-fix source permits exactly that state.
- **Underlying production refresh failure cause: UNPROVEN.** The HAR does not include the server-to-server refresh outcome, process identity or transaction timing. Two requests 25 ms apart do not prove their backend operations overlapped.
- **Concurrent refresh race: PROVEN locally across independent Web processes.** Also reproduced for a later old-cookie snapshot after a completed same-process flight. Overlapping calls within one route process did not race: 2/5/10 callers joined one operation.
- **Process-local single-flight limitation: PRESENT.** No distributed lock, shared result cache or replay grace was introduced.

No production access or raw HAR ingestion. Fresh Google sign-in created a replacement session; it was not recovery of the old session. The historical Google rate-limit cause remains separately unproven.

## Exact pre-fix failure path

1. Auth.js decrypts the request's JWT session cookie and invokes `callbacks.jwt` without a user.
2. If accessTokenExpires is within 30 seconds of expiry, `refreshAccessToken` posts the backend refresh credential to `/auth/refresh`.
3. Previously **all** failures—401/403, 429, 5xx, transport timeout/network rejection, malformed success response, missing credential and coordination capacity—returned `{ ...oldToken, error: "RefreshAccessTokenError" }`. This retained the old expired access token.
4. The session callback copied user fields and accessToken regardless of error or expiry. Auth.js re-encrypted the returned JWT into its session cookie; a non-null session object caused client `useSession` status to be authenticated even on error.
5. LoginForm redirected authenticated status to callbackUrl without checking the backend token/error. AppShell enabled its ui-context query from authenticated status plus token presence. Its separate effect initiated logout only afterward. The query could race that effect and send the expired access token.
6. A backend 401 could trigger a second logout path. The old code had no immediate ref-based signout deduplication.

That source mechanism explains stale exposure and the dashboard hop. It does not establish why the first refresh failed in production.

## Rotation and concurrency audit

`SessionService.refresh` validates the opaque 64-hex credential, hashes it, finds its owning account, locks the User row with `FOR UPDATE`, then re-reads the Session by the old hash **after acquiring the lock**. It rejects missing, expired, revoked, inactive, deleted, or otherwise ineligible accounts/sessions with 401. `issue` replaces refreshTokenHash and expiry on the same session row inside the transaction and signs a new 15-minute access JWT. The refresh lifetime is extended to seven days.

The API does not specify an isolation override. The isolated PostgreSQL fixture reports **read committed**. Under that isolation, a waiting second transaction sees the winner's replaced hash on its post-lock read and fails. The real DB test proves exactly one winner, one loser, the winner's hash stored, revokedAt still null, and the winner's access token accepted. The loser does not revoke the winner. Existing invalid/revoked/expired/inactive-account tests remain passing.

There is no refresh replay grace or idempotency record. Neither the Web refresh fetch nor the API transaction is bound to browser disconnect cancellation. A committed rotation cannot be undone by a disconnected client. The production Web abort test proves a browser can lose its cookie update while backend rotation still completes; the next old-cookie request is rejected.

### Promise-map scope

- Module-local map in `backend-refresh.ts`, shared by session route invocations in the same loaded Web server module/context. Cap: 1000 in-flight entries.
- Key: SHA-256 of `[apiUrl, backendRefreshCredential]`; raw credentials are not map keys.
- All refreshes from the current Auth.js JWT callback use the helper. Valid unexpired tokens skip refresh; stored terminal errors skip retries; transient errors respect a persisted retry deadline.
- Different encrypted Auth.js cookies do not prevent joining when their decoded backend credential is identical; a production-route regression verifies this.
- All joiners await the same payload and receive identical new backend credentials, merged into their own JWT copies. Auth.js ciphertext/IV/JTI may differ for each response; that is not different backend rotation.
- Entries are deleted in `finally` on success or failure, before later non-overlapping calls. No completed-success cache exists.
- A later request decoded from an old cookie can therefore issue a new refresh and fail, even in the same process. The test reproduces this explicitly.
- Two independent production Web processes share no map. The test starts two Next processes with the same Auth.js secret and a shared atomic rotating backend fixture. Both call refresh; one wins, one fails safely. Separate Render replicas, serverless/request-isolated contexts, or independently loaded module contexts can defeat this map. Live topology remains operator-unverified.

Distributed locking alone would not recover a credential already rotated before a delayed request arrives: the waiter also needs a secure way to obtain the rotated result. A bounded result/idempotency mechanism could help availability but also gives an attacker holding a stolen old credential a window to obtain the new one. This needs explicit binding, retention and theft/replay analysis. No such security tradeoff was silently introduced. Single-process deployment reduces the cross-process race but does not eliminate late-cookie or lost-response cases.

## Fix and failure contract

No API runtime or rotation change is needed for this fix. The existing endpoint's 401 denotes an invalid/ineligible session; there is no upstream OAuth call during refresh. Web treats 401/403 as terminal denial. All other non-success statuses, network/timeout failures, malformed response or nonfuture returned expiry are transient/unavailable. A proxy could independently deny a request with 401/403; that cannot be distinguished from endpoint denial without a stricter future contract and remains a deployment boundary.

- **Terminal:** set RefreshAccessTokenError, remove backend access/refresh credentials from the returned JWT, and do not retry this stored terminal error.
- **Transient:** set RefreshAccessTokenUnavailable, remove accessToken, retain refreshToken only in the encrypted HttpOnly Auth.js JWT, and set refreshRetryAt to at least 30 seconds, honoring longer valid Retry-After. No immediate retry loop. Subsequent session checks after the deadline can try again. A lost successful rotation may still lead to terminal denial on that later attempt; rotation security is preserved.
- **Successful:** validate payload and future expiry; update both backend credentials and clear error/retry deadline before Auth.js persists the new JWT cookie.
- **Session invariant:** user/accessToken are exposed only with a subject, nonexpired backend expiry metadata, access token, and no refresh error. Error responses contain only the safe error/deadline envelope—no user or backend access token. Backend signature/session validation remains authoritative; this is not client-side token verification.
- **Client invariant:** a SessionSafetyBoundary outside application children hides unusable sessions before protected components/hooks can mount, cancels queries and clears protected query data. Terminal failure shares one signout promise across remounts in that browser context, then replaces the URL with `/login?reason=session-expired`. Transient failure retains the cookie and shows explicit retry UI. An expiry timer rechecks a currently displayed session; update transport failures keep content hidden.
- LoginForm now requires `isUsableSession`, not status alone, before redirecting. AppShell independently requires the same invariant before querying/rendering and uses a ref to deduplicate repeated 401-triggered signout calls. Cross-tab signout deduplication is not claimed.
- Previously persisted RefreshAccessTokenError cookies lack enough information to reclassify the old failure. They are safely treated as terminal and require a fresh sign-in.

No automatic Google login, unlimited retry, refresh reuse, rate-limit change or OAuth weakening.

## Sanitized observability

Web logs auth_refresh_started, auth_refresh_joined, auth_refresh_succeeded, auth_refresh_failed_terminal and auth_refresh_failed_transient. Metadata includes outcome, controlled failureClass, processBootId, processUptimeSeconds, normalized releaseSha and singleFlightJoined. The server module generates its boot identifier once; release metadata prefers RELEASE_SHA, then RENDER_GIT_COMMIT, otherwise unknown. No raw backend error/body, user, credential, cookie or limiter key is logged.

Join logs are limited to one per flight rather than one per waiter; one start and one completion log per backend operation. Persisted terminal/backoff short-circuits do not repeatedly log or call the API. Diagnostics tests assert controlled fields and absence of synthetic private values.

## Validation

Final results (do not add earlier partial runs to these counts):

| Command                                                                                                                                                                                                                                                                                                                   | Result                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run test:auth --workspace @antara/api`                                                                                                                                                                                                                                                                               | 6 suites, 55 tests passed                                                                                                                                    |
| `AUTH_TEST_DATABASE_URL=postgresql://sammo@127.0.0.1:55451/antara_phase2_test_refresh npm run test:auth:integration --workspace @antara/api`                                                                                                                                                                              | 1 suite, 58 tests passed against isolated local PostgreSQL, including actual rotation/revocation/inactive-account behavior                                   |
| `npm run test --workspace @antara/api -- --runTestsByPath src/modules/auth/identity-throttle.storage.spec.ts src/modules/auth/identity-throttle.guard.spec.ts src/modules/auth/identity-throttle.http.spec.ts src/modules/auth/identity-throttle.realtime.spec.ts src/common/middleware/rate-limiting.middleware.spec.ts` | 5 suites, 49 tests passed, including controlled-time expiry, real short-TTL storage and HTTP limiter behavior                                                |
| `npm run lint --workspace @antara/api`                                                                                                                                                                                                                                                                                    | Passed                                                                                                                                                       |
| `npm run build --workspace @antara/api`                                                                                                                                                                                                                                                                                   | Passed                                                                                                                                                       |
| `npm run lint --workspace @antara/web`                                                                                                                                                                                                                                                                                    | Passed                                                                                                                                                       |
| `npm run build --workspace @antara/web`                                                                                                                                                                                                                                                                                   | Passed with offline fixture environment below                                                                                                                |
| `npx playwright test --config playwright.auth-production.config.ts` from apps/web                                                                                                                                                                                                                                         | 105 passed against production builds; includes existing Google/cooldown/contract tests, helper invariants, and 11 actual refresh session-route/browser cases |

The first DB setup attempt referenced a previous local database name that no longer existed. A dedicated local test database was created; no safety restriction or assertion was weakened. The suite creates/removes isolated schemas. No production DB was used.

Production build command from repository root:

```bash
NEXTAUTH_SECRET=offline-production-route-test-secret \
NEXTAUTH_URL=http://localhost:3111 AUTH_URL=http://localhost:3111 \
GOOGLE_CLIENT_ID=offline-client GOOGLE_CLIENT_SECRET=offline-secret \
API_URL=https://auth-backend.invalid/api NEXT_PUBLIC_API_URL=http://localhost:1/api \
NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$PWD/apps/web/tests/fixtures/auth-fonts.cjs" \
npm run build --workspace @antara/web
```

The production harness uses ports 3111/3112 for separate Next processes and 4112 for a local atomic rotating backend fixture. No real Google/API traffic. The 2/5/10-request tests hold the backend response until concurrent requests overlap, compare persisted credentials in synthetic cookies, and assert one operation. Other cases cover separate processes, late cookies, encrypted snapshots, browser abort, terminal login/protected route handling, transient recovery and repeated 401 logout deduplication. No actual HAR data is used.

Scoped Prettier and `git diff --check` passed. The three-minute limiter longevity test was already run in the preceding stabilization task; it was not rerun or counted here.

## Exact files changed for this refresh investigation

Previous stabilization changes remain untouched except where this list explicitly extends shared test configuration/fixtures.

Web runtime:

- `apps/web/src/lib/backend-refresh.ts`
- `apps/web/src/lib/auth-callbacks.ts`
- `apps/web/src/lib/refresh-diagnostics.ts` (new)
- `apps/web/src/lib/session-safety.ts` (new)
- `apps/web/src/types/next-auth.d.ts`
- `apps/web/src/components/providers/session-safety-boundary.tsx` (new)
- `apps/web/src/components/providers/app-providers.tsx`
- `apps/web/src/components/auth/login-form.tsx`
- `apps/web/src/components/auth/invite-accept-form.tsx` (optional-user guard)
- `apps/web/src/components/layout/app-shell.tsx`

Tests/configuration:

- `apps/api/src/modules/auth/auth.integration.spec.ts`
- `apps/web/tests/backend-refresh.spec.ts`
- `apps/web/tests/session-safety.spec.ts` (new)
- `apps/web/tests/refresh-session-production.spec.ts` (new)
- `apps/web/tests/fixtures/auth-route-fetch.cjs`
- `apps/web/tests/fixtures/rotating-refresh-server.cjs` (new)
- `apps/web/playwright.auth.config.ts`
- `apps/web/playwright.auth-production.config.ts`

Documentation: `docs/investigations/refresh-session-safety.md` (new).

## Deployment and remaining risks

The refresh fix itself requires **Web redeployment only**. No new required environment variable, dependency, Redis, worker, database migration or API runtime change. If shipping the accumulated stabilization patch, follow its API-first → verify API → Web order because it includes prior API release-metadata changes and the strict 429 contract. Nothing was deployed here.

Verify the deployed release, terminal/transient distinction, single deterministic expired-session transition, absence of protected requests before recovery, and sanitized refresh logs. Test rotation/rate limits in a controlled environment, not on real users. Fresh Google login should remain one backend exchange.

Remaining risks: multi-process and late-cookie rotations, response loss after commit, unverified live process topology/proxy behavior, and lack of actual failing backend refresh outcome. This patch fixes stale-session exposure independently of those causes; it does not promise seamless recovery of a lost rotating credential or claim the production refresh cause is proven.
