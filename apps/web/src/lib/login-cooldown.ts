export const loginCooldownKey = "antara.auth.rateLimitUntil";
export const loginCooldownMs = 90_000;

/** Browser state can preserve a deadline, never manufacture an unbounded wait.
 * The page persists the effective deadline in its URL so expiry/removal/reload
 * cannot start a new countdown. Backend deadlines are never capped.
 */
export function loginCooldownUntil(now: number, retryAt?: number): number {
  const server =
    Number.isSafeInteger(retryAt) && retryAt! > 0 ? retryAt : undefined;
  const fallback = Math.max(now + loginCooldownMs, server ?? 0);
  try {
    if (server !== undefined && server <= now) {
      window.sessionStorage.removeItem(loginCooldownKey);
      return now;
    }
    const stored = window.sessionStorage.getItem(loginCooldownKey);
    const timestamp = stored && /^\d+$/.test(stored) ? Number(stored) : NaN;
    if (Number.isSafeInteger(timestamp) && timestamp > 0) {
      if (timestamp <= now) {
        window.sessionStorage.removeItem(loginCooldownKey);
        if (server === undefined) return now;
      } else if (
        timestamp <= fallback &&
        (server === undefined || timestamp >= server)
      ) {
        return timestamp;
      }
    }
    window.sessionStorage.setItem(loginCooldownKey, String(fallback));
  } catch {
    // Optional storage must never prevent a fresh login.
    if (server !== undefined && server <= now) return now;
  }
  return fallback;
}

export function clearExpiredLoginCooldown() {
  try {
    const value = window.sessionStorage.getItem(loginCooldownKey);
    const timestamp = value && /^\d+$/.test(value) ? Number(value) : NaN;
    if (!Number.isSafeInteger(timestamp) || timestamp <= Date.now())
      window.sessionStorage.removeItem(loginCooldownKey);
  } catch {
    /* Storage is optional. */
  }
}
