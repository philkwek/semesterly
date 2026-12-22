export type AutosaveStatus = "idle" | "dirty" | "saving" | "saved" | "offline" | "error";

const STATUS_PRIORITY: Record<AutosaveStatus, number> = {
  idle: 0,
  saved: 1,
  dirty: 2,
  saving: 3,
  offline: 4,
  error: 5,
};

/** Combine two autosave statuses for one indicator: error wins, then in-progress, then saved. */
export function combineAutosaveStatus(
  first: AutosaveStatus,
  second: AutosaveStatus,
): AutosaveStatus {
  return STATUS_PRIORITY[first] >= STATUS_PRIORITY[second] ? first : second;
}

export interface AutosaveSnapshot {
  draft: string;
  status: AutosaveStatus;
}

export interface AutosaveControllerOptions {
  value: string;
  onSave: (value: string) => Promise<void>;
  delay?: number;
  isOnline?: () => boolean;
}

function defaultIsOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

/**
 * Framework-free autosave state machine.
 *
 * Saves may overlap: an older save finishing never marks a newer draft as
 * saved or resets newer typing, and a pending save never blocks a later one.
 */
export class AutosaveController {
  private draft: string;
  private externalValue: string;
  private status: AutosaveStatus = "idle";
  private delay: number;
  private onSave: (value: string) => Promise<void>;
  private isOnline: () => boolean;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private draftSeq = 0;
  private confirmedSeq = 0;
  private disposed = false;
  private readonly inFlight = new Map<number, string>();
  private readonly supersededValues = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private snapshot: AutosaveSnapshot;

  constructor(options: AutosaveControllerOptions) {
    this.draft = options.value;
    this.externalValue = options.value;
    this.onSave = options.onSave;
    this.delay = options.delay ?? 800;
    this.isOnline = options.isOnline ?? defaultIsOnline;
    this.snapshot = { draft: this.draft, status: this.status };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): AutosaveSnapshot => this.snapshot;

  readonly setOnSave = (onSave: (value: string) => Promise<void>): void => {
    this.onSave = onSave;
  };

  readonly setDelay = (delay: number): void => {
    if (this.delay === delay) return;
    this.delay = delay;
    if (this.timer !== null) this.schedule();
  };

  /** External value changed (store update or echo). */
  readonly setValue = (value: string): void => {
    if (this.disposed) return;
    if (value === this.externalValue) {
      // Activity can hide a component before an own-save echo syncs
      // externalValue. Once shown again with no unsaved edits, the prop is
      // authoritative, so adopt a value that differs from the draft.
      if (
        this.draftSeq !== this.confirmedSeq ||
        value === this.draft ||
        this.supersededValues.has(value)
      ) {
        return;
      }
      this.draft = value;
      this.clearTimer();
      this.status = "idle";
      this.emit();
      return;
    }
    this.externalValue = value;

    // Unsaved edits win, including while a save is in flight.
    if (this.draftSeq !== this.confirmedSeq) return;

    if (value === this.draft) return;

    // Ignore an echo from a save we already superseded with newer typing.
    if (this.supersededValues.has(value)) return;

    this.draft = value;
    this.clearTimer();
    this.status = "idle";
    this.emit();
  };

  readonly setDraft = (value: string): void => {
    if (this.disposed) return;
    if (value === this.draft) return;

    for (const inFlightValue of this.inFlight.values()) {
      this.supersededValues.add(inFlightValue);
    }

    this.draft = value;
    this.draftSeq += 1;
    this.status = "dirty";
    this.schedule();
    this.emit();
  };

  readonly flush = (): void => {
    if (this.disposed) return;
    this.clearTimer();
    this.saveLatest();
  };

  readonly retry = (): void => {
    if (this.disposed) return;
    this.clearTimer();
    this.saveLatest();
  };

  readonly dispose = (): void => {
    this.disposed = true;
    this.clearTimer();
    this.listeners.clear();
  };

  private schedule(): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.saveLatest();
    }, this.delay);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private checkOnline(): boolean {
    try {
      return this.isOnline() !== false;
    } catch {
      return true;
    }
  }

  private saveLatest(): void {
    if (this.disposed) return;
    if (this.draftSeq <= this.confirmedSeq) return;
    if (this.inFlight.has(this.draftSeq)) return;

    const seq = this.draftSeq;
    const value = this.draft;
    const online = this.checkOnline();

    this.inFlight.set(seq, value);
    this.status = online ? "saving" : "offline";
    this.emit();

    let result: Promise<void>;
    try {
      result = Promise.resolve(this.onSave(value));
    } catch (error) {
      result = Promise.reject(error);
    }

    result.then(
      () => this.handleResolve(seq),
      () => this.handleReject(seq),
    );
  }

  private handleResolve(seq: number): void {
    this.inFlight.delete(seq);
    if (this.disposed) return;

    if (seq === this.draftSeq) {
      if (seq > this.confirmedSeq) this.confirmedSeq = seq;
      this.forgetSupersededIfSettled();
      this.clearTimer();
      this.status = "saved";
      this.emit();
      return;
    }

    // An older save finished. Never mark newer text as saved.
    if (this.status === "error") return;
    this.forgetSupersededIfSettled();
    if (this.draftSeq <= this.confirmedSeq) return;

    if (this.inFlight.has(this.draftSeq)) {
      const nextStatus = this.checkOnline() ? "saving" : "offline";
      this.status = nextStatus;
      this.emit();
      return;
    }

    // A newer draft exists and is not being saved: stay dirty and save again.
    this.clearTimer();
    this.status = "dirty";
    this.emit();
    this.saveLatest();
  }

  private handleReject(seq: number): void {
    this.inFlight.delete(seq);
    if (this.disposed) return;

    if (seq === this.draftSeq) {
      this.status = "error";
      this.emit();
      return;
    }

    this.forgetSupersededIfSettled();

    // A stale failure must not mark newer typing as failed.
    if (this.status === "saving" && !this.inFlight.has(this.draftSeq)) {
      this.status = "dirty";
      this.emit();
    }
  }

  // Once everything is saved there are no echoes left to ignore; a match is a real remote edit.
  private forgetSupersededIfSettled(): void {
    if (this.inFlight.size === 0 && this.draftSeq === this.confirmedSeq) {
      this.supersededValues.clear();
    }
  }

  private emit(): void {
    if (this.snapshot.draft === this.draft && this.snapshot.status === this.status) return;
    this.snapshot = { draft: this.draft, status: this.status };
    for (const listener of [...this.listeners]) listener();
  }
}
