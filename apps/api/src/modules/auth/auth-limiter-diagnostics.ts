import { releaseSha } from "../../common/http/release-metadata";
import { randomUUID } from "node:crypto";

// Module loaded once at API startup, shared by all auth limiter providers.
export const processBootId = randomUUID();
export function limiterProcessMetadata() {
  return {
    processBootId,
    processUptimeSeconds: Math.floor(process.uptime()),
    releaseSha,
  };
}
