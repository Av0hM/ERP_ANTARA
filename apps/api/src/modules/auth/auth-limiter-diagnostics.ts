import { randomUUID } from "node:crypto";

// Module loaded once at API startup, shared by all auth limiter providers.
export const processBootId = randomUUID();
export function limiterProcessMetadata() {
  const candidate =
    process.env.RENDER_GIT_COMMIT ?? process.env.RELEASE_SHA ?? "";
  return {
    processBootId,
    processUptimeSeconds: Math.floor(process.uptime()),
    releaseSha: /^[a-f0-9]{7,40}$/i.test(candidate) ? candidate : "unknown",
  };
}
