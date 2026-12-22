"use client";

import { useEffect, useState } from "react";
import { isLocalDemoMode } from "@/data/demoSeed";
import { useAuth, useData } from "@/data/provider";
import { fetchAiStatus } from "@/lib/ai/client";

export interface AiAvailableState {
  /** true while the allowlist status for the signed-in user is being fetched. */
  loading: boolean;
  /** Signed in with Firebase AND on the AI allowlist (gateway configured). */
  allowed: boolean;
  /** allowed AND the user has turned AI assist on in settings. */
  enabled: boolean;
}

/** Per-uid status cache: the allowlist check runs once per session per user. */
const statusCache = new Map<string, boolean>();
const inflight = new Map<string, Promise<boolean>>();

export function fetchStatusOnce(uid: string): Promise<boolean> {
  const cached = statusCache.get(uid);
  if (cached !== undefined) return Promise.resolve(cached);

  const pending = inflight.get(uid);
  if (pending) return pending;

  const request = fetchAiStatus()
    .then((available) => {
      if (available === null) return false;
      statusCache.set(uid, available);
      return available;
    })
    .finally(() => {
      inflight.delete(uid);
    });
  inflight.set(uid, request);
  return request;
}

/**
 * Reports whether AI assist is available and enabled for the current user.
 * Local mode / signed out -> allowed false, loading false.
 */
export function useAiAvailable(): AiAvailableState {
  const auth = useAuth();
  const data = useData();
  // Local demo mode (`next dev`) asks the server too; it only says yes when
  // AI_DEV_BYPASS=1 is set for local testing.
  const uid =
    auth.mode === "firebase" ? auth.user?.uid ?? null : isLocalDemoMode() ? "dev-local" : null;

  const [status, setStatus] = useState<{ uid: string; allowed: boolean } | null>(() => {
    if (!uid) return null;
    const cached = statusCache.get(uid);
    return cached === undefined ? null : { uid, allowed: cached };
  });

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    const check = () => {
      void fetchStatusOnce(uid).then((available) => {
        if (cancelled) return;
        setStatus({ uid, allowed: available });
      });
    };
    check();
    // A known answer comes from the cache. An unknown one is asked again.
    window.addEventListener("focus", check);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", check);
    };
  }, [uid]);

  const allowed = uid !== null && status !== null && status.uid === uid && status.allowed;
  const loading = uid !== null && (status === null || status.uid !== uid);
  const enabled = allowed && data.settings.ai.enabled;

  return { loading, allowed, enabled };
}
