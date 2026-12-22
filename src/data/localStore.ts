// Backend implementation backed by localStorage ("semesterly:v1").
// SSR-safe: no browser globals are touched at module load time, only when a
// LocalBackend instance is actually used.

import type { AutomationRule, CanvasPendingItem, ClassSlot, Module, Note, Semester, Task, UserSettings } from "@/lib/types";
import type { CollectionName } from "./contract";
import {
  cloneSettings,
  emptyData,
  mergeSettings,
  normalizeTask,
  parseCanvasPendingList,
  parseNoteList,
  type Backend,
  type BackendData,
  type BackendDoc,
  type BackendSnapshot,
  type NotePatch,
} from "./backend";
import { buildDemoData, isLocalDemoMode } from "./demoSeed";

export const STORAGE_KEY = "semesterly:v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validArray<T>(value: unknown): T[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is T =>
      isRecord(item) && typeof (item as { id?: unknown }).id === "string",
  );
}

function parseStoredBlob(raw: string): BackendData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyData();
  }
  const source = isRecord(parsed) ? parsed : {};
  return {
    semesters: validArray<Semester>(source.semesters),
    modules: validArray<Module>(source.modules),
    tasks: validArray<Task>(source.tasks).map(normalizeTask),
    rules: validArray<AutomationRule>(source.rules),
    slots: validArray<ClassSlot>(source.slots),
    canvasPending: parseCanvasPendingList(source.canvasPending),
    notes: parseNoteList(source.notes),
    settings: mergeSettings(source.settings),
  };
}

function isEmptyBlob(data: BackendData): boolean {
  return (
    data.semesters.length === 0 &&
    data.modules.length === 0 &&
    data.tasks.length === 0 &&
    data.rules.length === 0 &&
    data.slots.length === 0 &&
    data.notes.length === 0
  );
}

function getStorage(): Storage | null {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    return storage ?? null;
  } catch {
    // Access can throw (e.g. Safari private mode / disabled cookies).
    return null;
  }
}

function upsertDocs<T extends { id: string }>(list: T[], docs: BackendDoc[]): T[] {
  if (docs.length === 0) return list;
  const next = [...list];
  for (const doc of docs) {
    const copy = { ...doc } as unknown as T;
    const index = next.findIndex((item) => item.id === doc.id);
    if (index >= 0) next[index] = copy;
    else next.push(copy);
  }
  return next;
}

export class LocalBackend implements Backend {
  private data: BackendData = emptyData();
  private loaded = false;
  private readonly subscribers = new Set<(data: BackendSnapshot) => void>();
  /** The last persist failed, so memory is ahead of storage. */
  private unsaved = false;
  private storageListenerAttached = false;
  private notifyScheduled = false;

