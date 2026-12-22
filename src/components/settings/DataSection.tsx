"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Database, Download, Trash, Upload } from "lucide-react";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { toISODate } from "@/lib/dates";
import { Button, Sheet, useToast } from "@/components/ui";
import { Notice, SettingsSection } from "./SettingsSection";

interface PendingImport {
  name: string;
  json: string;
}

export function DataSection() {
  const data = useData();
  const { semester } = useSemester();
  const { toast } = useToast();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleExport() {
    setExporting(true);
    try {
      const json = await data.exportAll();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `semesterly-backup-${toISODate(new Date())}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast({
        title: "Backup exported",
        description: "Check your downloads folder.",
      });
    } catch (error) {
      toast({
        title: "Could not export backup",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    } finally {
      setExporting(false);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const json = await file.text();
      setImportError(null);
      setPendingImport({ name: file.name, json });
    } catch {
      toast({
        title: "Could not read file",
        description: "Choose a JSON backup exported from Semesterly.",
      });
    }
  }

  function closeImport() {
    if (importing) return;
    setPendingImport(null);
    setImportError(null);
  }

  async function confirmImport() {
    if (!pendingImport) return;
    setImporting(true);
    setImportError(null);
    try {
      await data.importAll(pendingImport.json);
      setPendingImport(null);
      toast({
        title: "Backup imported",
        description: "Your data has been restored.",
      });
    } catch (error) {
      setImportError(
        error instanceof Error && error.message
          ? error.message
          : "Could not import that backup.",
      );
    } finally {
      setImporting(false);
    }
  }

  async function confirmDelete() {
    const target = semester;
    if (!target) return;
    setDeleting(true);
    try {
      const remaining = data.semesters.filter((s) => s.id !== target.id);
      await data.deleteSemester(target.id);
      await data.updateSettings({
        activeSemesterId: remaining[0]?.id ?? null,
      });
      setDeleteOpen(false);
      toast({ title: "Semester deleted", description: target.name });
    } catch (error) {
      toast({
        title: "Could not delete semester",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    } finally {
      setDeleting(false);
    }
  }

  const semesterNotes = semester
    ? data.notes.filter(
        (note) => note.semesterId === semester.id && note.kind === "note",
      )
    : [];
  const semesterHasPadContent = semester
    ? data.notes.some(
        (note) =>
          note.semesterId === semester.id &&
          note.kind === "pad" &&
          note.body.trim() !== "",
      )
    : false;

  return (
    <SettingsSection
      id="data"
      title="Data"
      description="Backup, restore and reset your Semesterly data."
      icon={Database}
    >
      <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-text">Export backup</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
            Download all semesters, modules, tasks, automations, timetable
            slots, notes and settings as a JSON file.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="self-start sm:self-auto"
          leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
          loading={exporting}
          onClick={handleExport}
        >
          Export backup
        </Button>
      </div>

      <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-text">Import backup</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
            Replace everything with a backup file exported from Semesterly.
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={handleFileChange}
          aria-label="Choose backup file"
        />
        <Button
          variant="secondary"
          size="sm"
          className="self-start sm:self-auto"
          leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />}
          onClick={() => fileInputRef.current?.click()}
        >
          Import backup
        </Button>
      </div>

      <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-text">Delete semester</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
            {semester
              ? `Permanently remove “${semester.name}” and its modules, tasks, automations, timetable and notes.`
              : "There is no semester to delete."}
          </p>
        </div>
        <Button
          variant="danger"
          size="sm"
          className="self-start sm:self-auto"
          leftIcon={<Trash className="h-4 w-4" aria-hidden="true" />}
          disabled={!semester}
          onClick={() => setDeleteOpen(true)}
        >
          Delete semester
        </Button>
      </div>

      <Sheet
        open={pendingImport !== null}
        onClose={closeImport}
        title="Import backup?"
        description={
          pendingImport
            ? `This replaces all current data with “${pendingImport.name}”. This cannot be undone.`
            : undefined
        }
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={importing} onClick={closeImport}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={importing}
              onClick={confirmImport}
            >
              Replace data
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3 pb-2">
          <p className="text-sm leading-relaxed text-text-muted">
            Your current semesters, modules, tasks, automations, timetable slots,
            notes and settings will be overwritten.
          </p>
          {importError && <Notice tone="danger">{importError}</Notice>}
        </div>
      </Sheet>

      <Sheet
        open={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
        title="Delete semester?"
        description={
          semester
            ? `This permanently deletes “${semester.name}” and everything in it.`
            : undefined
        }
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              disabled={deleting}
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              disabled={!semester}
              onClick={confirmDelete}
            >
              Delete semester
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3 pb-2">
          <Notice tone="warning">
            Deleting a semester also removes its modules, tasks, automations,
            timetable slots and{" "}
            <span className="num">{semesterNotes.length}</span> note
            {semesterNotes.length === 1 ? "" : "s"}
            {semesterHasPadContent ? ", as well as its notepad content" : ""}.
          </Notice>
        </div>
      </Sheet>
    </SettingsSection>
  );
}

export default DataSection;
