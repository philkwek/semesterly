// Remembers which task groups the user collapsed, on this device (localStorage).

export const COLLAPSED_GROUPS_KEY = "semesterly:collapsed-groups";

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

function getDefaultStorage(): Storage | undefined {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? undefined;
  } catch {
    return undefined;
  }
}

export function loadCollapsedGroups(storage?: ReadStorage): Set<string> {
  const store = storage ?? getDefaultStorage();
  if (!store) return new Set();
  try {
    const raw = store.getItem(COLLAPSED_GROUPS_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

export function saveCollapsedGroups(groups: ReadonlySet<string>, storage?: WriteStorage): void {
  const store = storage ?? getDefaultStorage();
  if (!store) return;
  try {
    store.setItem(COLLAPSED_GROUPS_KEY, JSON.stringify([...groups]));
  } catch {
    // Best effort: storage may be unavailable or full.
  }
}
