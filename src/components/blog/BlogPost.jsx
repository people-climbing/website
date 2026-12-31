"use client";

import Link from "next/link";
import AsciiAura from "@/components/effects/AsciiAura";
import SiteHeader from "@/components/layout/SiteHeader";
import { CLIMBING_HOLDS } from "@/app/shop/climberAscii";
import {
  formatBlogDate,
  getBlogHoldIndex,
  getBlogPostPalette,
} from "@/config/blog";
import styles from "./BlogPost.module.css";

export default function BlogPost({
  post,
  postIndex = 0,
  totalPosts = 1,
  prevPost = null,
  nextPost = null,
}) {
  const palette = post.palette || getBlogPostPalette(post, postIndex);
  const holdAscii =
    CLIMBING_HOLDS[getBlogHoldIndex(post.slug, CLIMBING_HOLDS.length)];
  const counterLabel = `${String(postIndex + 1).padStart(2, "0")} / ${String(
    totalPosts
  ).padStart(2, "0")}`;

  const hasNeighbors = Boolean(prevPost || nextPost);

  return (
    <div
      className={styles.page}
      style={{
        "--accent-color": palette.accent || palette.ascii,
        "--wash-color": palette.wash,
      }}
    >
      {/* Ambient color wash + subtle ASCII aura matching ShopItem */}
      <div className={styles.ambientLayer} aria-hidden="true">
        <div className={styles.ambientColorWash} />
        <div className={styles.ambientAuraAnchor}>
          <AsciiAura
            active
            cols={58}
            rows={38}
            seed={postIndex * 1.61 + 0.42}
            color={palette.ascii}
            className={styles.ambientAura}
          />
        </div>
      </div>

      <SiteHeader mobileGlass showCart />

      <main className={styles.main}>
        <article className={styles.articlePanel}>
          <div className={styles.topBar}>
            <Link href="/blog" className={styles.backLink}>
              &lt;- ALL POSTS
            </Link>
            <span className={styles.counter}>{counterLabel}</span>
          </div>

          <header className={styles.header}>
            <pre className={styles.headerHold} aria-hidden="true">
              {holdAscii}
            </pre>

            <div className={styles.headerContent}>
              <h1 className={styles.title}>{post.title}</h1>
              {post.excerpt && (
                <p className={styles.excerpt}>{post.excerpt}</p>
              )}

              <div className={styles.meta}>
                {post.author && (
                  <span className={styles.author}>BY {post.author}</span>
                )}
                {post.date && (
                  <time className={styles.date} dateTime={post.date}>
                    {formatBlogDate(post.date)}
                  </time>
                )}
              </div>

              {post.tags?.length > 0 && (
                <div className={styles.tagList}>
                  {post.tags.map((tag) => (
                    <span key={tag} className={styles.tag}>
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </header>

          <div
            className={styles.content}
            dangerouslySetInnerHTML={{ __html: post.content }}
          />

          {hasNeighbors && (
            <footer className={styles.footer}>
              <nav className={styles.neighborNav} aria-label="Post navigation">
                {prevPost && (
                  <Link
                    href={`/blog/${prevPost.slug}`}
                    className={`${styles.neighborBtn} ${styles.neighborPrev}`}
                  >
                    <span className={styles.neighborLabel}>
                      &lt;- PREVIOUS
                    </span>
                    <span className={styles.neighborTitle}>
                      {prevPost.title}
                    </span>
                  </Link>
                )}

                {nextPost && (
                  <Link
                    href={`/blog/${nextPost.slug}`}
                    className={`${styles.neighborBtn} ${styles.neighborNext}`}
                  >
                    <span className={styles.neighborLabel}>NEXT -&gt;</span>
                    <span className={styles.neighborTitle}>
                      {nextPost.title}
                    </span>
                  </Link>
                )}
              </nav>
            </footer>
          )}
        </article>
      </main>
    </div>
  );
}
