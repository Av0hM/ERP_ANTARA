import { readFileSync, existsSync } from "node:fs";
import { expect, test } from "@playwright/test";

const googleMessage =
  "The sign-in service is temporarily unavailable. Your sign-in was not completed. Please start a new attempt shortly.";
const credentialsMessage =
  "The sign-in service is unavailable. Please try again shortly.";

for (const missingPkce of [false, true]) {
  test(`production Google callback: ${missingPkce ? "missing PKCE cookie" : "backend unavailable"}`, async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (request) =>
      requests.push(new URL(request.url()).pathname),
    );
    await page.route(
      "https://accounts.google.com/o/oauth2/v2/auth**",
      async (route) => {
        const authorization = new URL(route.request().url());
        expect(authorization.searchParams.get("prompt")).toBe("select_account");
        expect(authorization.searchParams.get("code_challenge_method")).toBe(
          "S256",
        );
        const callback = new URL(
          authorization.searchParams.get("redirect_uri")!,
        );
        expect(callback.pathname).toBe("/api/auth/callback/google");
        callback.searchParams.set("code", "offline-code");
        const state = authorization.searchParams.get("state");
        if (state) callback.searchParams.set("state", state);
        if (missingPkce)
          await page
            .context()
            .clearCookies({ name: "authjs.pkce.code_verifier" });
        callback.searchParams.set("iss", "https://accounts.google.com");
        await route.fulfill({
          status: 302,
          headers: { location: callback.href },
        });
      },
    );
    await page.goto("/login?callbackUrl=%2Ftasks");
    const google = page.getByRole("button", {
      name: "Continue with Google Workspace",
    });
    await expect(google).toHaveAttribute("type", "button");
    const callbackResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/auth/callback/google",
    );
    const initiationResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/auth/signin/google",
    );
    await google.click();
    const initiation = await initiationResponse;
    expect(initiation.request().method()).toBe("POST");
    expect(
      new URLSearchParams(initiation.request().postData()!).get("callbackUrl"),
    ).toBe("/tasks");
    const response = await callbackResponse;
    const destination = missingPkce
      ? "/login/error?error=Configuration"
      : "/login/error?reason=service-unavailable";
    expect(response.status()).toBe(302);
    expect(response.headers().location).toBe(
      `http://localhost:3111${destination}`,
    );
    await expect(page).toHaveURL(`http://localhost:3111${destination}`);
    if (!missingPkce)
      await expect(
        page.getByText(googleMessage, { exact: true }),
      ).toBeVisible();
    await expect(
      page.getByText(credentialsMessage, { exact: true }),
    ).toHaveCount(0);
    expect(requests).toContain("/api/auth/signin/google");
    expect(requests).not.toContain("/api/auth/callback/credentials");
    await page.getByRole("link", { name: "Back to login" }).click();
    await expect(page).toHaveURL("http://localhost:3111/login");
    await expect(
      page.getByText(credentialsMessage, { exact: true }),
    ).toHaveCount(0);
  });
}

