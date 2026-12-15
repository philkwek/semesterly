// GET /api/nusmods?acadYear=2026-2027&url=<encoded share url>
// Server-side proxy for the NUSMods API: parses the share URL, fetches module
// data (cached for 24h, at most 4 concurrent requests) and maps it into the
// app's import DTO. Only validated module codes are ever fetched.

import type { NextRequest } from "next/server";
import type { NusmodsImportResponse, NusmodsModuleDTO } from "@/lib/types";
import { mapNusmodsModule, parseNusmodsShareUrl } from "@/lib/nusmods";
import {
  deriveAcadYear,
  fetchNusmodsModules,
  isValidAcadYear,
} from "@/lib/server/nusmodsFetch";

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` / `revalidate` are not supported. This GET
// handler reads query params (runtime data), so it runs per request while the
// upstream NUSMods fetches use `next.revalidate` caching.

function json(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest): Promise<Response> {
  const params = request.nextUrl.searchParams;

  const shareUrl = params.get("url");
  if (!shareUrl || shareUrl.trim().length === 0) {
    return json({ error: "invalid_input", message: "Missing 'url' query parameter" }, 400);
  }

  const parsed = parseNusmodsShareUrl(shareUrl.trim());
  if (!parsed) {
    return json(
      { error: "invalid_url", message: "Could not parse the NUSMods share URL" },
      400,
    );
  }

  const acadYearParam = params.get("acadYear");
  let acadYear: string;
  if (acadYearParam !== null && acadYearParam.trim().length > 0) {
    acadYear = acadYearParam.trim();
    if (!isValidAcadYear(acadYear)) {
      return json(
        { error: "invalid_acad_year", message: "acadYear must be in the form 2026-2027" },
        400,
      );
    }
  } else {
    acadYear = deriveAcadYear();
  }

  const entries = Object.entries(parsed.selections).map(([rawCode, selection]) => ({
    code: rawCode.trim().toUpperCase(),
    selection,
  }));
  const codes = entries.map((entry) => entry.code);

  const { fetched, errors } = await fetchNusmodsModules(acadYear, codes);

  const dataByCode = new Map<string, unknown>();
  for (const item of fetched) {
    if (!dataByCode.has(item.code)) dataByCode.set(item.code, item.data);
  }

  const modules: NusmodsModuleDTO[] = [];
  for (const entry of entries) {
    if (!dataByCode.has(entry.code)) continue;
    const rawModule = dataByCode.get(entry.code);
    try {
      modules.push(mapNusmodsModule(rawModule, parsed.semester, entry.selection));
    } catch {
      errors.push(`${entry.code}: could not read module data`);
    }
  }

  const response: NusmodsImportResponse = {
    acadYear,
    semester: parsed.semester,
    modules,
    errors,
  };
  return json(response, 200);
}
