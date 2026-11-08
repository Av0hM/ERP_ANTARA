# Google versus credentials failure routing

Audited HEAD: `2afddde567c87e4b3f721a712d32a36984a0f35c`, with the preceding uncommitted contract tests/docs retained. Installed Next.js 15.5.27 and next-auth 5.0.0-beta.32. No production access.

## Finding

No Google-to-credentials error chain was reproduced or found in source. Matching API/Web versions do not establish the cause of the reported exact wording. The current Google handler cannot set that sentence. Do not claim an unobserved production route sequence.

## Verified production-build sequences

All paths below are relative to the application origin (test origin `http://localhost:3111`).

1. Google button (`type="button"`, passed through the Button wrapper) calls `signIn("google", { callbackUrl }, { prompt: "select_account" })` with default `redirect: true`. Auth.js obtains providers/CSRF, POSTs `/api/auth/signin/google?prompt=select_account`, and receives JSON `{url: <Google authorization URL>}`. The browser navigates to that URL. The provider returns to GET `/api/auth/callback/google?code=…` with applicable OAuth response parameters. The installed OAuth handler validates the callback and exchanges the code before invoking `callbacks.signIn` → `backendSignIn` → backend POST `/api/auth/google-callback`.
2. Backend 503 → `BackendAuthError("backend_unavailable")` → `backendSignIn` returns `/login/error?reason=service-unavailable`. Auth.js `handleAuthorized` passes this through its default redirect callback, which makes it an absolute same-origin URL. The OAuth callback returns HTTP **302** to that exact URL, before JWT/session creation. The browser ends at `/login/error?reason=service-unavailable`.
3. `AuthFailurePage` renders `authFailureMessage`: **The sign-in service is temporarily unavailable. Your sign-in was not completed. Please start a new attempt shortly.** It contains a manual Back to login link, not an automatic redirect. Following that link ends at clean `/login` with no credentials message.
4. Missing PKCE cookie throws `InvalidCheck` before backend sign-in. In this installed Auth.js version it is normalized to the public `Configuration` label. Callback HTTP **302** ends at `/login/error?error=Configuration`, displaying **Sign-in could not be completed. Start a new attempt from the login page. If this continues, contact your administrator.** It is not normalized into CredentialsSignin or backend_unavailable.
5. Credentials form submit calls `signIn("credentials", { redirect: false, redirectTo: callbackUrl, ... })`, POSTing `/api/auth/callback/credentials`. Backend 503 → `BackendSignInError("backend_unavailable")`, a CredentialsSignin subclass created only inside credentials authorize. Auth.js returns JSON `{ "url": "http://localhost:3111/api/auth/signin?error=CredentialsSignin&code=backend_unavailable" }`. **The browser does not navigate to that URL.** The client parses its error/code, and `handleCredentialsSubmit` sets inline React state. Starting at `/login?callbackUrl=%2Ftasks`, the final URL remains exactly `/login?callbackUrl=%2Ftasks`. `LoginForm` renders **The sign-in service is unavailable. Please try again shortly.**

## Other branches and routing boundaries

- Marked local 429 returns `/login/rate-limited` plus `?retryAt=<absolute milliseconds>` when supplied; 401/403 returns `/login/error?reason=account-denied`. The same Auth.js string-return redirect mechanism applies. Existing contract helper tests cover these; the new production suite targets unavailable and OAuth-check failure.
- A non-AuthError thrown by the signIn callback is wrapped as AccessDenied, yielding `/login/error?error=AccessDenied`. Generic internal errors become Configuration. Only a CredentialsSignin instance adds `code`; `backendSignIn` never constructs that class.
- A Google initiation fetch exception sets the separate inline sentence **Google sign-in could not be started. Check your connection and try again.** It does not set backend_unavailable.
- `safeLoginDestination` allowlists internal destinations, defaulting to `/dashboard`. Auth.js stores a validated callback URL in its callback cookie, but a string returned by signIn exits the OAuth callback before its normal successful callbackUrl redirect. The production test uses `/tasks` and proves it cannot override the failure destination.
- `/login` reads callbackUrl and session-expired reason; it does not consume error/code into form state. Injecting `error=CredentialsSignin&code=backend_unavailable` cannot produce the sentence. `/login/error` consumes reason/error, ignores callbackUrl/code, and never mounts LoginForm.
- Middleware returns NextResponse.next() for both login routes; only `/`, `/en`, `/hi` use locale routing. AppShell's unauthenticated redirect to `/login` and expired-session redirect to `/login?reason=session-expired` apply to `(platform)`, not `(auth)`. Neither writes LoginForm error state.
- Google initiation clears prior inline error state. Even an artificially returned Google initiation URL carrying credentials error parameters navigates to a clean LoginForm; it is not parsed as a redirect:false result. A dedicated production browser regression proves this.

## Reproduction and limits

New files: `apps/web/playwright.auth-production.config.ts`, `apps/web/tests/auth-route-production.spec.ts`, and `apps/web/tests/fixtures/auth-route-fetch.cjs`.

Build the production application with local test environment, then run:

```bash
NEXTAUTH_SECRET=offline-production-route-test-secret \
NEXTAUTH_URL=http://localhost:3111 AUTH_URL=http://localhost:3111 \
GOOGLE_CLIENT_ID=offline-client GOOGLE_CLIENT_SECRET=offline-secret \
API_URL=https://auth-backend.invalid/api NEXT_PUBLIC_API_URL=http://localhost:1/api \
NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$PWD/apps/web/tests/fixtures/auth-fonts.cjs" \
npm run build --workspace @antara/web

cd apps/web
npx playwright test --config playwright.auth-production.config.ts
```

The config starts `next start`, never dev mode. A test-only Node preload intercepts external transport with offline discovery, token, signing-key and backend fixtures; the browser intercepts the provider authorization page. It supplies a signed fixture ID token and requires a PKCE verifier. Application callbacks, OAuth checks, session handling and routing are unchanged. This is a production-build integration test with simulated Google/backend transports, not a live Google end-to-end test. Do not load the fixture in deployment.

Use one consistent local origin: an initial run mixing 127.0.0.1 and the server's localhost redirect origin lost the PKCE cookie and correctly failed OAuth. Even that failure rendered Configuration on the error page, never the credentials sentence. Production origin correctness remains an operator concern; this local fixture issue is not evidence of production misconfiguration.

Validation: production build passed; Web typecheck passed; final browser suite has five tests covering Google unavailable, missing PKCE, independent credentials unavailable, query handling/error-page persistence, and prior credentials error clearing. No auth runtime changes, rate-limit changes, security bypass, commit, push, or deployment.

The missing production evidence is a sanitized browser navigation/request sequence showing whether POST `/api/auth/callback/credentials` actually occurred. Capture paths, statuses, and safe error labels only, never OAuth codes/state, tokens, cookies, or full callback URLs. Without that evidence, attributing this exact sentence to a Google callback would be speculation.

## Stabilization follow-up

The production configuration now also runs every existing auth suite. The later [stabilization report](auth-production-stabilization.md) records 84 passing tests, including eight production routing/favicon/icon cases. The original five routing cases remain; new cases cover successful Google login with one backend exchange and an authenticated session, favicon delivery, and absence of literal svg text. The synthetic provider accepts a separate success fixture code; no real HAR data is used.
