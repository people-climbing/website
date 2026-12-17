export const dynamic = "force-static";

export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/checkout", "/thanks"],
      },
    ],
    sitemap: "https://pplclimb.ing/sitemap.xml",
  };
}
