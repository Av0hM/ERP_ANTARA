// Offline transport fixture, loaded only by playwright.auth-production.config.ts.
// Production application code and OAuth checks are unchanged.
const { appendFileSync } = require("node:fs");
const { generateKeyPairSync, sign } = require("node:crypto");
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwk = {
  ...publicKey.export({ format: "jwk" }),
  kid: "offline-key",
  alg: "RS256",
  use: "sig",
};
const originalFetch = globalThis.fetch;
const json = (body, status = 200) => Response.json(body, { status });
globalThis.fetch = async (input, init) => {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
  );
  if (
    url.href === "https://accounts.google.com/.well-known/openid-configuration"
  ) {
    return json({
      issuer: "https://accounts.google.com",
      authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
      token_endpoint: "https://oauth2.googleapis.com/token",
      userinfo_endpoint: "https://openidconnect.googleapis.com/v1/userinfo",
      jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true,
    });
  }
  if (url.href === "https://oauth2.googleapis.com/token") {
    const params = new URLSearchParams(String(init?.body));
    if (
      !params.get("code_verifier") ||
      !["offline-code", "offline-success"].includes(params.get("code"))
    ) {
      return json({ error: "invalid_grant" }, 400);
    }
    const encode = (value) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const data = `${encode({ alg: "RS256", kid: "offline-key" })}.${encode({
      iss: "https://accounts.google.com",
      aud: "offline-client",
      sub:
        params.get("code") === "offline-success"
          ? "offline-success-subject"
          : "offline-subject",
      iat: now,
      exp: now + 300,
      email: "fixture@example.invalid",
      email_verified: true,
      name: "Fixture",
    })}`;
    return json({
      access_token: "offline-access",
      token_type: "Bearer",
      expires_in: 300,
      id_token: `${data}.${sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url")}`,
    });
  }
  if (url.href === "https://www.googleapis.com/oauth2/v3/certs")
    return json({ keys: [jwk] });
  if (url.origin === "https://auth-backend.invalid") {
    if (["/api/auth/refresh", "/api/auth/logout"].includes(url.pathname))
      return originalFetch(`http://127.0.0.1:4112${url.pathname}`, init);
    if (url.pathname === "/api/auth/google-callback") {
      // Log paths only, never tokens, claims, cookies or user data.
      appendFileSync(process.env.AUTH_ROUTE_EXCHANGE_LOG, "google-callback\n");
      const { idToken } = JSON.parse(String(init?.body));
      const claims = JSON.parse(
        Buffer.from(idToken.split(".")[1], "base64url").toString(),
      );
      if (claims.sub === "offline-success-subject")
        return json({
          user: {
            id: "offline-user",
            email: "fixture@example.invalid",
            name: "Fixture",
            role: "MEMBER",
          },
          accessToken: "offline-backend-access",
          refreshToken: "offline-backend-refresh",
          accessTokenExpiresAt: new Date(Date.now() + 900000).toISOString(),
        });
    }
    // All remaining auth fixtures model a service failure.
    return json({ message: "Offline service unavailable fixture" }, 503);
  }
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost")
    return originalFetch(input, init);
  throw new Error("Unexpected external request in offline auth test");
};
