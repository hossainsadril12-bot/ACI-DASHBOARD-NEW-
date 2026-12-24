import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Only the server image needs the small self-contained build (Dockerfile). Dev, tests and next start stay as they are.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  cacheComponents: true,
  partialPrefetching: true,
  // pdfkit 0.21 bundles its standard fonts as JS modules; it stays external only so pdfkit and fontkit are not bundled into the route.
  serverExternalPackages: ["pdfkit"],
  // The PDF fonts are read with fs; make sure a standalone build copies them. Keys are picomatch route globs,
  // so the brackets of the dynamic segments are escaped.
  outputFileTracingIncludes: { "/api/download/\\[page\\]/\\[format\\]": ["./assets/fonts/**"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; frame-src https://maps.google.com https://www.google.com" },
        ],
      },
      {
        // A site photo by id: nothing but the image itself. Every matching entry applies, and for a key both set the
        // later one wins, so this must come after "/:path*", which still gives the photo its other security headers.
        // Next sets these before the route handler runs and keeps them over the handler's own.
        source: "/api/ooh/photos/:id",
        headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'" }],
      },
    ];
  },
  experimental: {
    // Server action bodies are buffered before any action code (and its admin check) runs, so keep this small.
    // Uploads (up to 60 MB) do not use actions: they go through /api/uploads/preview and /publish, which check the admin first.
    serverActions: { bodySizeLimit: "4mb" },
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
