import { createHash } from "node:crypto";
import type { JWT } from "next-auth/jwt";
import { authResponse } from "./backend-auth";
import type { z } from "zod";

type Payload = z.infer<typeof authResponse>;
// In-flight only: no completed-result cache, replay grace, or cross-process claim.
// Hash keys so the map does not retain usable refresh credentials as identifiers.
const flights = new Map<string, Promise<Payload>>();
const maxFlights = 1000;

export async function refreshAccessToken(
  apiUrl: string,
  token: JWT,
): Promise<JWT> {
  if (typeof token.refreshToken !== "string" || !token.refreshToken)
    return { ...token, error: "RefreshAccessTokenError" };
  const credential = token.refreshToken;
  const key = createHash("sha256")
    .update(JSON.stringify([apiUrl, credential]))
    .digest("hex");
  try {
    let flight = flights.get(key);
    if (!flight) {
      if (flights.size >= maxFlights)
        throw new Error("Refresh coordination at capacity");
      flight = (async () => {
        const response = await fetch(`${apiUrl}/auth/refresh`, {
          method: "POST",
          signal: AbortSignal.timeout(10000),
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: credential }),
        });
        if (!response.ok) throw new Error("Refresh failed");
        return authResponse.parse(await response.json());
      })().finally(() => {
        flights.delete(key);
      });
      flights.set(key, flight);
    }
    const payload = await flight;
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
    };
  } catch {
    return { ...token, error: "RefreshAccessTokenError" };
  }
}
