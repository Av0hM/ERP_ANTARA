import { refreshAccessToken } from "./backend-refresh";
import type { NextAuthConfig } from "next-auth";
import { backendSignIn } from "./backend-sign-in";

export function backendAuthCallbacks(
  apiUrl: string,
): NonNullable<NextAuthConfig["callbacks"]> {
  return {
    signIn: ({ user, account }) => backendSignIn(apiUrl, user, account),
    async jwt({ token, user }) {
      if (user) {
        const expires = Date.parse(user.accessTokenExpiresAt ?? "");
        if (
          !user.id ||
          !["OWNER", "ADMIN", "MEMBER"].includes(user.role) ||
          !user.accessToken ||
          !user.refreshToken ||
          !Number.isFinite(expires) ||
          expires <= Date.now()
        ) {
          throw new Error("Backend session is incomplete");
        }
        token.sub = user.id;
        token.email = user.email;
        token.name = user.name;
        token.role = user.role;
        token.accessToken = user.accessToken;
        token.refreshToken = user.refreshToken;
        token.accessTokenExpires = expires;
        return token;
      }

      if (token.error) return refreshAccessToken(apiUrl, token);
      if (
        typeof token.accessTokenExpires === "number" &&
        Date.now() < token.accessTokenExpires - 30_000
      ) {
        return token;
      }

      return refreshAccessToken(apiUrl, token);
    },
    async session({ session, token }) {
      session.error = typeof token.error === "string" ? token.error : undefined;
      session.accessTokenExpires =
        typeof token.accessTokenExpires === "number"
          ? token.accessTokenExpires
          : undefined;
      session.refreshRetryAt =
        typeof token.refreshRetryAt === "number"
          ? token.refreshRetryAt
          : undefined;
      if (
        session.error ||
        !token.sub ||
        !token.accessToken ||
        typeof token.accessTokenExpires !== "number" ||
        token.accessTokenExpires <= Date.now()
      ) {
        return {
          expires: session.expires,
          error: session.error ?? "RefreshAccessTokenError",
          accessTokenExpires: session.accessTokenExpires,
          refreshRetryAt: session.refreshRetryAt,
        };
      }
      if (session.user) {
        session.user.id = String(token.sub ?? "");
        session.user.email = token.email ?? session.user.email;
        session.user.name = token.name ?? session.user.name;
        session.user.role = typeof token.role === "string" ? token.role : "";
        session.accessToken =
          typeof token.accessToken === "string" ? token.accessToken : undefined;
      }

      session.error = typeof token.error === "string" ? token.error : undefined;
      return session;
    },
  };
}
