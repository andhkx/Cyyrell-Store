import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const pages: Array<{ path: string; priority: number; freq: "daily" | "weekly" | "monthly" }> = [
    { path: "/", priority: 1, freq: "daily" },
    { path: "/lacak", priority: 0.6, freq: "monthly" },
    { path: "/pasang", priority: 0.5, freq: "monthly" },
    { path: "/syarat-ketentuan", priority: 0.3, freq: "monthly" },
    { path: "/kebijakan-privasi", priority: 0.3, freq: "monthly" },
  ];
  return pages.map((p) => ({
    url: `${SITE_URL}${p.path}`,
    lastModified: now,
    changeFrequency: p.freq,
    priority: p.priority,
  }));
}
