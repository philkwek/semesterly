// Pure helpers for detecting a newer deployed build in the client.

const RAW_BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID;

/** Build id inlined into this bundle at build time, or null if unavailable. */
export const CURRENT_BUILD_ID: string | null =
  typeof RAW_BUILD_ID === "string" && RAW_BUILD_ID.length > 0 ? RAW_BUILD_ID : null;

/**
 * True only when we know our own build id and the server reports a non-empty
 * build id that differs from it. Anything malformed returns false.
 */
export function isNewerBuild(current: string | null, remote: unknown): boolean {
  if (typeof current !== "string" || current.length === 0) return false;
  if (typeof remote !== "object" || remote === null || Array.isArray(remote)) return false;
  const buildId = (remote as { buildId?: unknown }).buildId;
  if (typeof buildId !== "string" || buildId.length === 0) return false;
  return buildId !== current;
}
