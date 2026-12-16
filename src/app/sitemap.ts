import type { MetadataRoute } from "next";
import compro from "../generated/compro.json";
import { SITE_URL } from "./site";

type Site = { builtAt: string; pages: string[] };

export default function sitemap(): MetadataRoute.Sitemap {
  const subSites = Object.entries(compro as Record<string, Site>).flatMap(([site, { builtAt, pages }]) =>
    pages.map((page) => ({
      url: `${SITE_URL}/portfolio/${site}${page ? `/${page}` : ""}`,
      lastModified: new Date(builtAt),
      changeFrequency: "monthly" as const,
      priority: page ? 0.5 : 0.7,
    })),
  );
  return [
    { url: `${SITE_URL}/`, lastModified: new Date(), changeFrequency: "monthly", priority: 1 },
    { url: `${SITE_URL}/cv/Muhammad_Imam_Nurokhi_CV.pdf`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
    ...subSites,
  ];
}
