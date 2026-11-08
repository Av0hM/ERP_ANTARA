import { test, expect } from "@playwright/test";
import { backendAuthCallbacks } from "../src/lib/auth-callbacks";
import { isUsableSession } from "../src/lib/session-safety";
import type { Session } from "next-auth";

for (const condition of [
  "valid",
  "expired",
  "terminal",
  "transient",
  "missing-access",
]) {
  test(`session invariant: ${condition}`, async () => {
    const callbacks = backendAuthCallbacks("http://fixture/api");
    const session = (await callbacks.session!({
      session: {
        user: { id: "", role: "", emailVerified: null },
        expires: "2099-01-01",
      },
      token: {
        sub: "fixture",
        role: "MEMBER",
        accessToken:
          condition === "missing-access" ? undefined : "fixture-access",
        accessTokenExpires:
          Date.now() + (condition === "expired" ? -1000 : 60000),
        error:
          condition === "terminal"
            ? "RefreshAccessTokenError"
            : condition === "transient"
              ? "RefreshAccessTokenUnavailable"
              : undefined,
      },
    } as Parameters<NonNullable<typeof callbacks.session>>[0])) as Session;
    expect(isUsableSession(session)).toBe(condition === "valid");
    if (condition !== "valid") {
      expect(session.user).toBeUndefined();
      expect(session.accessToken).toBeUndefined();
    }
  });
}
