// Server-side NUSMods API fetching. The share URL is parsed in the route and
// only validated academic years / module codes are ever used to build a URL —
// the client can never make the server fetch an arbitrary host.

const NUSMODS_API_ORIGIN = "https://api.nusmods.com";
const NUSMODS_CACHE_REVALIDATE_SECONDS = 86_400;
const MODULE_FETCH_CONCURRENCY = 4;

const ACAD_YEAR_RE = /^\d{4}-\d{4}$/;
const MODULE_CODE_RE = /^[A-Z0-9-]{4,12}$/;

export interface FetchedNusmodsModule {
  code: string;
  data: unknown;
}

export interface NusmodsFetchResult {
  fetched: FetchedNusmodsModule[];
  errors: string[];
}

export function isValidAcadYear(acadYear: string): boolean {
  return typeof acadYear === "string" && ACAD_YEAR_RE.test(acadYear);
}

export function isValidModuleCode(code: string): boolean {
  return typeof code === "string" && MODULE_CODE_RE.test(code);
}

/**
 * NUS academic year starts on 1 August:
 * Dec 2026 -> "2026-2027", Mar 2027 -> "2026-2027", Sep 2027 -> "2027-2028".
 */
export function deriveAcadYear(now: Date = new Date()): string {
  const year = now.getFullYear();
  const monthIndex = now.getMonth(); // 0 = Jan ... 7 = Aug ... 11 = Dec
  const startYear = monthIndex >= 7 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
}

/**
 * Build the NUSMods API URL for a module, or return null when either part is
 * not valid. This is the only place URLs to api.nusmods.com are constructed.
 */
export function buildNusmodsModuleUrl(acadYear: string, code: string): string | null {
  const normalisedCode = code.trim().toUpperCase();
  if (!isValidAcadYear(acadYear) || !isValidModuleCode(normalisedCode)) return null;
  return `${NUSMODS_API_ORIGIN}/v2/${acadYear}/modules/${normalisedCode}.json`;
}

type ModuleOutcome =
  | { ok: true; code: string; data: unknown }
  | { ok: false; error: string };

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(limit, items.length));
  const workers: Array<Promise<void>> = [];
  for (let w = 0; w < workerCount; w++) {
    workers.push(
      (async () => {
        while (true) {
          const index = nextIndex;
          nextIndex += 1;
          if (index >= items.length) return;
          results[index] = await fn(items[index], index);
        }
      })(),
    );
  }
  await Promise.all(workers);
  return results;
}

async function fetchOneModule(acadYear: string, rawCode: string): Promise<ModuleOutcome> {
  const code = rawCode.trim().toUpperCase();
  const url = buildNusmodsModuleUrl(acadYear, code);
  if (!url) {
    return { ok: false, error: `${code}: invalid module code` };
  }

  const init: RequestInit & { next?: { revalidate?: number } } = {
    headers: { Accept: "application/json" },
    next: { revalidate: NUSMODS_CACHE_REVALIDATE_SECONDS },
  };

  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    return { ok: false, error: `${code}: network error` };
  }

  if (res.status === 404) {
    return { ok: false, error: `${code}: not found for ${acadYear}` };
  }
  if (!res.ok) {
    return { ok: false, error: `${code}: request failed (HTTP ${res.status})` };
  }

  try {
    const data: unknown = await res.json();
    return { ok: true, code, data };
  } catch {
    return { ok: false, error: `${code}: invalid response` };
  }
}

/**
 * Fetch the raw NUSMods module JSON for each code (max 4 concurrent requests).
 * Per-module failures are collected in `errors` instead of failing the batch.
 */
export async function fetchNusmodsModules(
  acadYear: string,
  codes: readonly string[],
): Promise<NusmodsFetchResult> {
  if (!isValidAcadYear(acadYear)) {
    return { fetched: [], errors: [`Invalid academic year: ${acadYear}`] };
  }

  const outcomes = await mapWithConcurrency(
    codes,
    MODULE_FETCH_CONCURRENCY,
    (code): Promise<ModuleOutcome> => fetchOneModule(acadYear, code),
  );

  const fetched: FetchedNusmodsModule[] = [];
  const errors: string[] = [];
  for (const outcome of outcomes) {
    if (outcome.ok) fetched.push({ code: outcome.code, data: outcome.data });
    else errors.push(outcome.error);
  }
  return { fetched, errors };
}
