import { notFound } from "next/navigation";
import BlogPost from "@/components/blog/BlogPost";
import { getAllPosts, getPostContext } from "@/lib/blog";

const SITE_URL = "https://pplclimb.ing";

export function generateStaticParams() {
  const posts = getAllPosts();
  return posts.map((post) => ({
    slug: post.slug,
  }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const context = getPostContext(slug);

  if (!context) {
    return {
      title: "post not found",
      robots: { index: false, follow: false },
    };
  }

  const { post } = context;
  const upperTitle = post.title.toUpperCase();
  const fullTitle = `ppl - ${upperTitle}`;
  const description =
    post.excerpt || `${post.title} — field notes from ppl climbing.`;
  const canonical = `/blog/${post.slug}`;

  return {
    title: upperTitle,
    description,
    alternates: {
      canonical,
    },
    openGraph: {
      type: "article",
      url: canonical,
      title: fullTitle,
      description,
      ...(post.date ? { publishedTime: post.date } : {}),
      ...(post.author ? { authors: [post.author] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
    },
  };
}

function buildBlogPostJsonLd(post) {
  const url = `${SITE_URL}/blog/${post.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt || post.title,
    url,
    ...(post.date ? { datePublished: post.date } : {}),
    ...(post.author
      ? {
          author: {
            "@type": "Person",
            name: post.author,
          },
        }
      : {}),
    publisher: {
      "@type": "Organization",
      name: "ppl climbing",
      url: SITE_URL,
    },
  };
}

export default async function BlogPostPage({ params }) {
  const { slug } = await params;
  const context = getPostContext(slug);

  if (!context) {
    notFound();
  }

  const jsonLd = buildBlogPostJsonLd(context.post);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <BlogPost
        post={context.post}
        postIndex={context.index}
        totalPosts={context.totalPosts}
        prevPost={context.prevPost}
        nextPost={context.nextPost}
      />
    </>
  );
}
