import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/lacak", "/pasang", "/syarat-ketentuan", "/kebijakan-privasi"],
        disallow: ["/api/", "/cyyrell", "/cyyrell-login", "/order/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
