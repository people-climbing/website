import BlogIndex from "@/components/blog/BlogIndex";
import { getAllPosts } from "@/lib/blog";

const BLOG_DESCRIPTION =
  "field notes, essays, and thoughts on rock climbing and bouldering from ppl climbing.";

export const metadata = {
  title: "blog",
  description: BLOG_DESCRIPTION,
  alternates: {
    canonical: "/blog",
  },
  openGraph: {
    type: "website",
    url: "/blog",
    title: "ppl - blog",
    description: BLOG_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "ppl - blog",
    description: BLOG_DESCRIPTION,
  },
};

export default function BlogPage() {
  const posts = getAllPosts();
  return <BlogIndex posts={posts} />;
}
