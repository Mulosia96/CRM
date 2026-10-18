import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page of the CRM depends on the signed-in user and their account, so
  // pages render per request. Cache Components (static shells) is left off on purpose.
  experimental: {
    // Import files can be up to 10 MB (plus multipart overhead).
    serverActions: { bodySizeLimit: "11mb" },
  },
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
