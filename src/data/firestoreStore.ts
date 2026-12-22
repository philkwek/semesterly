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
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type DocumentData,
  type Firestore,
  type WriteBatch,
} from "firebase/firestore";
import type { AutomationRule, ClassSlot, Module, Semester, Task, UserSettings } from "@/lib/types";
import { getFirebase } from "@/lib/firebase";
import type { CollectionName } from "./contract";
import {
  emptyData,
  mergeSettings,
  normalizeTask,
  parseCanvasPendingList,
  parseNoteList,
  type Backend,
  type BackendData,
  type BackendDoc,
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

async function commitChunked<T>(
  db: Firestore,
  items: readonly T[],
  apply: (batch: WriteBatch, item: T) => void,
): Promise<void> {
  for (let i = 0; i < items.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const item of items.slice(i, i + BATCH_LIMIT)) {
      apply(batch, item);
    }
    await batch.commit();
  }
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

  subscribe(onChange: (data: BackendData) => void): () => void {
    const { db } = getFirebase();
    const state: Partial<BackendData> = {};
    const delivered = new Set<string>();
    let active = true;

    const emitIfReady = () => {
      if (!active || delivered.size < LISTENER_COUNT) return;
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
      onChange({ semesters, modules, tasks, rules, slots, canvasPending, notes, settings });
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
        (snapshot) => {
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
          delivered.add(name);
          emitIfReady();
        },
        (error) => {
          console.error(`[firestoreStore] listener for ${name} failed`, error);
          assign(name, []);
          delivered.add(name);
          emitIfReady();
        },
      );
      unsubs.push(unsub);
    }

    const unsubSettings = onSnapshot(
      this.settingsRef(db),
      (snapshot) => {
        state.settings = snapshot.exists()
          ? mergeSettings(snapshot.data() as DocumentData)
          : mergeSettings(undefined);
        delivered.add("settings");
        emitIfReady();
      },
      (error) => {
        console.error("[firestoreStore] listener for settings failed", error);
        state.settings = emptyData().settings;
        delivered.add("settings");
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

  async put(collectionName: CollectionName, item: BackendDoc): Promise<void> {
    const { db } = getFirebase();
    await setDoc(this.docRef(db, collectionName, item.id), clean(item));
  }

  async putMany(collectionName: CollectionName, docs: BackendDoc[]): Promise<void> {
    if (docs.length === 0) return;
    const { db } = getFirebase();
    await commitChunked(db, docs, (batch, item) => {
      batch.set(this.docRef(db, collectionName, item.id), clean(item));
    });
  }

  async remove(collectionName: CollectionName, id: string): Promise<void> {
    const { db } = getFirebase();
    await deleteDoc(this.docRef(db, collectionName, id));
  }

  async removeMany(collectionName: CollectionName, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const { db } = getFirebase();
    await commitChunked(db, ids, (batch, id) => {
      batch.delete(this.docRef(db, collectionName, id));
    });
  }

  async putSettings(settings: UserSettings): Promise<void> {
    const { db } = getFirebase();
    await setDoc(this.settingsRef(db), clean(settings));
  }

  async replaceAll(data: BackendData): Promise<void> {
    const { db } = getFirebase();
    type Op =
      | { kind: "delete"; collection: CollectionName; id: string }
      | { kind: "set"; collection: CollectionName; id: string; data: Record<string, unknown> };

    const ops: Op[] = [];

    for (const name of COLLECTIONS) {
      const incoming = data[name] as unknown as Array<{ id: string }>;
      const nextIds = new Set(incoming.map((item) => item.id));
      const existing = await getDocs(this.collectionRef(db, name));
      for (const existingDoc of existing.docs) {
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
    }

    await commitChunked(db, ops, (batch, op) => {
      const ref = this.docRef(db, op.collection, op.id);
      if (op.kind === "delete") batch.delete(ref);
      else batch.set(ref, clean(op.data));
    });

    await setDoc(this.settingsRef(db), clean(data.settings));
  }
}
