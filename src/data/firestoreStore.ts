// Firestore-backed per-user store.
// Layout (all under the signed-in user's own subtree, see firestore.rules):
//   users/{uid}/semesters/{id}
//   users/{uid}/modules/{id}
//   users/{uid}/tasks/{id}
//   users/{uid}/rules/{id}
//   users/{uid}/slots/{id}
//   users/{uid}/canvasPending/{id}
//   users/{uid}/notes/{id}
//   users/{uid}/meta/settings        (document holding UserSettings fields)

import {
  collection,
  deleteDoc,
  doc,
  getDocsFromServer,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type Firestore,
  type WriteBatch,
} from "firebase/firestore";
import type { AutomationRule, ClassSlot, Module, Semester, Task, UserSettings } from "@/lib/types";
import { getFirebase } from "@/lib/firebase";
import type { CollectionName } from "./contract";
import {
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

const COLLECTIONS: readonly CollectionName[] = [
  "semesters",
  "modules",
  "tasks",
  "rules",
  "slots",
  "canvasPending",
  "notes",
];

const BATCH_LIMIT = 450;
const LISTENER_COUNT = COLLECTIONS.length + 1; // + settings document

/**
 * Recursively strip `undefined` values (Firestore rejects them anywhere in a
 * document). `null` is preserved; object keys with undefined are dropped and
 * undefined array entries are removed.
 */
export function clean<T>(value: T): T {
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) {
      if (item === undefined) continue;
      out.push(clean(item));
    }
    return out as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val === undefined) continue;
      out[key] = clean(val);
    }
    return out as T;
  }
  return value;
}

const WRITE_TIMEOUT_MS = 5000;

// Offline, a Firestore write never settles, so stop waiting once it is queued.
function settleWhenQueued(write: Promise<unknown>): Promise<void> {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return new Promise((resolve, reject) => {
    let gaveUp = false;
    const timer = setTimeout(
      () => {
        gaveUp = true;
        resolve();
      },
      offline ? 0 : WRITE_TIMEOUT_MS,
    );
    write.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (error: unknown) => {
        clearTimeout(timer);
        if (gaveUp) console.error("[firestoreStore] queued write failed", error);
        else reject(error);
      },
    );
  });
}

// Not async: every batch must be queued before anything is awaited, or offline only the first is stored.
function commitChunked<T>(
  db: Firestore,
  items: readonly T[],
  apply: (batch: WriteBatch, item: T) => void,
): Promise<unknown> {
  const batches: WriteBatch[] = [];
  for (let i = 0; i < items.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const item of items.slice(i, i + BATCH_LIMIT)) {
      apply(batch, item);
    }
    batches.push(batch);
  }
  return Promise.all(batches.map((batch) => batch.commit()));
}

export class FirestoreBackend implements Backend {
  constructor(private readonly uid: string) {}

  private collectionRef(db: Firestore, name: CollectionName) {
    return collection(db, "users", this.uid, name);
  }

  private docRef(db: Firestore, name: CollectionName, id: string) {
    return doc(db, "users", this.uid, name, id);
  }

  private settingsRef(db: Firestore) {
    return doc(db, "users", this.uid, "meta", "settings");
  }

