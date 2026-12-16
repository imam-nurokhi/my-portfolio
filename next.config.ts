import type { NextConfig } from "next";
import compro from "./src/generated/compro.json";

// Company-profile sub-sites built by scripts/build-compro.mjs into
// public/portfolio/<site>/, one .html file per page.
const SITES = Object.entries(compro as Record<string, { pages: string[] }>);
const path = (site: string, page: string) => `/portfolio/${site}${page ? `/${page}` : ""}`;

const nextConfig: NextConfig = {
  async headers() {
    return SITES.map(([site]) => ({
      // Astro fingerprints these file names, so they never change in place.
      source: `/portfolio/${site}/_astro/:file*`,
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    }));
  },
  async redirects() {
    return [
      // The previous site lived at /portfolio.html; keep old links working.
      { source: "/portfolio.html", destination: "/", permanent: true },
      // One URL per page: /about.html and /index.html move to the clean URL.
      ...SITES.flatMap(([site, { pages }]) =>
        pages.map((page) => ({
          source: `/portfolio/${site}/${page || "index"}.html`,
          destination: path(site, page),
          permanent: true,
        })),
      ),
    ];
  },
  async rewrites() {
    return {
      // Serve the static portfolio page at the site root.
      beforeFiles: [{ source: "/", destination: "/index.html" }],
      // Clean URLs of the sub-sites map onto their .html files.
      afterFiles: SITES.flatMap(([site, { pages }]) =>
        pages.map((page) => ({ source: path(site, page), destination: `/portfolio/${site}/${page || "index"}.html` })),
      ),
      // Anything else under a sub-site gets that site's own page with a real 404.
      fallback: SITES.map(([site]) => ({ source: `/portfolio/${site}/:rest*`, destination: `/compro-404/${site}` })),
    };
  },
};

export default nextConfig;
