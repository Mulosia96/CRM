import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // MJML reads its own files at runtime (uglify-js, html-minifier) and nodemailer opens sockets: both stay
  // plain Node.js packages instead of being bundled (they run in the email worker and in server code).
  serverExternalPackages: ["mjml", "nodemailer", "@react-pdf/renderer"],
  // The legal pages and the guide read their Markdown files at request time: ship them with the server.
  outputFileTracingIncludes: { "/*": ["./docs/legale/**/*.md", "./docs/guida/**/*.md", "./docs/report.md", "./docs/vendite.md", "./docs/automazioni.md"] },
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
