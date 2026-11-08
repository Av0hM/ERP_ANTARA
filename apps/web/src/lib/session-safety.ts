import type { Session } from "next-auth";
export function isUsableSession(session: Session | null | undefined): boolean {
  return (
    !!session?.user?.id &&
    !!session.accessToken &&
    !session.error &&
    typeof session.accessTokenExpires === "number" &&
    session.accessTokenExpires > Date.now()
  );
}
