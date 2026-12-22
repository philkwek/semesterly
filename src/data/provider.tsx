"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import type {
  AutomationRule,
  CanvasPendingItem,
  ClassSlot,
  ID,
  Module,
  Note,
  Semester,
  Task,
  UserSettings,
} from "@/lib/types";
import { getFirebase, isFirebaseConfigured } from "@/lib/firebase";
import { newId } from "@/lib/id";
import { padId } from "@/lib/notes";
import {
  descriptionKey,
  editPending,
  findSuggestedTask,
  mergeIntoTask,
  pendingToTask,
  pendingWithoutModule,
  removeFilledDetails,
} from "@/lib/canvasPending";
import type {
  AuthContextValue,
  AuthUser,
  DataActions,
  DataContextValue,
  DataSnapshot,
} from "./contract";
import {
  emptyData,
  mergeSettings,
  normalizeTask,
  parseCanvasPendingList,
  parseNoteList,
  settingsForBackup,
  settingsFromBackup,
  type Backend,
  type BackendData,
} from "./backend";
import { LocalBackend } from "./localStore";
import { isLocalDemoMode } from "./demoSeed";
import { FirestoreBackend } from "./firestoreStore";
import { useThemePreference } from "@/hooks/useThemePreference";
import {
  cascadeModule,
  cascadeSemester,
  excludeCanvasRefs,
  excludeDeletedTask,
  liftCanvasRefs,
  liftExclusion,
  recordUserEdits,
  type CascadeIds,
  type ExclusionChange,
} from "./cascade";
import { SemesterProvider } from "./semesterContext";

// ---------- helpers (module scope, pure) ----------

function emptySnapshot(ready: boolean): DataSnapshot {
  return { ready, ...emptyData() };
}

/** Graphite --bg tokens as hex, for <meta name="theme-color">. Matches layout.tsx. */
const THEME_COLOR = { light: "#efeeea", dark: "#0f0e0c" } as const;

function definedProps<T extends object>(source: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(source) as Array<keyof T>) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

function upsertList<T extends { id: string }>(list: T[], items: T[]): T[] {
  const next = [...list];
  for (const item of items) {
    const index = next.findIndex((x) => x.id === item.id);
    if (index >= 0) next[index] = item;
    else next.push(item);
  }
  return next;
}

function withoutIds<T extends { id: string }>(list: T[], ids: ID[]): T[] {
  if (ids.length === 0) return list;
  const idSet = new Set(ids);
  return list.filter((item) => !idSet.has(item.id));
}

function removeCascade(snapshot: DataSnapshot, ids: CascadeIds): DataSnapshot {
  return {
    ...snapshot,
    semesters: withoutIds(snapshot.semesters, ids.semesters),
    modules: withoutIds(snapshot.modules, ids.modules),
    tasks: withoutIds(snapshot.tasks, ids.tasks),
    rules: withoutIds(snapshot.rules, ids.rules),
    slots: withoutIds(snapshot.slots, ids.slots),
    notes: withoutIds(snapshot.notes, ids.notes),
  };
}

