import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { notesZip, uniqueFileNames } from "./noteExport";

describe("uniqueFileNames", () => {
  it("numbers repeated titles, ignoring case", () => {
    expect(uniqueFileNames(["Lab", "lab", "Lab (2)"])).toEqual([
      "Lab.md",
      "lab (2).md",
      "Lab (2) (2).md",
    ]);
  });
});

describe("notesZip", () => {
  it("makes an archive that unzip accepts, with each body intact", async () => {
    const updatedAt = "2026-03-04T05:06:07.000Z";
    const zip = notesZip([
      { title: "Lab", body: "# one\ncafé 😀\n", updatedAt },
      { title: "Lab", body: "", updatedAt },
    ]);
    const dir = mkdtempSync(join(tmpdir(), "notes-zip-"));
    try {
      const path = join(dir, "notes.zip");
      writeFileSync(path, new Uint8Array(await zip.arrayBuffer()));
      const run = (...args: string[]) => execFileSync("unzip", args, { encoding: "utf8" });
      expect(run("-t", path)).toContain("No errors detected");
      expect(run("-p", path, "Lab.md")).toBe("# one\ncafé 😀\n");
      expect(run("-p", path, "Lab (2).md")).toBe("");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
