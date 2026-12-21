import fs from "fs";
import path from "path";
import matter from "gray-matter";
import { marked } from "marked";
import { getBlogPostPalette } from "@/config/blog";

const postsDirectory = path.join(process.cwd(), "content", "blog");

function normalizeDate(rawDate) {
  if (!rawDate) return "";
  if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
    return rawDate.toISOString().slice(0, 10);
  }
  return String(rawDate).trim();
}

function normalizeTags(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  return rawTags
    .map((tag) => String(tag || "").trim())
    .filter(Boolean);
}

/**
 * Get all blog posts with metadata sorted by date (newest first)
 * @returns {Array} Array of blog post objects with metadata
 */
export function getAllPosts() {
  if (!fs.existsSync(postsDirectory)) {
    return [];
  }

  const fileNames = fs.readdirSync(postsDirectory);
  const allPostsData = fileNames
    .filter((fileName) => fileName.endsWith(".md"))
    .map((fileName) => {
      const slug = fileName.replace(/\.md$/, "");
      const fullPath = path.join(postsDirectory, fileName);
      const fileContents = fs.readFileSync(fullPath, "utf8");
      const { data } = matter(fileContents);

      return {
        slug,
        title: data.title || "Untitled",
        date: normalizeDate(data.date),
        excerpt: data.excerpt || "",
        author: data.author || "",
        tags: normalizeTags(data.tags),
        palette: getBlogPostPalette({ slug, palette: data.palette }),
      };
    });

  return allPostsData.sort((a, b) => {
    if (a.date === b.date) {
      return a.slug.localeCompare(b.slug);
    }
    return a.date < b.date ? 1 : -1;
  });
}

/**
 * Get a single blog post by slug with full HTML content
 * @param {string} slug - The slug of the blog post
 * @returns {Object|null} Blog post object with metadata and HTML content
 */
export function getPostBySlug(slug) {
  if (!slug || !/^[a-zA-Z0-9_-]+$/.test(slug)) {
    return null;
  }

  const fullPath = path.resolve(postsDirectory, `${slug}.md`);
  if (!fullPath.startsWith(`${path.resolve(postsDirectory)}${path.sep}`)) {
    return null;
  }

  if (!fs.existsSync(fullPath)) {
    return null;
  }

  const fileContents = fs.readFileSync(fullPath, "utf8");
  const { data, content } = matter(fileContents);
  const htmlContent = marked.parse(content);

  return {
    slug,
    title: data.title || "Untitled",
    date: normalizeDate(data.date),
    excerpt: data.excerpt || "",
    author: data.author || "",
    tags: normalizeTags(data.tags),
    palette: getBlogPostPalette({ slug, palette: data.palette }),
    content: htmlContent,
  };
}

/**
 * Get a blog post along with its list index and prev/next neighbors.
 * @param {string} slug
 */
export function getPostContext(slug) {
  const post = getPostBySlug(slug);
  if (!post) return null;

  const allPosts = getAllPosts();
  const index = allPosts.findIndex((entry) => entry.slug === slug);
  const totalPosts = allPosts.length;

  const prevPost = index > 0 ? allPosts[index - 1] : null;
  const nextPost =
    index !== -1 && index < totalPosts - 1 ? allPosts[index + 1] : null;

  return {
    post,
    index: index === -1 ? 0 : index,
    totalPosts: Math.max(1, totalPosts),
    prevPost,
    nextPost,
  };
}
