import { backendAuthCallbacks } from "../src/lib/auth-callbacks";
import { expect, test } from "@playwright/test";
import type { Account, User } from "next-auth";
import { backendSignIn } from "../src/lib/backend-sign-in";
import { validateAuthResponse } from "oauth4webapi";

const account: Account = {
  provider: "google",
  providerAccountId: "google-sub",
  type: "oidc",
  id_token: "private-id-token",
};
const user = (): User => ({
  id: "google-sub",
  name: "Google profile",
  role: "",
});

for (const status of [401, 403, 429, 500, 502, 503]) {
  test(`Google backend ${status} selects cooldown only for 429`, async () => {
    const original = globalThis.fetch;
    try {
      globalThis.fetch = async () =>
        status === 429
          ? Response.json({ code: "AUTH_RATE_LIMITED" }, { status })
          : new Response("private-error", { status });
      const actor = user();
      if (status === 429) {
        expect(
          await backendSignIn("http://localhost/api", actor, account),
        ).toBe("/login/rate-limited");
      } else {
        expect(
          await backendSignIn("http://localhost/api", actor, account),
        ).toBe(
          status < 500
            ? "/login/error?reason=account-denied"
            : "/login/error?reason=service-unavailable",
        );
      }
      expect(actor.accessToken).toBeUndefined();
    } finally {
      globalThis.fetch = original;
    }
  });
}
test("backend exchange occurs once and hands backend identity/tokens to JWT callback", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls++;
      return Response.json({
        user: {
          id: "db-id",
          name: "Backend name",
          email: "fixture@example.invalid",
          role: "ADMIN",
        },
        accessToken: "access",
        refreshToken: "refresh",
        accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
      });
    };
    const actor = user();
    expect(await backendSignIn("http://localhost/api", actor, account)).toBe(
      true,
    );
    expect(calls).toBe(1);
    expect(actor).toMatchObject({
      id: "db-id",
      role: "ADMIN",
      accessToken: "access",
      refreshToken: "refresh",
    });
  } finally {
    globalThis.fetch = original;
  }
});
test("timeout is not a cooldown redirect", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => {
      throw new DOMException("timeout", "TimeoutError");
    };
    expect(await backendSignIn("http://localhost/api", user(), account)).toBe(
      "/login/error?reason=service-unavailable",
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("missing issuer rejects at OAuth validation before the backend mapping", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls++;
      return Response.json({ code: "AUTH_RATE_LIMITED" }, { status: 429 });
    };
    const callback = async () => {
      validateAuthResponse(
        {
          issuer: "https://accounts.google.com",
          authorization_response_iss_parameter_supported: true,
        },
        { client_id: "fixture" },
        new URLSearchParams({ code: "fixture", state: "state" }),
        "state",
      );
      return backendSignIn("http://localhost/api", user(), account);
    };
    await expect(callback()).rejects.toThrow(
      'response parameter "iss" (issuer) missing',
    );
    expect(calls).toBe(0);
  } finally {
    globalThis.fetch = original;
  }
});
test("missing Google token cannot become cooldown", async () => {
  await expect(
    backendSignIn("http://localhost/api", user(), {
      ...account,
      id_token: undefined,
    }),
  ).rejects.toThrow("Google identity token is missing");
});

test("production signIn -> JWT -> session callbacks exchange once; refresh never exchanges Google again", async () => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  const callbacks = backendAuthCallbacks("http://localhost/api");
  try {
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return Response.json({
        user: {
          id: "db-id",
          email: "fixture@example.invalid",
          name: "Fixture",
          role: "MEMBER",
        },
        accessToken: "access",
        refreshToken: "refresh",
        accessTokenExpiresAt: "2099-01-01T00:00:00.000Z",
      });
    };
    const actor = user();
    expect(await callbacks.signIn!({ user: actor, account })).toBe(true);
    let token = await callbacks.jwt!({
      token: {},
      user: actor,
      account,
      trigger: "signIn",
    });
    for (let i = 0; i < 3; i++) {
      // Auth.js session reads omit user/account (the public callback type requires user).
      token = await callbacks.jwt!({ token } as Parameters<
        NonNullable<typeof callbacks.jwt>
      >[0]);
      await callbacks.session!({
        session: {
          user: { id: "", role: "", emailVerified: null },
          expires: "2099-01-01",
        },
        token,
      } as Parameters<NonNullable<typeof callbacks.session>>[0]);
    }
    token!.accessTokenExpires = 0;
    await callbacks.jwt!({ token } as Parameters<
      NonNullable<typeof callbacks.jwt>
    >[0]);
    expect(calls).toEqual([
      "http://localhost/api/auth/google-callback",
      "http://localhost/api/auth/refresh",
    ]);
  } finally {
    globalThis.fetch = original;
  }
});

test("a backend 429 cannot persist into the next OAuth attempt", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls++;
      if (calls === 1)
        return Response.json({ code: "AUTH_RATE_LIMITED" }, { status: 429 });
      return Response.json({
        user: {
          id: "db-id",
          email: "fixture@example.invalid",
          name: "Fixture",
          role: "MEMBER",
        },
        accessToken: "access",
        refreshToken: "refresh",
        accessTokenExpiresAt: "2099-01-01T00:00:00.000Z",
      });
    };
    expect(await backendSignIn("http://localhost/api", user(), account)).toBe(
      "/login/rate-limited",
    );
    expect(
      await backendSignIn("http://localhost/api", user(), {
        ...account,
        id_token: "fresh-token",
      }),
    ).toBe(true);
    expect(calls).toBe(2);
  } finally {
    globalThis.fetch = original;
  }
});

test("unmarked proxy/provider 429 is unavailable, not a login cooldown", async () => {
  const original = globalThis.fetch;
  try {
    for (const body of [
      "proxy unavailable",
      JSON.stringify({ code: "PROVIDER_LIMIT" }),
    ]) {
      globalThis.fetch = async () => new Response(body, { status: 429 });
      expect(await backendSignIn("http://localhost/api", user(), account)).toBe(
        "/login/error?reason=service-unavailable",
      );
    }
  } finally {
    globalThis.fetch = original;
  }
});

for (const marked of [true, false]) {
  test(`${marked ? "current" : "legacy"} API 429 contract selects the safe Google destination`, async () => {
    const original = globalThis.fetch;
    const now = Date.now();
    let calls = 0;
    try {
      globalThis.fetch = async () => {
        calls++;
        return Response.json(
          {
            statusCode: 429,
            ...(marked ? { code: "AUTH_RATE_LIMITED" } : {}),
            message: "Too many authentication attempts",
            error: "Too Many Requests",
          },
          { status: 429, headers: { "Retry-After": "180" } },
        );
      };
      const result = await backendSignIn(
        "http://localhost/api",
        user(),
        account,
      );
      if (marked) {
        const destination = new URL(String(result), "http://localhost");
        expect(destination.pathname).toBe("/login/rate-limited");
        expect(
          Number(destination.searchParams.get("retryAt")),
        ).toBeGreaterThanOrEqual(now + 180000);
      } else {
        // Retry-After alone must not classify a legacy/proxy 429 as a local quota.
        expect(result).toBe("/login/error?reason=service-unavailable");
      }
      expect(calls).toBe(1);
    } finally {
      globalThis.fetch = original;
    }
  });
}
