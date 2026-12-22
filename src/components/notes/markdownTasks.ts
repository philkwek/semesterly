const TASK_AT_OFFSET_PATTERN =
  /^([ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+)(\[[ xX]\])(?=[ \t\r\n]|$)/;

/**
 * Flip the GFM task marker directly after the list marker at `offset`.
 *
 * `offset` is the source start of the task item's list item element (from the
 * markdown renderer). Returns `source` unchanged when no task marker sits
 * directly after the list marker at that offset.
 */
export function toggleTaskAtOffset(source: string, offset: number): string {
  if (!Number.isInteger(offset) || offset < 0 || offset > source.length) {
    return source;
  }

  const match = TASK_AT_OFFSET_PATTERN.exec(source.slice(offset));
  if (!match) return source;

  const marker = match[2];
  const nextMarker = marker === "[ ]" ? "[x]" : "[ ]";
  const markerStart = offset + match[1].length;

  return (
    source.slice(0, markerStart) +
    nextMarker +
    source.slice(markerStart + marker.length)
  );
}
