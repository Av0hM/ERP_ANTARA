import { createHash } from "node:crypto";
import type { JWT } from "next-auth/jwt";
import { authResponse, backendRetryAt } from "./backend-auth";
import { refreshDiagnostic } from "./refresh-diagnostics";
import type { z } from "zod";

type Payload = z.infer<typeof authResponse>;
class RefreshFailure extends Error {
  constructor(
    readonly terminal: boolean,
    readonly failureClass: string,
    readonly retryAt = Date.now() + 30000,
  ) {
    super(failureClass);
  }
}
// In-flight only; no completed-success replay cache or cross-process guarantee.
const flights = new Map<
  string,
  { promise: Promise<Payload>; joined: boolean }
>();
const maxFlights = 1000;
export async function refreshAccessToken(
  apiUrl: string,
  token: JWT,
): Promise<JWT> {
  if (token.error === "RefreshAccessTokenError") return token;
  if (
    token.error === "RefreshAccessTokenUnavailable" &&
    typeof token.refreshRetryAt === "number" &&
    Date.now() < token.refreshRetryAt
  )
    return token;
  if (typeof token.refreshToken !== "string" || !token.refreshToken)
    return {
      ...token,
      accessToken: undefined,
      refreshToken: undefined,
      error: "RefreshAccessTokenError",
    };
  const credential = token.refreshToken;
  const key = createHash("sha256")
    .update(JSON.stringify([apiUrl, credential]))
    .digest("hex");
  try {
    let flight = flights.get(key);
    if (!flight) {
      if (flights.size >= maxFlights)
        throw new RefreshFailure(false, "capacity");
      refreshDiagnostic("auth_refresh_started", "started", undefined, false);
      flight = {
        joined: false,
        promise: (async () => {
          try {
            const response = await fetch(`${apiUrl}/auth/refresh`, {
              method: "POST",
              signal: AbortSignal.timeout(10000),
              cache: "no-store",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ refreshToken: credential }),
            });
            // This API returns 401 for invalid/expired/revoked/inactive sessions.
            if (response.status === 401 || response.status === 403)
              throw new RefreshFailure(true, "invalid_session");
            if (!response.ok)
              throw new RefreshFailure(
                false,
                response.status === 429 ? "throttled" : "backend_unavailable",
                Math.max(
                  Date.now() + 30000,
                  backendRetryAt(response.headers.get("Retry-After")) ?? 0,
                ),
              );
            const payload = authResponse.parse(await response.json());
            if (Date.parse(payload.accessTokenExpiresAt) <= Date.now())
              throw new RefreshFailure(false, "invalid_response");
            refreshDiagnostic(
              "auth_refresh_succeeded",
              "succeeded",
              undefined,
              false,
            );
            return payload;
          } catch (error) {
            const failure =
              error instanceof RefreshFailure
                ? error
                : new RefreshFailure(false, "transport_or_response");
            refreshDiagnostic(
              failure.terminal
                ? "auth_refresh_failed_terminal"
                : "auth_refresh_failed_transient",
              "failed",
              failure.failureClass,
              false,
            );
            throw failure;
          }
        })().finally(() => {
          flights.delete(key);
        }),
      };
      flights.set(key, flight);
    } else if (!flight.joined) {
      flight.joined = true; // At most one joined log per flight, not per waiter.
      refreshDiagnostic("auth_refresh_joined", "joined", undefined, true);
    }
    const payload = await flight.promise;
    return {
      ...token,
      sub: payload.user.id,
      email: payload.user.email,
      name: payload.user.name,
      role: payload.user.role,
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
      accessTokenExpires: Date.parse(payload.accessTokenExpiresAt),
      error: undefined,
      refreshRetryAt: undefined,
    };
  } catch (error) {
    const failure =
      error instanceof RefreshFailure
        ? error
        : new RefreshFailure(false, "transport_or_response");
    return {
      ...token,
      accessToken: undefined,
      refreshToken: failure.terminal ? undefined : token.refreshToken,
      error: failure.terminal
        ? "RefreshAccessTokenError"
        : "RefreshAccessTokenUnavailable",
      refreshRetryAt: failure.terminal ? undefined : failure.retryAt,
    };
  }
}
