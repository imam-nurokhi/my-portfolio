import type { MetadataRoute } from "next";
import { SITE_URL } from "./site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, lastModified: new Date(), changeFrequency: "monthly", priority: 1 },
    { url: `${SITE_URL}/cv/Muhammad_Imam_Nurokhi_CV.pdf`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
  ];
}
