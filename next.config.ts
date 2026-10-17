import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page of the CRM depends on the signed-in user and their account, so
  // pages render per request. Cache Components (static shells) is left off on purpose.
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
