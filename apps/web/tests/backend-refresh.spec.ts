import { test, expect } from "@playwright/test";
import { refreshAccessToken } from "../src/lib/backend-refresh";

const payload = {
  user: {
    id: "db-id",
    name: "Fixture",
    email: "fixture@example.invalid",
    role: "MEMBER",
  },
  accessToken: "new-access",
  refreshToken: "new-refresh",
  accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
};
test("parallel refreshes share one rotation and merge each caller's own token", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  let release!: (value: Response) => void;
  try {
    globalThis.fetch = () => {
      calls++;
      return new Promise((resolve) => {
        release = resolve;
      });
    };
    const a = refreshAccessToken("http://fixture/api", {
      refreshToken: "same",
      marker: "a",
    });
    const b = refreshAccessToken("http://fixture/api", {
      refreshToken: "same",
      marker: "b",
    });
    expect(calls).toBe(1);
    release(Response.json(payload));
    const [first, second] = await Promise.all([a, b]);
    expect(first).toMatchObject({
      marker: "a",
      refreshToken: "new-refresh",
      error: undefined,
    });
    expect(second).toMatchObject({
      marker: "b",
      refreshToken: "new-refresh",
      error: undefined,
    });
    globalThis.fetch = async () => {
      calls++;
      return new Response(null, { status: 401 });
    };
    expect(
      await refreshAccessToken("http://fixture/api", { refreshToken: "same" }),
    ).toMatchObject({ error: "RefreshAccessTokenError" });
    expect(calls).toBe(2); // No completed-success replay grace.
  } finally {
    globalThis.fetch = original;
  }
});
for (const status of [401, 403, 429, 503]) {
  test(`parallel rejected refresh (${status}) fails closed and removes in-flight state`, async () => {
    const original = globalThis.fetch;
    let calls = 0;
    try {
      globalThis.fetch = async () => {
        calls++;
        return new Response(null, { status });
      };
      const results = await Promise.all(
        [1, 2].map(() =>
          refreshAccessToken("http://fixture/api", {
            refreshToken: "invalid-or-revoked",
          }),
        ),
      );
      expect(calls).toBe(1);
      for (const token of results)
        expect(token.error).toBe("RefreshAccessTokenError");
      await refreshAccessToken("http://fixture/api", {
        refreshToken: "invalid-or-revoked",
      });
      expect(calls).toBe(2);
    } finally {
      globalThis.fetch = original;
    }
  });
}
test("different refresh credentials do not share state", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls++;
      return Response.json(payload);
    };
    await Promise.all(
      ["one", "two"].map((refreshToken) =>
        refreshAccessToken("http://fixture/api", { refreshToken }),
      ),
    );
    expect(calls).toBe(2);
  } finally {
    globalThis.fetch = original;
  }
});