function validateCollection<T extends { id: string }>(name: string, value: unknown): T[] {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid backup: "${name}" must be an array.`);
  }
  for (const item of value) {
    if (
      typeof item !== "object" ||
      item === null ||
      typeof (item as { id?: unknown }).id !== "string"
    ) {
      throw new Error(`Invalid backup: every entry in "${name}" must be an object with a string id.`);
    }
  }
  return value as T[];
}

function isMobileSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent ?? "";
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
  const isSafari =
    /Safari/.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|OPiOS|Android/.test(ua);
  return isIOS && isSafari;
}

function applyExclusion(snapshot: DataSnapshot, change: ExclusionChange): DataSnapshot {
  const { rule, settings } = change;
  return {
    ...snapshot,
    rules: rule ? snapshot.rules.map((r) => (r.id === rule.id ? rule : r)) : snapshot.rules,
    settings: settings ?? snapshot.settings,
  };
}

function persistExclusion(backend: Backend, change: ExclusionChange): Array<Promise<void>> {
  const writes: Array<Promise<void>> = [];
  if (change.rule) writes.push(backend.put("rules", { ...change.rule }));
  if (change.settings) writes.push(backend.putSettings(change.settings));
  return writes;
}

// ---------- contexts ----------

const AuthContext = createContext<AuthContextValue | null>(null);
const DataContext = createContext<DataContextValue | null>(null);

// ---------- provider ----------

export function AppProviders({ children }: { children: ReactNode }) {
  // `next dev` always runs against the seeded local store so localhost shows a
  // populated demo semester without touching real Firebase data. Set
  // NEXT_PUBLIC_USE_FIREBASE_IN_DEV=1 to test Firebase during development.
  const configured = isFirebaseConfigured() && !isLocalDemoMode();
  const mode: AuthContextValue["mode"] = configured ? "firebase" : "local";

  // ----- auth -----
  const [authLoading, setAuthLoading] = useState<boolean>(configured);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);

  useEffect(() => {
    if (!configured) return;
    const { auth } = getFirebase();
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setFirebaseUser(nextUser);
        setAuthLoading(false);
      },
      (error) => {
        console.error("[auth] onAuthStateChanged failed", error);
        setFirebaseUser(null);
        setAuthLoading(false);
      },
    );
    return unsubscribe;
  }, [configured]);

  const user = useMemo<AuthUser | null>(() => {
    if (!firebaseUser) return null;
    return {
      uid: firebaseUser.uid,
      displayName: firebaseUser.displayName,
      email: firebaseUser.email,
      photoURL: firebaseUser.photoURL,
    };
  }, [firebaseUser]);

  const signInWithGoogle = useCallback(async () => {
    if (!configured) return;
    const { auth } = getFirebase();
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code === "auth/popup-blocked" || isMobileSafari()) {
        await signInWithRedirect(auth, provider);
        return;
      }
      throw error;
    }
  }, [configured]);

  const signOut = useCallback(async () => {
    if (!configured) return;
    const { auth } = getFirebase();
    await firebaseSignOut(auth);
  }, [configured]);

  const authValue = useMemo<AuthContextValue>(
    () => ({
      mode,
      loading: configured ? authLoading : false,
      user,
      signInWithGoogle,
      signOut,
    }),
    [mode, configured, authLoading, user, signInWithGoogle, signOut],
  );

  // ----- data -----
  const [snapshot, setSnapshot] = useState<DataSnapshot>(() => emptySnapshot(false));
  const snapshotRef = useRef<DataSnapshot>(snapshot);
  const backendRef = useRef<Backend | null>(null);
  const localBackendRef = useRef<LocalBackend | null>(null);
  /** Summaries that reached a task after its pending item was gone, so Undo can take them out. */
  const lateSummariesRef = useRef(new Map<ID, { key: string; text: string }>());

  const apply = useCallback((updater: (prev: DataSnapshot) => DataSnapshot) => {
    const next = updater(snapshotRef.current);
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

  const uid = firebaseUser?.uid ?? null;

  useEffect(() => {
    let backend: Backend | null = null;

    if (!configured) {
      if (!localBackendRef.current) localBackendRef.current = new LocalBackend();
      backend = localBackendRef.current;
    } else if (authLoading) {
      backendRef.current = null;
      apply(() => emptySnapshot(false));
      return;
    } else if (uid) {
      backend = new FirestoreBackend(uid);
    } else {
      // Signed out in Firebase mode: the UI shows a sign-in screen.
      backendRef.current = null;
      apply(() => emptySnapshot(true));
      return;
    }

    const activeBackend = backend;
    backendRef.current = activeBackend;
    apply(() => emptySnapshot(false));

    const unsubscribe = activeBackend.subscribe((data: BackendData) => {
      if (backendRef.current !== activeBackend) return;
      apply(() => ({ ready: true, ...data }));
    });

    return () => {
      unsubscribe();
      if (backendRef.current === activeBackend) backendRef.current = null;
    };
  }, [configured, authLoading, uid, apply]);

  const actions = useMemo<DataActions>(() => {
    const backend = (): Backend | null => backendRef.current;

    // ----- semesters -----
    const addSemester: DataActions["addSemester"] = async (input) => {
      const semester: Semester = { ...input, id: newId(), createdAt: new Date().toISOString() };
      apply((prev) => ({ ...prev, semesters: [...prev.semesters, semester] }));
      const b = backend();
      if (b) await b.put("semesters", { ...semester });
      return semester;
    };

    const updateSemester: DataActions["updateSemester"] = async (id, patch) => {
      const prev = snapshotRef.current.semesters.find((s) => s.id === id);
      if (!prev) return;
      const updated: Semester = {
        ...prev,
        ...definedProps(patch),
        id: prev.id,
        createdAt: prev.createdAt,
      };
      apply((cur) => ({
        ...cur,
        semesters: cur.semesters.map((s) => (s.id === id ? updated : s)),
      }));
      const b = backend();
      if (b) await b.put("semesters", { ...updated });
    };

    const deleteSemester: DataActions["deleteSemester"] = async (id) => {
      const ids = cascadeSemester(snapshotRef.current, id);
      const pendingIds = snapshotRef.current.canvasPending
        .filter((item) => item.semesterId === id)
        .map((item) => item.id);
      apply((cur) => ({
        ...removeCascade(cur, ids),
        canvasPending: withoutIds(cur.canvasPending, pendingIds),
      }));
      const b = backend();
      if (b) {
        await Promise.all([
          b.removeMany("semesters", ids.semesters),
          b.removeMany("modules", ids.modules),
          b.removeMany("tasks", ids.tasks),
          b.removeMany("rules", ids.rules),
          b.removeMany("slots", ids.slots),
          b.removeMany("notes", ids.notes),
          b.removeMany("canvasPending", pendingIds),
        ]);
      }
    };

    // ----- modules -----
    const addModule: DataActions["addModule"] = async (input) => {
      const mod: Module = { ...input, id: newId(), createdAt: new Date().toISOString() };
      apply((prev) => ({ ...prev, modules: [...prev.modules, mod] }));
      const b = backend();
      if (b) await b.put("modules", { ...mod });
      return mod;
    };

    const updateModule: DataActions["updateModule"] = async (id, patch) => {
      const prev = snapshotRef.current.modules.find((m) => m.id === id);
      if (!prev) return;
      const updated: Module = {
        ...prev,
        ...definedProps(patch),
        id: prev.id,
        createdAt: prev.createdAt,
      };
      apply((cur) => ({
        ...cur,
        modules: cur.modules.map((m) => (m.id === id ? updated : m)),
      }));
      const b = backend();
      if (b) await b.put("modules", { ...updated });
    };

    const deleteModule: DataActions["deleteModule"] = async (id) => {
      const ids = cascadeModule(snapshotRef.current, id);
      const pendingUpdates = pendingWithoutModule(
        snapshotRef.current.canvasPending,
        id,
        new Date().toISOString(),
      );
      apply((cur) => ({
        ...removeCascade(cur, ids),
        canvasPending:
          pendingUpdates.length > 0
            ? upsertList(cur.canvasPending, pendingUpdates)
            : cur.canvasPending,
      }));
      const b = backend();
      if (b) {
        const writes: Array<Promise<void>> = [
          b.removeMany("semesters", ids.semesters),
          b.removeMany("modules", ids.modules),
          b.removeMany("tasks", ids.tasks),
          b.removeMany("rules", ids.rules),
          b.removeMany("slots", ids.slots),
          b.removeMany("notes", ids.notes),
        ];
        if (pendingUpdates.length > 0) {
          writes.push(b.putMany("canvasPending", pendingUpdates.map((item) => ({ ...item }))));
        }
        await Promise.all(writes);
      }
    };

    // ----- tasks -----
    const addTask: DataActions["addTask"] = async (input) => {
      const now = new Date().toISOString();
      const task: Task = { ...input, id: newId(), createdAt: now, updatedAt: now };
      apply((prev) => ({ ...prev, tasks: [...prev.tasks, task] }));
      const b = backend();
      if (b) await b.put("tasks", { ...task });
      return task;
    };

    const updateTask: DataActions["updateTask"] = async (id, patch) => {
      const prev = snapshotRef.current.tasks.find((t) => t.id === id);
      if (!prev) return;
      const now = new Date().toISOString();
      const defined = definedProps(patch);

      let completedAt =
        defined.completedAt !== undefined ? defined.completedAt : prev.completedAt;
      if (defined.status !== undefined && defined.status !== prev.status) {
        if (defined.status === "done") {
          completedAt = defined.completedAt !== undefined ? defined.completedAt : now;
        } else if (prev.status === "done") {
          completedAt = defined.completedAt !== undefined ? defined.completedAt : null;
        }
      }

      const updated: Task = recordUserEdits(prev, {
        ...prev,
        ...defined,
        id: prev.id,
        createdAt: prev.createdAt,
        updatedAt: now,
        completedAt,
      });
      apply((cur) => ({
        ...cur,
        tasks: cur.tasks.map((t) => (t.id === id ? updated : t)),
      }));
      const b = backend();
      if (b) await b.put("tasks", { ...updated });
    };

    const deleteTask: DataActions["deleteTask"] = async (id) => {
      const task = snapshotRef.current.tasks.find((t) => t.id === id);
      if (!task) return;
      const change = excludeDeletedTask(task, snapshotRef.current, new Date().toISOString());

      apply((cur) =>
        applyExclusion({ ...cur, tasks: cur.tasks.filter((t) => t.id !== id) }, change),
      );

      const b = backend();
      if (!b) return;
      // Queue both writes at once: Firestore only resolves on server ack, so
      // awaiting in between would hold the exclusion back while offline.
      await Promise.all([b.remove("tasks", id), ...persistExclusion(b, change)]);
    };

    const restoreTask: DataActions["restoreTask"] = async (task) => {
      const change = liftExclusion(task, snapshotRef.current, new Date().toISOString());

      apply((cur) =>
        applyExclusion({ ...cur, tasks: upsertList(cur.tasks, [task]) }, change),
      );

      const b = backend();
      if (!b) return;
      // Task first, so the exclusion is never lifted while the task is missing.
      await Promise.all([b.put("tasks", { ...task }), ...persistExclusion(b, change)]);
    };

    const bulkUpsertTasks: DataActions["bulkUpsertTasks"] = async (tasks) => {
      if (tasks.length === 0) return;
      apply((prev) => ({ ...prev, tasks: upsertList(prev.tasks, tasks) }));
      const b = backend();
      if (b) await b.putMany("tasks", tasks.map((t) => ({ ...t })));
    };

    const bulkDeleteTasks: DataActions["bulkDeleteTasks"] = async (ids) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      apply((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => !idSet.has(t.id)) }));
      const b = backend();
      if (b) await b.removeMany("tasks", ids);
    };

    // ----- Canvas pending items -----
    const saveCanvasPending: DataActions["saveCanvasPending"] = async (upsert, removeIds) => {
      if (upsert.length === 0 && removeIds.length === 0) return;
      apply((cur) => ({
        ...cur,
        canvasPending: upsertList(withoutIds(cur.canvasPending, removeIds), upsert),
      }));
      const b = backend();
      if (!b) return;
      await Promise.all([
        upsert.length > 0
          ? b.putMany("canvasPending", upsert.map((item) => ({ ...item })))
          : Promise.resolve(),
        removeIds.length > 0 ? b.removeMany("canvasPending", removeIds) : Promise.resolve(),
      ]);
    };

    const updateCanvasPending: DataActions["updateCanvasPending"] = async (id, patch) => {
      const prev = snapshotRef.current.canvasPending.find((item) => item.id === id);
      if (!prev) return;
      const updated = editPending(prev, definedProps(patch), new Date().toISOString());
      if (updated === prev) return;
      apply((cur) => ({
        ...cur,
        canvasPending: cur.canvasPending.map((item) => (item.id === id ? updated : item)),
      }));
      const b = backend();
      if (b) await b.put("canvasPending", { ...updated });
    };

    const setCanvasSimilar: DataActions["setCanvasSimilar"] = async (results) => {
      const byId = new Map(snapshotRef.current.canvasPending.map((item) => [item.id, item]));
      const changed: CanvasPendingItem[] = [];
      for (const result of results) {
        const item = byId.get(result.id);
        if (!item || item.updatedAt !== result.updatedAt) continue;
        if (
          item.similar?.key === result.key &&
          (item.similar?.taskId ?? null) === result.taskId
        ) {
          continue;
        }
        const next: CanvasPendingItem = {
          ...item,
          similar: { key: result.key, taskId: result.taskId },
        };
        byId.set(result.id, next);
        changed.push(next);
      }
      if (changed.length === 0) return;
      apply((cur) => ({ ...cur, canvasPending: upsertList(cur.canvasPending, changed) }));
      const b = backend();
      if (b) await b.putMany("canvasPending", changed.map((item) => ({ ...item })));
    };

    const setCanvasSummaries: DataActions["setCanvasSummaries"] = async (results) => {
      const snap = snapshotRef.current;
      const items: CanvasPendingItem[] = [];
      const tasks: Task[] = [];
      for (const { id, key, text } of results) {
        const item = snap.canvasPending.find((p) => p.id === id);
        if (item) {
          if (descriptionKey(item) === key) items.push({ ...item, summary: { key, text } });
          continue;
        }
        const task = findSuggestedTask(snap.tasks, id);
        if (!task || !text || task.notes.trim() !== "") continue;
        lateSummariesRef.current.set(id, { key, text });
        tasks.push({ ...task, notes: text, updatedAt: new Date().toISOString() });
      }
      if (items.length === 0 && tasks.length === 0) return;
      apply((cur) => ({
        ...cur,
        tasks: upsertList(cur.tasks, tasks),
        canvasPending: upsertList(cur.canvasPending, items),
      }));
      const b = backend();
      if (!b) return;
      await Promise.all([
        tasks.length > 0 ? b.putMany("tasks", tasks.map((t) => ({ ...t }))) : Promise.resolve(),
        items.length > 0
          ? b.putMany("canvasPending", items.map((i) => ({ ...i })))
          : Promise.resolve(),
      ]);
    };

    const addCanvasPending: DataActions["addCanvasPending"] = async (ids) => {
      if (ids.length === 0) return 0;
      const idSet = new Set(ids);
      const snap = snapshotRef.current;
      const items = snap.canvasPending.filter((item) => idSet.has(item.id));
      if (items.length === 0) return 0;
      const now = new Date().toISOString();
      const existing = new Set(snap.tasks.map((task) => task.id));
      const tasks: Task[] = [];
      for (const item of items) {
        if (existing.has(item.id)) continue;
        existing.add(item.id);
        tasks.push(pendingToTask(item, now));
      }
      const removeIds = items.map((item) => item.id);
      apply((cur) => ({
        ...cur,
        tasks: upsertList(cur.tasks, tasks),
        canvasPending: withoutIds(cur.canvasPending, removeIds),
      }));
      const b = backend();
      if (!b) return tasks.length;
      // Tasks first, so a pending item never disappears before its task exists.
      await Promise.all([
        tasks.length > 0
          ? b.putMany("tasks", tasks.map((task) => ({ ...task })))
          : Promise.resolve(),
        b.removeMany("canvasPending", removeIds),
      ]);
      return tasks.length;
    };

    const linkCanvasPending: DataActions["linkCanvasPending"] = async (id, taskId) => {
      const snap = snapshotRef.current;
      const item = snap.canvasPending.find((p) => p.id === id);
      const task = snap.tasks.find((t) => t.id === taskId);
      if (!item || !task) return;
      // Recorded as edits, so a later sync does not blank the filled details again.
      const updated = recordUserEdits(task, mergeIntoTask(task, item, new Date().toISOString()));
      apply((cur) => ({
        ...cur,
        tasks: cur.tasks.map((t) => (t.id === taskId ? updated : t)),
        canvasPending: cur.canvasPending.filter((p) => p.id !== id),
      }));
      const b = backend();
      if (!b) return;
      // Task first, so the link is never lost if the pending removal lands alone.
      await Promise.all([
        b.put("tasks", { ...updated }),
        b.remove("canvasPending", id),
      ]);
    };

    const dismissCanvasPending: DataActions["dismissCanvasPending"] = async (ids) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const snap = snapshotRef.current;
      const items = snap.canvasPending.filter((item) => idSet.has(item.id));
      if (items.length === 0) return;
      const removeIds = items.map((item) => item.id);
      const settings = excludeCanvasRefs(
        snap.settings,
        items.map((item) => item.ref),
      );
      apply((cur) => ({
        ...cur,
        settings: settings ?? cur.settings,
        canvasPending: withoutIds(cur.canvasPending, removeIds),
      }));
      const b = backend();
      if (!b) return;
      // Settings first, so a dismissed ref is never forgotten while its item is gone.
      await Promise.all([
        settings ? b.putSettings(settings) : Promise.resolve(),
        b.removeMany("canvasPending", removeIds),
      ]);
    };

    const restoreCanvasPending: DataActions["restoreCanvasPending"] = async (removed, before) => {
      if (removed.length === 0) return;
      const items = removed.map((item) => {
        const summary = lateSummariesRef.current.get(item.id);
        return summary ? { ...item, summary } : item;
      });
      const now = new Date().toISOString();
      const refs = items.map((item) => item.ref);
      const snap = snapshotRef.current;
      const changedTasks: Task[] = [];
      for (const task of snap.tasks) {
        const current = task.canvasRefs;
        if (!current?.some((ref) => refs.includes(ref))) continue;
        const remaining = current.filter((ref) => !refs.includes(ref));
        let next: Task = { ...task, updatedAt: now };
        if (before?.id === task.id) {
          for (const item of items) next = removeFilledDetails(next, before, item);
        }
        if (remaining.length > 0) next.canvasRefs = remaining;
        else delete next.canvasRefs;
        changedTasks.push(next);
      }
      const settings = liftCanvasRefs(snap.settings, refs);
      apply((cur) => ({
        ...cur,
        tasks: changedTasks.length > 0 ? upsertList(cur.tasks, changedTasks) : cur.tasks,
        settings: settings ?? cur.settings,
        canvasPending: upsertList(cur.canvasPending, items),
      }));
      const b = backend();
      if (!b) return;
      // Tasks and exclusion first, so items never come back while still linked or excluded.
      const writes: Array<Promise<void>> = [];
      if (changedTasks.length > 0) {
        writes.push(b.putMany("tasks", changedTasks.map((task) => ({ ...task }))));
      }
      if (settings) writes.push(b.putSettings(settings));
      writes.push(b.putMany("canvasPending", items.map((item) => ({ ...item }))));
      await Promise.all(writes);
    };

    // ----- notes -----
    const savePad: DataActions["savePad"] = async (moduleId, body) => {
      const mod = snapshotRef.current.modules.find((m) => m.id === moduleId);
      if (!mod) return;
      const now = new Date().toISOString();
      const id = padId(moduleId);
      const prev = snapshotRef.current.notes.find((n) => n.id === id);
      const pad: Note = {
        id,
        semesterId: mod.semesterId,
        moduleId,
        kind: "pad",
        title: "",
        body,
        week: null,
        taskIds: [],
        createdAt: prev?.createdAt ?? now,
        updatedAt: now,
      };
      apply((cur) => ({ ...cur, notes: upsertList(cur.notes, [pad]) }));
      const b = backend();
      if (b) await b.put("notes", { ...pad });
    };

    const addNote: DataActions["addNote"] = async (input, id) => {
      const now = new Date().toISOString();
      const note: Note = {
        ...input,
        id: id ?? newId(),
        kind: "note",
        createdAt: now,
        updatedAt: now,
      };
      apply((prev) => ({ ...prev, notes: [...prev.notes, note] }));
      const b = backend();
      if (b) await b.put("notes", { ...note });
      return note;
    };

    const updateNote: DataActions["updateNote"] = async (id, patch) => {
      const prev = snapshotRef.current.notes.find((n) => n.id === id);
      if (!prev) return;
      const now = new Date().toISOString();
      const updated: Note = {
        ...prev,
        ...definedProps(patch),
        id: prev.id,
        semesterId: prev.semesterId,
        moduleId: prev.moduleId,
        kind: prev.kind,
        createdAt: prev.createdAt,
        updatedAt: now,
      };
      apply((cur) => ({
        ...cur,
        notes: cur.notes.map((n) => (n.id === id ? updated : n)),
      }));
      const b = backend();
      if (b) await b.put("notes", { ...updated });
    };

    const deleteNote: DataActions["deleteNote"] = async (id) => {
      apply((cur) => ({ ...cur, notes: cur.notes.filter((n) => n.id !== id) }));
      const b = backend();
      if (b) await b.remove("notes", id);
    };

    const restoreNote: DataActions["restoreNote"] = async (note) => {
      apply((cur) => ({ ...cur, notes: upsertList(cur.notes, [note]) }));
      const b = backend();
      if (b) await b.put("notes", { ...note });
    };

    // ----- automation rules -----
    const addRule: DataActions["addRule"] = async (input) => {
      const now = new Date().toISOString();
      const rule: AutomationRule = { ...input, id: newId(), createdAt: now, updatedAt: now };
      apply((prev) => ({ ...prev, rules: [...prev.rules, rule] }));
      const b = backend();
      if (b) await b.put("rules", { ...rule });
      return rule;
    };

    const updateRule: DataActions["updateRule"] = async (id, patch) => {
      const prev = snapshotRef.current.rules.find((r) => r.id === id);
      if (!prev) return;
      const updated: AutomationRule = {
        ...prev,
        ...definedProps(patch),
        id: prev.id,
        createdAt: prev.createdAt,
        updatedAt: new Date().toISOString(),
      };
      apply((cur) => ({
        ...cur,
        rules: cur.rules.map((r) => (r.id === id ? updated : r)),
      }));
      const b = backend();
      if (b) await b.put("rules", { ...updated });
    };

    const deleteRule: DataActions["deleteRule"] = async (id, opts) => {
      const nowMs = Date.now();
      const prefix = `rule:${id}:`;
      const futureTaskIds: ID[] = [];

      if (opts?.deleteFutureTasks) {
        for (const t of snapshotRef.current.tasks) {
          if (!t.sourceRef || !t.sourceRef.startsWith(prefix)) continue;
          if (t.status === "done") continue;
          if (!t.due) continue;
          const dueMs = Date.parse(t.due);
          if (Number.isFinite(dueMs) && dueMs >= nowMs) futureTaskIds.push(t.id);
        }
      }

      const deleteSet = new Set(futureTaskIds);
      apply((cur) => ({
        ...cur,
        rules: cur.rules.filter((r) => r.id !== id),
        tasks:
          futureTaskIds.length > 0
            ? cur.tasks.filter((t) => !deleteSet.has(t.id))
            : cur.tasks,
      }));

      const b = backend();
      if (!b) return;
      await Promise.all([
        b.remove("rules", id),
        futureTaskIds.length > 0 ? b.removeMany("tasks", futureTaskIds) : Promise.resolve(),
      ]);
    };

    // ----- class slots -----
    const addSlot: DataActions["addSlot"] = async (input) => {
      const slot: ClassSlot = { ...input, id: newId(), createdAt: new Date().toISOString() };
      apply((prev) => ({ ...prev, slots: [...prev.slots, slot] }));
      const b = backend();
      if (b) await b.put("slots", { ...slot });
      return slot;
    };

    const updateSlot: DataActions["updateSlot"] = async (id, patch) => {
      const prev = snapshotRef.current.slots.find((s) => s.id === id);
      if (!prev) return;
      const updated: ClassSlot = {
        ...prev,
        ...definedProps(patch),
        id: prev.id,
        createdAt: prev.createdAt,
      };
      apply((cur) => ({
        ...cur,
        slots: cur.slots.map((s) => (s.id === id ? updated : s)),
      }));
      const b = backend();
      if (b) await b.put("slots", { ...updated });
    };

    const deleteSlot: DataActions["deleteSlot"] = async (id) => {
      apply((cur) => ({ ...cur, slots: cur.slots.filter((s) => s.id !== id) }));
      const b = backend();
      if (b) await b.remove("slots", id);
    };

    const bulkAddSlots: DataActions["bulkAddSlots"] = async (inputs) => {
      if (inputs.length === 0) return [];
      const now = new Date().toISOString();
      const slots: ClassSlot[] = inputs.map((input) => ({
        ...input,
        id: newId(),
        createdAt: now,
      }));
      apply((prev) => ({ ...prev, slots: [...prev.slots, ...slots] }));
      const b = backend();
      if (b) await b.putMany("slots", slots.map((s) => ({ ...s })));
      return slots;
    };

    // ----- settings -----
    const updateSettings: DataActions["updateSettings"] = async (patch) => {
      const prev = snapshotRef.current.settings;
      const defined = definedProps(patch);
      const canvasPatch =
        patch.canvas !== undefined ? definedProps(patch.canvas) : undefined;
      const aiPatch =
        patch.ai !== undefined ? definedProps(patch.ai) : undefined;
      const next: UserSettings = {
        ...prev,
        ...defined,
        canvas: canvasPatch ? { ...prev.canvas, ...canvasPatch } : { ...prev.canvas },
        ai: aiPatch ? { ...prev.ai, ...aiPatch } : { ...prev.ai },
      };
      apply((cur) => ({ ...cur, settings: next }));
      const b = backend();
      if (b) await b.putSettings(next);
    };

    // ----- backup -----
    const exportAll: DataActions["exportAll"] = async () => {
      const s = snapshotRef.current;
      return JSON.stringify(
        {
          version: 1,
          exportedAt: new Date().toISOString(),
          data: {
            semesters: s.semesters,
            modules: s.modules,
            tasks: s.tasks,
            rules: s.rules,
            slots: s.slots,
            canvasPending: s.canvasPending,
            notes: s.notes,
            settings: settingsForBackup(s.settings),
          },
        },
        null,
        2,
      );
    };

    const importAll: DataActions["importAll"] = async (json) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        throw new Error("Invalid backup: not valid JSON.");
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("Invalid backup: expected an object.");
      }
      const root = parsed as { version?: unknown; data?: unknown };
      if (root.version !== undefined && root.version !== 1) {
        throw new Error("Invalid backup: unsupported version.");
      }
      if (typeof root.data !== "object" || root.data === null || Array.isArray(root.data)) {
        throw new Error("Invalid backup: missing data object.");
      }
      const raw = root.data as Record<string, unknown>;
      const nextData: BackendData = {
        semesters: validateCollection<Semester>("semesters", raw.semesters),
        modules: validateCollection<Module>("modules", raw.modules),
        tasks: validateCollection<Task>("tasks", raw.tasks).map(normalizeTask),
        rules: validateCollection<AutomationRule>("rules", raw.rules),
        slots: validateCollection<ClassSlot>("slots", raw.slots),
        canvasPending: parseCanvasPendingList(raw.canvasPending),
        notes: parseNoteList(raw.notes),
        settings: settingsFromBackup(mergeSettings(raw.settings), snapshotRef.current.settings),
      };

      apply((cur) => ({ ...cur, ...nextData }));
      const b = backend();
      if (b) await b.replaceAll(nextData);
    };

    return {
      addSemester,
      updateSemester,
      deleteSemester,
      addModule,
      updateModule,
      deleteModule,
      addTask,
      updateTask,
      deleteTask,
      restoreTask,
      bulkUpsertTasks,
      bulkDeleteTasks,
      saveCanvasPending,
      updateCanvasPending,
      setCanvasSimilar,
      setCanvasSummaries,
      addCanvasPending,
      linkCanvasPending,
      dismissCanvasPending,
      restoreCanvasPending,
      savePad,
      addNote,
      updateNote,
      deleteNote,
      restoreNote,
      addRule,
      updateRule,
      deleteRule,
      addSlot,
      updateSlot,
      deleteSlot,
      bulkAddSlots,
      updateSettings,
      exportAll,
      importAll,
    };
  }, [apply]);

  const dataValue = useMemo<DataContextValue>(
    () => ({ ...snapshot, ...actions }),
    [snapshot, actions],
  );

  // ----- theme (device-local) -----
  const { theme } = useThemePreference();

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const root = document.documentElement;
    const media =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;

    const applyTheme = () => {
      const effective = theme === "system" ? (media?.matches ? "dark" : "light") : theme;
      root.dataset.theme = effective;
      // Keep the browser / installed-app chrome in step with an explicit theme choice.
      document
        .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
        .forEach((meta) => {
          meta.content = THEME_COLOR[effective];
        });
    };

    applyTheme();

    if (theme !== "system" || !media) return;
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", applyTheme);
      return () => media.removeEventListener("change", applyTheme);
    }
    if (typeof media.addListener === "function") {
      media.addListener(applyTheme);
      return () => media.removeListener(applyTheme);
    }
  }, [theme]);

  return (
    <AuthContext.Provider value={authValue}>
      <DataContext.Provider value={dataValue}>
        <SemesterProvider data={dataValue}>{children}</SemesterProvider>
      </DataContext.Provider>
    </AuthContext.Provider>
  );
}

// ---------- hooks ----------

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData must be used within <AppProviders>.");
  return ctx;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AppProviders>.");
  return ctx;
}