test("production credentials unavailable stays inline with no Google request", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) =>
    requests.push(new URL(request.url()).pathname),
  );
  await page.goto("/login?callbackUrl=%2Ftasks");
  await page.getByLabel("Email").fill("fixture@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  const callbackResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/callback/credentials",
  );
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  const response = await callbackResponse;
  expect(await response.json()).toEqual({
    url: "http://localhost:3111/api/auth/signin?error=CredentialsSignin&code=backend_unavailable",
  });
  await expect(
    page.getByText(credentialsMessage, { exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(
    "http://localhost:3111/login?callbackUrl=%2Ftasks",
  );
  expect(requests).not.toContain("/api/auth/signin/google");
});

test("query codes cannot synthesize the credentials error or redirect the error page", async ({
  page,
}) => {
  await page.goto(
    "/login?error=CredentialsSignin&code=backend_unavailable&callbackUrl=%2Flogin%2Ferror",
  );
  await expect(page.getByText(credentialsMessage, { exact: true })).toHaveCount(
    0,
  );
  await page.goto(
    "/login/error?reason=service-unavailable&callbackUrl=%2Flogin&code=backend_unavailable",
  );
  await expect(page.getByText(googleMessage, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(
    /\/login\/error\?reason=service-unavailable&callbackUrl=%2Flogin&code=backend_unavailable$/,
  );
  await expect(page.getByText(credentialsMessage, { exact: true })).toHaveCount(
    0,
  );
});

test("Google initiation clears an earlier credentials error and cannot render a returned credentials code inline", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("fixture@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(
    page.getByText(credentialsMessage, { exact: true }),
  ).toBeVisible();
  // Even an unexpected credentials-shaped URL is navigation for Google,
  // never the redirect:false result consumed by handleCredentialsSubmit.
  await page.route("**/api/auth/signin/google*", (route) =>
    route.fulfill({
      json: {
        url: "http://localhost:3111/login?error=CredentialsSignin&code=backend_unavailable",
      },
    }),
  );
  await page
    .getByRole("button", { name: "Continue with Google Workspace" })
    .click();
  await expect(page).toHaveURL(
    "http://localhost:3111/login?error=CredentialsSignin&code=backend_unavailable",
  );
  await expect(page.getByText(credentialsMessage, { exact: true })).toHaveCount(
    0,
  );
});

test("successful Google OAuth reaches dashboard with a session and exactly one backend exchange", async ({
  page,
}) => {
  const countExchanges = () =>
    existsSync("/tmp/antara-auth-route-exchanges.log")
      ? readFileSync("/tmp/antara-auth-route-exchanges.log", "utf8")
          .trim()
          .split("\n")
          .filter(Boolean).length
      : 0;
  const before = countExchanges();
  const paths: string[] = [];
  page.on("request", (request) => paths.push(new URL(request.url()).pathname));
  // The authenticated dashboard's data API is separate from the auth exchange.
  await page.route(/http:\/\/(localhost|127\.0\.0\.1):1\/api\/.*/, (route) =>
    route.fulfill({
      status: 503,
      json: { message: "Offline dashboard fixture" },
    }),
  );
  await page.route(
    "https://accounts.google.com/o/oauth2/v2/auth**",
    async (route) => {
      const authorization = new URL(route.request().url());
      const callback = new URL(authorization.searchParams.get("redirect_uri")!);
      callback.searchParams.set("code", "offline-success");
      const state = authorization.searchParams.get("state");
      if (state) callback.searchParams.set("state", state);
      callback.searchParams.set("iss", "https://accounts.google.com");
      await route.fulfill({
        status: 302,
        headers: { location: callback.href },
      });
    },
  );
  await page.goto("/login");
  const callbackResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/callback/google",
  );
  await page
    .getByRole("button", { name: "Continue with Google Workspace" })
    .click();
  const callback = await callbackResponse;
  expect(callback.status()).toBe(302);
  expect(callback.headers().location).toBe("http://localhost:3111/dashboard");
  await expect(page).toHaveURL("http://localhost:3111/dashboard");
  const session = await page.request.get("/api/auth/session");
  expect(session.status()).toBe(200);
  expect(await session.json()).toMatchObject({
    user: { id: "offline-user", role: "MEMBER" },
  });
  expect(countExchanges() - before).toBe(1);
  expect(paths).toEqual(
    expect.arrayContaining([
      "/api/auth/providers",
      "/api/auth/csrf",
      "/api/auth/signin/google",
      "/api/auth/callback/google",
    ]),
  );
  expect(paths).not.toContain("/api/auth/callback/credentials");
  expect(paths).not.toContain("/login/error");
  expect(paths).not.toContain("/login/rate-limited");
  await expect(page.getByText(credentialsMessage, { exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByText(googleMessage, { exact: true })).toHaveCount(0);
});

test("production favicon is an image and is selected by App Router metadata", async ({
  page,
}) => {
  const response = await page.request.get("/favicon.ico");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/^image\//);
  const image = await response.body();
  expect(image.length).toBeGreaterThan(100);
  expect([...image.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
  await page.goto("/login");
  await expect(
    page.locator('link[rel="icon"][href^="/favicon.ico"]'),
  ).toHaveCount(1);
});

test("auth icons do not render literal svg text", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("fixture@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(
    page.getByText(credentialsMessage, { exact: true }),
  ).toBeVisible();
  await expect(page.locator("svg.lucide-triangle-alert")).toHaveCount(1);
  expect(await page.locator("body").innerText()).not.toMatch(/\bsvg\b/i);
  await page.goto("/login/error?reason=service-unavailable");
  await expect(page.getByText(googleMessage, { exact: true })).toBeVisible();
  expect(await page.locator("body").innerText()).not.toMatch(/\bsvg\b/i);
});
