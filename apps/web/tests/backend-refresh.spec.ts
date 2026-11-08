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
        expect(token.error).toBe(
          status === 401 || status === 403
            ? "RefreshAccessTokenError"
            : "RefreshAccessTokenUnavailable",
        );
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

test("terminal errors never retry; transient errors strip access but preserve credential with backoff", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls++;
      return new Response(null, { status: 503 });
    };
    const transient = await refreshAccessToken("http://fixture/api", {
      refreshToken: "transient",
      accessToken: "expired",
    });
    expect(transient.accessToken).toBeUndefined();
    expect(transient.refreshToken).toBe("transient");
    expect(transient.error).toBe("RefreshAccessTokenUnavailable");
    await refreshAccessToken("http://fixture/api", transient);
    expect(calls).toBe(1);
    globalThis.fetch = async () => {
      calls++;
      return new Response(null, { status: 401 });
    };
    const terminal = await refreshAccessToken("http://fixture/api", {
      refreshToken: "invalid",
      accessToken: "expired",
    });
    expect(terminal.accessToken).toBeUndefined();
    expect(terminal.refreshToken).toBeUndefined();
    await refreshAccessToken("http://fixture/api", terminal);
    expect(calls).toBe(2);
  } finally {
    globalThis.fetch = original;
  }
});

for (const failure of ["network", "timeout", "malformed"]) {
  test(`${failure} refresh is transient and cannot expose an old access token`, async () => {
    const original = globalThis.fetch;
    try {
      globalThis.fetch = async () => {
        if (failure === "malformed") return Response.json({});
        throw failure === "timeout"
          ? new DOMException("fixture", "TimeoutError")
          : new TypeError("fixture network");
      };
      const result = await refreshAccessToken("http://fixture/api", {
        refreshToken: failure,
        accessToken: "expired",
      });
      expect(result.error).toBe("RefreshAccessTokenUnavailable");
      expect(result.accessToken).toBeUndefined();
      expect(result.refreshToken).toBe(failure);
    } finally {
      globalThis.fetch = original;
    }
  });
}

test("refresh diagnostics never contain caller identifiers or credentials", async () => {
  const original = globalThis.fetch;
  const originalInfo = console.info;
  const entries: unknown[] = [];
  try {
    console.info = (entry) => {
      entries.push(entry);
    };
    globalThis.fetch = async () => new Response(null, { status: 401 });
    await refreshAccessToken("http://fixture/api", {
      refreshToken: "private-refresh",
      accessToken: "private-access",
      email: "private-email",
    });
    expect(entries).toHaveLength(2);
    expect(JSON.stringify(entries)).not.toContain("private");
    expect(entries[1]).toMatchObject({
      event: "auth_refresh_failed_terminal",
      failureClass: "invalid_session",
      singleFlightJoined: false,
      processBootId: expect.any(String),
      releaseSha: expect.any(String),
      processUptimeSeconds: expect.any(Number),
    });
  } finally {
    globalThis.fetch = original;
    console.info = originalInfo;
  }
});
