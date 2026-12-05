import type { NextConfig } from "next";

// Vercel services route /api/(.*) directly to the backend via vercel.json.
// Only attach a Next.js rewrite for local/Docker dev when not building on Vercel.
const localBackendOrigin =
  process.env.INTERNAL_API_ORIGIN || (!process.env.VERCEL ? "http://localhost:8000" : "");

const nextConfig: NextConfig = {
  ...(process.env.NEXT_OUTPUT_STANDALONE === "true" ? { output: "standalone" as const } : {}),
  ...(localBackendOrigin
    ? {
        async rewrites() {
          return [
            {
              source: "/api/v1/:path*",
              destination: `${localBackendOrigin.replace(/\/$/, "")}/api/v1/:path*`,
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