  subscribe(onChange: (data: BackendSnapshot) => void): () => void {
    const { db } = getFirebase();
    const state: Partial<BackendData> = {};
    /** Per listener: is its latest snapshot unconfirmed by the server (a failed one stays so). */
    const fromCache = new Map<string, boolean>();
    let settingsExist = false;
    let settingsSeen: string | undefined;
    let emitted = false;
    let active = true;

    const emitIfReady = () => {
      if (!active || fromCache.size < LISTENER_COUNT) return;
      const { semesters, modules, tasks, rules, slots, canvasPending, notes, settings } = state;
      if (
        !semesters ||
        !modules ||
        !tasks ||
        !rules ||
        !slots ||
        !canvasPending ||
        !notes ||
        !settings
      ) {
        return;
      }
      const unconfirmed = [...fromCache.values()].some(Boolean);
      // An empty cache on a new device is not an empty account: wait for the server.
      if (
        !emitted &&
        unconfirmed &&
        !settingsExist &&
        [semesters, modules, tasks, rules, slots, canvasPending, notes].every((l) => l.length === 0)
      ) {
        return;
      }
      emitted = true;
      onChange({
        semesters,
        modules,
        tasks,
        rules,
        slots,
        canvasPending,
        notes,
        settings,
        synced: !unconfirmed,
      });
    };

    const assign = (name: CollectionName, items: Array<{ id: string }>) => {
      switch (name) {
        case "semesters":
          state.semesters = items as unknown as Semester[];
          break;
        case "modules":
          state.modules = items as unknown as Module[];
          break;
        case "tasks":
          state.tasks = items as unknown as Task[];
          break;
        case "rules":
          state.rules = items as unknown as AutomationRule[];
          break;
        case "slots":
          state.slots = items as unknown as ClassSlot[];
          break;
        case "canvasPending":
          state.canvasPending = parseCanvasPendingList(items);
          break;
        case "notes":
          state.notes = parseNoteList(items);
          break;
      }
    };

    const unsubs: Array<() => void> = [];

    for (const name of COLLECTIONS) {
      const ref = this.collectionRef(db, name);
      const unsub = onSnapshot(
        ref,
        { includeMetadataChanges: true },
        (snapshot) => {
          const cached = snapshot.metadata.fromCache;
          // Skip snapshots where only hasPendingWrites changed.
          if (fromCache.get(name) === cached && snapshot.docChanges().length === 0) return;
          const items = snapshot.docs.map((d) => ({
            ...(d.data() as Record<string, unknown>),
            id: d.id,
          }));
          assign(
            name,
            name === "tasks"
              ? (items as unknown as Task[]).map(normalizeTask)
              : items,
          );
          fromCache.set(name, cached);
          emitIfReady();
        },
        (error) => {
          console.error(`[firestoreStore] listener for ${name} failed`, error);
          // Keep the last known value: an empty list would look like deleted data.
          if (state[name] === undefined) assign(name, []);
          fromCache.set(name, true);
          emitIfReady();
        },
      );
      unsubs.push(unsub);
    }

    const unsubSettings = onSnapshot(
      this.settingsRef(db),
      { includeMetadataChanges: true },
      (snapshot) => {
        const cached = snapshot.metadata.fromCache;
        const exists = snapshot.exists();
        const settings = mergeSettings(exists ? (snapshot.data() as DocumentData) : undefined);
        const seen = JSON.stringify([exists, settings]);
        if (fromCache.get("settings") === cached && settingsSeen === seen) return;
        settingsSeen = seen;
        settingsExist = exists;
        state.settings = settings;
        fromCache.set("settings", cached);
        emitIfReady();
      },
      (error) => {
        console.error("[firestoreStore] listener for settings failed", error);
        // With no known value, stay not ready: saving over shown defaults would replace the real document.
        fromCache.set("settings", true);
        emitIfReady();
      },
    );
    unsubs.push(unsubSettings);

    return () => {
      active = false;
      for (const unsub of unsubs) {
        try {
          unsub();
        } catch {
          // ignore unsubscribe errors
        }
      }
    };
  }

  async put(collectionName: CollectionName, item: BackendDoc, waitForServer = false): Promise<void> {
    const { db } = getFirebase();
    const write = setDoc(this.docRef(db, collectionName, item.id), clean(item));
    await (waitForServer ? write : settleWhenQueued(write));
  }

  async patchNote(id: string, fields: NotePatch): Promise<void> {
    const { db } = getFirebase();
    // updateDoc fails on a missing document instead of creating a partial one.
    await updateDoc(this.docRef(db, "notes", id), clean(fields));
  }

  async putMany(collectionName: CollectionName, docs: BackendDoc[]): Promise<void> {
    if (docs.length === 0) return;
    const { db } = getFirebase();
    await settleWhenQueued(
      commitChunked(db, docs, (batch, item) => {
        batch.set(this.docRef(db, collectionName, item.id), clean(item));
      }),
    );
  }

  async remove(collectionName: CollectionName, id: string): Promise<void> {
    const { db } = getFirebase();
    await settleWhenQueued(deleteDoc(this.docRef(db, collectionName, id)));
  }

  async removeMany(collectionName: CollectionName, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const { db } = getFirebase();
    await settleWhenQueued(
      commitChunked(db, ids, (batch, id) => {
        batch.delete(this.docRef(db, collectionName, id));
      }),
    );
  }

  async putSettings(settings: UserSettings): Promise<void> {
    const { db } = getFirebase();
    await settleWhenQueued(setDoc(this.settingsRef(db), clean(settings)));
  }

  async replaceAll(data: BackendData): Promise<void> {
    const { db } = getFirebase();
    type Op =
      | { kind: "delete"; collection: CollectionName; id: string }
      | { kind: "set"; collection: CollectionName; id: string; data: Record<string, unknown> };

    // The offline cache can miss documents, which would then survive the replace.
    const unreachable =
      "Could not reach the server, so nothing was changed. Check your connection and try again.";
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new Error(unreachable);
    }
    const current = await Promise.all(
      COLLECTIONS.map((name) => getDocsFromServer(this.collectionRef(db, name))),
    ).catch((error: unknown) => {
      console.error("[firestoreStore] could not read current data", error);
      throw new Error(unreachable);
    });

    const ops: Op[] = [];

    COLLECTIONS.forEach((name, index) => {
      const incoming = data[name] as unknown as Array<{ id: string }>;
      const nextIds = new Set(incoming.map((item) => item.id));
      for (const existingDoc of current[index].docs) {
        if (!nextIds.has(existingDoc.id)) {
          ops.push({ kind: "delete", collection: name, id: existingDoc.id });
        }
      }
      for (const item of incoming) {
        ops.push({
          kind: "set",
          collection: name,
          id: item.id,
          data: item as unknown as Record<string, unknown>,
        });
      }
    });

    const documents = commitChunked(db, ops, (batch, op) => {
      const ref = this.docRef(db, op.collection, op.id);
      if (op.kind === "delete") batch.delete(ref);
      else batch.set(ref, clean(op.data));
    });
    const settings = setDoc(this.settingsRef(db), clean(data.settings));
    await settleWhenQueued(Promise.all([documents, settings]));
  }
}
