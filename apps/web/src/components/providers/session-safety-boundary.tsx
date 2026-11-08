"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { signOut, useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { isUsableSession } from "@/lib/session-safety";

// Shared by remounts in this browser context. No cross-tab guarantee is claimed.
let terminalLogout: Promise<unknown> | undefined;
export function SessionSafetyBoundary({ children }: { children: ReactNode }) {
  const { data: session, update } = useSession();
  const client = useQueryClient();
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);
  const attemptedExpiry = useRef<number | undefined>(undefined);
  const unusable = !!session && !isUsableSession(session);
  const terminal =
    unusable &&
    session?.error !== "RefreshAccessTokenUnavailable" &&
    !!session?.error;
  useEffect(() => {
    const expiry = session?.accessTokenExpires;
    if (!expiry || session?.error) return;
    const timer = setTimeout(
      () => tick((value) => value + 1),
      Math.max(0, expiry - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [session?.accessTokenExpires, session?.error]);
  useEffect(() => {
    if (!unusable) return;
    void client.cancelQueries();
    client.clear();
    if (terminal) {
      terminalLogout ??= signOut({ redirect: false }).finally(() => {
        window.location.replace("/login?reason=session-expired");
      });
      void terminalLogout.catch(() => {});
    } else if (
      !session?.error &&
      attemptedExpiry.current !== session?.accessTokenExpires
    ) {
      attemptedExpiry.current = session?.accessTokenExpires;
      void update().catch(() => {});
    }
  }, [
    unusable,
    terminal,
    client,
    session?.error,
    session?.accessTokenExpires,
    update,
  ]);
  if (!unusable) return children;
  if (terminal)
    return <p role="status">Your session has expired. Returning to login…</p>;
  return (
    <main className="p-8" role="status">
      <p>
        The sign-in service is temporarily unavailable. Protected content is
        hidden; your session has not been signed out.
      </p>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await update();
          } catch {
            // Keep protected content hidden; the user can retry explicitly.
          } finally {
            setBusy(false);
          }
        }}
      >
        Retry session check
      </button>
    </main>
  );
}
