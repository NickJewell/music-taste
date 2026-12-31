import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dive route reads this while it's running, so it has to be uploaded alongside.
  outputFileTracingIncludes: { "/api/dive": ["./src/lib/dive/writing-guide.md"] },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
