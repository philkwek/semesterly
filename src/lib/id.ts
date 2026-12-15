/**
 * Generates a unique id. Uses crypto.randomUUID when available, otherwise
 * falls back to a RFC 4122 v4-shaped id built from random bytes.
 */
export function newId(): string {
  const c = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  // Set version (4) and variant (10xx) bits.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Deterministic id for a task that comes from a source (automation rule, Canvas).
 * Two concurrent materialisations of the same occurrence then write the same
 * document instead of creating duplicates.
 */
export function idFromSourceRef(ref: string): string {
  return ref.replace(/[^A-Za-z0-9_-]/g, "_");
}
