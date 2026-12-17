// Remembers whether the Tasks filter panel is expanded, on this device (localStorage).

export const TASK_FILTER_PANEL_KEY = "semesterly:task-filter-panel";

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

function getDefaultStorage(): Storage | undefined {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? undefined;
  } catch {
    return undefined;
  }
}

export function loadTaskFilterPanelOpen(storage?: ReadStorage): boolean {
  const store = storage ?? getDefaultStorage();
  if (!store) return false;
  try {
    const raw = store.getItem(TASK_FILTER_PANEL_KEY);
    if (raw === null) return false;
    const parsed: unknown = JSON.parse(raw);
    return parsed === true;
  } catch {
    return false;
  }
}

export function saveTaskFilterPanelOpen(open: boolean, storage?: WriteStorage): void {
  const store = storage ?? getDefaultStorage();
  if (!store) return;
  try {
    store.setItem(TASK_FILTER_PANEL_KEY, JSON.stringify(open));
  } catch {
    // Best effort: storage may be unavailable or full.
  }
}
