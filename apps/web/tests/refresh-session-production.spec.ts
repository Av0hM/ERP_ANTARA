import { test, expect } from "@playwright/test";
import { encode, decode } from "next-auth/jwt";

const secret = "offline-production-route-test-secret";
const salt = "authjs.session-token";
const fixture = "http://127.0.0.1:4112";
const oldToken = {
  sub: "offline-user",
  email: "fixture@example.invalid",
  name: "Fixture",
  role: "MEMBER",
  accessToken: "offline-expired-access",
  accessTokenExpires: Date.now() - 5 * 3600000,
  refreshToken: "offline-rotating-old",
};
const cookie = () => encode({ secret, salt, token: oldToken });
const sessionRequest = (value: string, port = 3111) =>
  fetch(`http://localhost:${port}/api/auth/session`, {
    headers: { cookie: `${salt}=${value}` },
  });
const stats = async () => (await fetch(`${fixture}/stats`)).json();
const reset = async (mode: string) => {
  await fetch(`${fixture}/reset?mode=${mode}`);
};
const release = async () => {
  await fetch(`${fixture}/release`);
};
async function persisted(response: Response) {
  const header = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${salt}=`))!;
  return decode({
    secret,
    salt,
    token: header.split(";")[0].slice(salt.length + 1),
  });
}

for (const count of [2, 5, 10]) {
  test(`${count} actual concurrent session routes share one rotation`, async () => {
    await reset("success");
    const value = await cookie();
    const requests = Array.from({ length: count }, () => sessionRequest(value));
    await expect.poll(async () => (await stats()).calls).toBe(1);
    // Hold the backend response so all launched HTTP callers overlap the flight.
    await new Promise((resolve) => setTimeout(resolve, 250));
    await release();
    const responses = await Promise.all(requests);
    const credentials = [];
    for (const response of responses) {
      expect(response.status).toBe(200);
      const session = await response.json();
      expect(session.error).toBeUndefined();
      expect(session.user.id).toBe("offline-user");
      expect(session.accessToken).toBe("offline-rotated-access");
      const token = await persisted(response);
      credentials.push([token?.accessToken, token?.refreshToken]);
    }
    expect(credentials).toEqual(
      Array.from({ length: count }, () => [
        "offline-rotated-access",
        "offline-rotated-refresh",
      ]),
    );
    expect((await stats()).calls).toBe(1);
  });
}

test("two Web processes can race the same credential: one winner, one safely invalid session", async () => {
  await reset("success");
  const value = await cookie();
  const requests = [sessionRequest(value), sessionRequest(value, 3112)];
  await expect.poll(async () => (await stats()).calls).toBe(2);
  await release();
  const sessions = await Promise.all(
    (await Promise.all(requests)).map((response) => response.json()),
  );
  expect(
    sessions.filter(
      (session) => session.accessToken === "offline-rotated-access",
    ),
  ).toHaveLength(1);
  const loser = sessions.find(
    (session) => session.error === "RefreshAccessTokenError",
  );
  expect(loser).toBeDefined();
  expect(loser.user).toBeUndefined();
  expect(loser.accessToken).toBeUndefined();
});

test("late old-cookie snapshot after a completed flight fails safely", async () => {
  await reset("success");
  const value = await cookie();
  const first = sessionRequest(value);
  await expect.poll(async () => (await stats()).calls).toBe(1);
  await release();
  expect((await (await first).json()).error).toBeUndefined();
  const late = sessionRequest(value);
  await expect.poll(async () => (await stats()).calls).toBe(2);
  await release();
  expect(await (await late).json()).toMatchObject({
    error: "RefreshAccessTokenError",
  });
});

for (const start of ["/login", "/dashboard"]) {
  test(`terminal refresh from ${start} redirects once without protected API calls`, async ({
    page,
  }) => {
    await reset("terminal");
    await page.context().addCookies([
      {
        name: salt,
        value: await cookie(),
        domain: "localhost",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const requests: string[] = [];
    page.on("request", (req) => requests.push(req.url()));
    await page.goto(start);
    await expect(page).toHaveURL(
      "http://localhost:3111/login?reason=session-expired",
    );
    await expect(
      page.getByText("Your session has expired.", { exact: true }),
    ).toBeVisible();
    expect(
      requests.filter((url) => url.includes("/api/auth/signout")),
    ).toHaveLength(1);
    expect(requests.filter((url) => url.includes(":1/api/"))).toHaveLength(0);
    if (start === "/login")
      expect(
        requests.some((url) => new URL(url).pathname === "/dashboard"),
      ).toBe(false);
    expect(
      await (await page.request.get("/api/auth/session")).json(),
    ).toBeNull();
  });
}

test("transient failure hides protected content and retains session without logout/retry storm", async ({
  page,
}) => {
  await reset("transient");
  const value = await cookie();
  const response = await sessionRequest(value);
  const session = await response.json();
  expect(session.error).toBe("RefreshAccessTokenUnavailable");
  expect(session.user).toBeUndefined();
  expect(session.accessToken).toBeUndefined();
  const token = await persisted(response);
  expect(token?.refreshToken).toBe("offline-rotating-old");
  const updated = await encode({ secret, salt, token: token! });
  await page.context().addCookies([
    {
      name: salt,
      value: updated,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));
  await page.goto("/dashboard");
  await expect(
    page.getByText(/your session has not been signed out/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry session check" }).click();
  expect((await stats()).calls).toBe(1);
  expect(
    requests.some(
      (url) => url.includes("/api/auth/signout") || url.includes(":1/api/"),
    ),
  ).toBe(false);
  // Expire only the encrypted retry deadline in a synthetic cookie; backend can now recover.
  await reset("success");
  const recovered = sessionRequest(
    await encode({
      secret,
      salt,
      token: { ...token, refreshRetryAt: Date.now() - 1 },
    }),
  );
  await expect.poll(async () => (await stats()).calls).toBe(1);
  await release();
  expect((await (await recovered).json()).error).toBeUndefined();
});

test("different encrypted snapshots still join when the backend credential matches", async () => {
  await reset("success");
  const firstCookie = await cookie();
  const secondCookie = await cookie();
  expect(firstCookie).not.toBe(secondCookie);
  const requests = [sessionRequest(firstCookie), sessionRequest(secondCookie)];
  await expect.poll(async () => (await stats()).calls).toBe(1);
  await new Promise((resolve) => setTimeout(resolve, 250));
  await release();
  for (const response of await Promise.all(requests))
    expect((await response.json()).error).toBeUndefined();
  expect((await stats()).calls).toBe(1);
});

test("browser abort does not undo backend rotation; a later stale cookie fails safely", async () => {
  await reset("success");
  const value = await cookie();
  const abort = new AbortController();
  const abandoned = fetch("http://localhost:3111/api/auth/session", {
    headers: { cookie: `${salt}=${value}` },
    signal: abort.signal,
  }).catch(() => undefined);
  await expect.poll(async () => (await stats()).consumed).toBe(true);
  abort.abort();
  await abandoned;
  await release();
  // Wait for the Web's independent backend request to settle and remove its flight.
  await new Promise((resolve) => setTimeout(resolve, 250));
  const late = sessionRequest(value);
  await expect.poll(async () => (await stats()).calls).toBe(2);
  await release();
  const result = await (await late).json();
  expect(result.error).toBe("RefreshAccessTokenError");
  expect(result.accessToken).toBeUndefined();
  expect(result.user).toBeUndefined();
});

test("repeated protected 401 events cause one signout", async ({ page }) => {
  await reset("terminal");
  const value = await encode({
    secret,
    salt,
    token: { ...oldToken, accessTokenExpires: Date.now() + 60000 },
  });
  await page.context().addCookies([
    {
      name: salt,
      value,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.route(/http:\/\/(localhost|127\.0\.0\.1):1\/api\/.*/, (route) =>
    route.fulfill({ status: 503, json: { message: "Offline fixture" } }),
  );
  let signouts = 0;
  page.on("request", (req) => {
    if (new URL(req.url()).pathname === "/api/auth/signout") signouts++;
  });
  await page.goto("/dashboard");
  await expect(
    page.getByText(
      "Unable to verify your current access. Protected content is hidden.",
    ),
  ).toBeVisible();
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++)
      window.dispatchEvent(
        new CustomEvent("antara:access-changed", { detail: 401 }),
      );
  });
  await expect(page).toHaveURL(
    "http://localhost:3111/login?reason=session-expired",
  );
  expect(signouts).toBe(1);
});
