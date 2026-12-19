import { execSync } from "node:child_process";
import type { NextConfig } from "next";

// One id per deployed build. Vercel sets VERCEL_GIT_COMMIT_SHA, CI sets GITHUB_SHA,
// and local production builds fall back to the checked-out commit. It must be deterministic
// because Next may evaluate this file more than once during a build. Dev builds get none,
// so the update prompt stays off.
function resolveBuildId(): string | undefined {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA;
  if (sha) return sha.slice(0, 12);
  if (process.env.NODE_ENV !== "production") return undefined;
  try {
    return execSync("git rev-parse --short=12 HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim() || undefined;
  } catch {
    return undefined;
  }
}

const buildId = resolveBuildId();

const nextConfig: NextConfig = {
  devIndicators: false,
  // Inlined into client and server code; /api/version reports the server's copy so an
  // installed PWA can tell it is running an older build (see src/lib/updateCheck.ts).
  env: buildId ? { NEXT_PUBLIC_BUILD_ID: buildId } : {},
  // Version-skew protection: a client from an older deploy does a full reload instead
  // of a client navigation that would request chunks that no longer exist.
  // On Vercel, let the platform manage deploymentId / skew protection natively.
  ...(buildId && !process.env.VERCEL ? { deploymentId: buildId } : {}),
  experimental: {
    // Every page is a static client page, so a prefetched route stays valid until the
    // next deploy. The default 5 min meant an app left open re-fetched every tab.
    staleTimes: { static: 60 * 60 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      {
        source: "/calendar",
        destination: "/schedule",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
