import { noteFileName, noteTitle } from "@/lib/notes";
import type { Note } from "@/lib/types";

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // iOS can cancel the download if the URL goes away straight after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function downloadMarkdown(title: string, body: string): void {
  downloadBlob(new Blob([body], { type: "text/markdown;charset=utf-8" }), noteFileName(title));
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Little-endian record: each field is [value, size in bytes]. */
function record(fields: [number, 2 | 4][]): Uint8Array<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)));
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(view.buffer);
}

/** Names for the files in one zip, numbering repeats ("a.md", "a (2).md"). */
export function uniqueFileNames(titles: string[]): string[] {
  const used = new Set<string>();
  return titles.map((title) => {
    const base = noteFileName(title).slice(0, -3);
    let name = `${base}.md`;
    // Lower-cased, because macOS and Windows treat "A.md" and "a.md" as one file.
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n}).md`;
    used.add(name.toLowerCase());
    return name;
  });
}

/** An uncompressed zip with one Markdown file per note. Notes are small text. */
export function notesZip(notes: Pick<Note, "title" | "body" | "updatedAt">[]): Blob {
  const encoder = new TextEncoder();
  const names = uniqueFileNames(notes.map(noteTitle));
  const files: Uint8Array<ArrayBuffer>[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let directorySize = 0;

  notes.forEach((note, index) => {
    const name = encoder.encode(names[index]);
    const data = encoder.encode(note.body);
    const edited = new Date(note.updatedAt);
    const d = edited.getFullYear() >= 1980 ? edited : new Date(1980, 0, 1);
    // version, flags (UTF-8 names), method (stored), time, date, crc, sizes, name and extra length
    const shared: [number, 2 | 4][] = [
      [20, 2],
      [0x0800, 2],
      [0, 2],
      [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), 2],
      [((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), 2],
      [crc32(data), 4],
      [data.length, 4],
      [data.length, 4],
      [name.length, 2],
      [0, 2],
    ];
    const local = record([[0x04034b50, 4], ...shared]);
    const entry = record([
      [0x02014b50, 4],
      [20, 2],
      ...shared,
      [0, 2],
      [0, 2],
      [0, 2],
      [0, 4],
      [offset, 4],
    ]);
    files.push(local, name, data);
    directory.push(entry, name);
    offset += local.length + name.length + data.length;
    directorySize += entry.length + name.length;
  });

  const end = record([
    [0x06054b50, 4],
    [0, 2],
    [0, 2],
    [notes.length, 2],
    [notes.length, 2],
    [directorySize, 4],
    [offset, 4],
    [0, 2],
  ]);
  return new Blob([...files, ...directory, end], { type: "application/zip" });
}