  private readonly onStorage = (event: StorageEvent): void => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    this.loadFromStorage();
    this.emit();
  };

  subscribe(onChange: (data: BackendSnapshot) => void): () => void {
    // Reload from storage so another tab's writes are picked up on (re)subscribe.
    this.loadFromStorage();
    this.subscribers.add(onChange);
    this.attachStorageListener();
    onChange(this.snapshot());
    return () => {
      this.subscribers.delete(onChange);
      if (this.subscribers.size === 0) this.detachStorageListener();
    };
  }

  async put(collection: CollectionName, doc: BackendDoc): Promise<void> {
    this.refresh();
    this.writeCollection(collection, upsertDocs(this.readCollection(collection), [doc]));
    this.save(collection === "notes" ? "note" : "changes");
  }

  async patchNote(id: string, fields: NotePatch): Promise<void> {
    this.refresh();
    if (!this.data.notes.some((note) => note.id === id)) return;
    const notes = this.data.notes.map((note) => (note.id === id ? { ...note, ...fields } : note));
    this.data = { ...this.data, notes };
    this.save("note");
  }

  async putMany(collection: CollectionName, docs: BackendDoc[]): Promise<void> {
    this.refresh();
    if (docs.length > 0) {
      this.writeCollection(collection, upsertDocs(this.readCollection(collection), docs));
      this.save(collection === "notes" ? "note" : "changes");
    }
  }

  async remove(collection: CollectionName, id: string): Promise<void> {
    this.refresh();
    const current = this.readCollection(collection);
    const next = current.filter((item) => item.id !== id);
    if (next.length !== current.length) {
      this.writeCollection(collection, next);
      this.persist();
      this.scheduleNotify();
    }
  }

  async removeMany(collection: CollectionName, ids: string[]): Promise<void> {
    this.refresh();
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const current = this.readCollection(collection);
    const next = current.filter((item) => !idSet.has(item.id));
    if (next.length !== current.length) {
      this.writeCollection(collection, next);
      this.persist();
      this.scheduleNotify();
    }
  }

  async putSettings(settings: UserSettings): Promise<void> {
    this.refresh();
    this.data = { ...this.data, settings: mergeSettings(settings) };
    this.save("changes");
  }

  async replaceAll(data: BackendData): Promise<void> {
    this.refresh();
    const previous = this.data;
    const wasUnsaved = this.unsaved;
    this.data = {
      semesters: [...data.semesters],
      modules: [...data.modules],
      tasks: [...data.tasks],
      rules: [...data.rules],
      slots: [...data.slots],
      canvasPending: [...data.canvasPending],
      notes: [...data.notes],
      settings: mergeSettings(data.settings),
    };
    if (!this.persist()) {
      // A failed import leaves the old data in place.
      this.data = previous;
      this.unsaved = wasUnsaved;
      throw new Error("Could not save changes: storage is unavailable or full.");
    }
    this.scheduleNotify();
  }

  // ---------- internals ----------

  /** Re-reads storage before a mutation so another tab's writes are not dropped. */
  private refresh(): void {
    if (!this.loaded) this.loadFromStorage();
    else if (!this.unsaved && getStorage()) this.loadFromStorage(false);
  }

  private save(what: "note" | "changes"): void {
    const stored = this.persist();
    this.scheduleNotify();
    if (!stored) throw new Error(`Could not save ${what}: storage is unavailable or full.`);
  }

  private loadFromStorage(seed = true): void {
    this.loaded = true;
    this.unsaved = false;
    const storage = getStorage();
    if (!storage) {
      this.data = emptyData();
      return;
    }
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (seed && isLocalDemoMode() && raw === null) {
        this.data = buildDemoData();
        this.persist();
        return;
      }
      this.data = raw ? parseStoredBlob(raw) : emptyData();
      if (seed && isLocalDemoMode() && isEmptyBlob(this.data)) {
        this.data = buildDemoData();
        this.persist();
      }
    } catch {
      this.data = emptyData();
    }
  }

  private persist(): boolean {
    this.unsaved = !this.writeStorage();
    return !this.unsaved;
  }

  private writeStorage(): boolean {
    const storage = getStorage();
    if (!storage) return false;
    try {
      const blob: BackendData = {
        semesters: this.data.semesters,
        modules: this.data.modules,
        tasks: this.data.tasks,
        rules: this.data.rules,
        slots: this.data.slots,
        canvasPending: this.data.canvasPending,
        notes: this.data.notes,
        settings: this.data.settings,
      };
      storage.setItem(STORAGE_KEY, JSON.stringify(blob));
      return true;
    } catch {
      // Quota exceeded or storage unavailable: keep in-memory state.
      return false;
    }
  }

  private snapshot(): BackendSnapshot {
    return {
      synced: true,
      semesters: [...this.data.semesters],
      modules: [...this.data.modules],
      tasks: [...this.data.tasks],
      rules: [...this.data.rules],
      slots: [...this.data.slots],
      canvasPending: [...this.data.canvasPending],
      notes: [...this.data.notes],
      settings: cloneSettings(this.data.settings),
    };
  }

  private readCollection(collection: CollectionName): Array<{ id: string }> {
    return this.data[collection];
  }

  private writeCollection(collection: CollectionName, items: Array<{ id: string }>): void {
    switch (collection) {
      case "semesters":
        this.data = { ...this.data, semesters: items as unknown as Semester[] };
        break;
      case "modules":
        this.data = { ...this.data, modules: items as unknown as Module[] };
        break;
      case "tasks":
        this.data = { ...this.data, tasks: items as unknown as Task[] };
        break;
      case "rules":
        this.data = { ...this.data, rules: items as unknown as AutomationRule[] };
        break;
      case "slots":
        this.data = { ...this.data, slots: items as unknown as ClassSlot[] };
        break;
      case "canvasPending":
        this.data = { ...this.data, canvasPending: items as unknown as CanvasPendingItem[] };
        break;
      case "notes":
        this.data = { ...this.data, notes: items as unknown as Note[] };
        break;
    }
  }

  private scheduleNotify(): void {
    if (this.notifyScheduled) return;
    this.notifyScheduled = true;
    queueMicrotask(() => {
      this.notifyScheduled = false;
      this.emit();
    });
  }

  private emit(): void {
    if (this.subscribers.size === 0) return;
    for (const subscriber of Array.from(this.subscribers)) {
      subscriber(this.snapshot());
    }
  }

  private attachStorageListener(): void {
    if (this.storageListenerAttached) return;
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    window.addEventListener("storage", this.onStorage);
    this.storageListenerAttached = true;
  }

  private detachStorageListener(): void {
    if (!this.storageListenerAttached) return;
    if (typeof window === "undefined" || typeof window.removeEventListener !== "function") return;
    window.removeEventListener("storage", this.onStorage);
    this.storageListenerAttached = false;
  }
}
