import { getAllShopItems } from "@/lib/catalog";

export const dynamic = "force-static";

const SITE_URL = "https://pplclimb.ing";

export default async function sitemap() {
  const now = new Date();
  const items = await getAllShopItems();

  const staticRoutes = [
    {
      url: SITE_URL,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/shop`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/videos`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
  ];

  const productRoutes = items.map((item) => ({
    url: `${SITE_URL}/shop/${item.slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.85,
  }));

  return [...staticRoutes, ...productRoutes];
}
