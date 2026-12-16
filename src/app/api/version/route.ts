// GET /api/version
// Returns the build id of the currently deployed build so installed PWAs can
// detect when a newer build is available and prompt the user to reload.
// Never cached.

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const buildId = process.env.NEXT_PUBLIC_BUILD_ID ?? null;
  return Response.json(
    { buildId },
    { headers: { "Cache-Control": "no-store" } },
  );
}
