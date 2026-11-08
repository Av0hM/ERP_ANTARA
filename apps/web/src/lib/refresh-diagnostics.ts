import { randomUUID } from "node:crypto";
const processBootId = randomUUID();
const candidate =
  process.env.RELEASE_SHA ?? process.env.RENDER_GIT_COMMIT ?? "";
const releaseSha = /^[a-f0-9]{7,40}$/i.test(candidate)
  ? candidate.slice(0, 8).toLowerCase()
  : "unknown";
export function refreshDiagnostic(
  event: string,
  outcome: string,
  failureClass: string | undefined,
  singleFlightJoined: boolean,
) {
  console.info({
    event,
    outcome,
    failureClass,
    singleFlightJoined,
    processBootId,
    processUptimeSeconds: Math.floor(process.uptime()),
    releaseSha,
  });
}
