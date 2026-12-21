import { getAllShopItems } from "@/lib/catalog";
// import { getAllPosts } from "@/lib/blog";

export const dynamic = "force-static";

const SITE_URL = "https://pplclimb.ing";

export default async function sitemap() {
  const now = new Date();
  const items = await getAllShopItems();
  // const posts = getAllPosts();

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
    // {
    //   url: `${SITE_URL}/blog`,
    //   lastModified: now,
    //   changeFrequency: "weekly",
    //   priority: 0.8,
    // },
  ];

  const productRoutes = items.map((item) => ({
    url: `${SITE_URL}/shop/${item.slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.85,
  }));

  // const blogRoutes = posts.map((post) => ({
  //   url: `${SITE_URL}/blog/${post.slug}`,
  //   lastModified: post.date ? new Date(post.date) : now,
  //   changeFrequency: "monthly",
  //   priority: 0.75,
  // }));

  return [...staticRoutes, ...productRoutes];
}
