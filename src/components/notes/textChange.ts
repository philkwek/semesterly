function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

function splitsSurrogatePair(text: string, index: number): boolean {
  return (
    index > 0 &&
    index < text.length &&
    isHighSurrogate(text.charCodeAt(index - 1)) &&
    isLowSurrogate(text.charCodeAt(index))
  );
}

/**
 * Find the smallest single replacement that turns `before` into `after`,
 * sharing the common prefix and suffix. Returns null when they are equal.
 * The replacement never starts or ends inside a surrogate pair.
 */
export function minimalChange(
  before: string,
  after: string,
): { from: number; to: number; insert: string } | null {
  if (before === after) return null;

  const maxPrefix = Math.min(before.length, after.length);
  let prefix = 0;
  while (
    prefix < maxPrefix &&
    before.charCodeAt(prefix) === after.charCodeAt(prefix)
  ) {
    prefix += 1;
  }
  while (
    prefix > 0 &&
    (splitsSurrogatePair(before, prefix) || splitsSurrogatePair(after, prefix))
  ) {
    prefix -= 1;
  }

  const maxSuffix = Math.min(before.length - prefix, after.length - prefix);
  let suffix = 0;
  while (
    suffix < maxSuffix &&
    before.charCodeAt(before.length - 1 - suffix) ===
      after.charCodeAt(after.length - 1 - suffix)
  ) {
    suffix += 1;
  }
  while (
    suffix > 0 &&
    (splitsSurrogatePair(before, before.length - suffix) ||
      splitsSurrogatePair(after, after.length - suffix))
  ) {
    suffix -= 1;
  }

  return {
    from: prefix,
    to: before.length - suffix,
    insert: after.slice(prefix, after.length - suffix),
  };
}
