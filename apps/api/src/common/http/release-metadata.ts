/** Only commit-shaped values can leave the server. Evaluated once at startup. */
export function normalizeReleaseSha(env: NodeJS.ProcessEnv): string {
  const candidate = env.RELEASE_SHA ?? env.RENDER_GIT_COMMIT ?? "";
  return /^[a-f0-9]{7,40}$/i.test(candidate)
    ? candidate.slice(0, 8).toLowerCase()
    : "unknown";
}

export const releaseSha = normalizeReleaseSha(process.env);
