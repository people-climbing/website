"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import AsciiAura from "@/components/effects/AsciiAura";
import SiteHeader from "@/components/layout/SiteHeader";
import { CLIMBING_HOLDS } from "@/app/shop/climberAscii";
import {
  formatBlogDate,
  getBlogHoldIndex,
  getBlogPostPalette,
} from "@/config/blog";
import styles from "./BlogIndex.module.css";

export default function BlogIndex({ posts = [] }) {
  const enrichedPosts = useMemo(
    () =>
      posts.map((post, idx) => {
        const palette = post.palette || getBlogPostPalette(post, idx);
        const holdAscii =
          CLIMBING_HOLDS[getBlogHoldIndex(post.slug, CLIMBING_HOLDS.length)];
        return {
          ...post,
          palette,
          holdAscii,
          seed: idx * 1.61 + 0.42,
          indexLabel: String(idx + 1).padStart(2, "0"),
        };
      }),
    [posts]
  );

  const [hoveredSlug, setHoveredSlug] = useState(null);
  const [lastHoveredSlug, setLastHoveredSlug] = useState(
    () => enrichedPosts[0]?.slug || null
  );
  const [auraOrigin, setAuraOrigin] = useState({ x: "50vw", y: "42vh" });

  const activePost =
    enrichedPosts.find((p) => p.slug === (hoveredSlug || lastHoveredSlug)) ||
    enrichedPosts[0] ||
    null;

  const handleEnter = (slug, event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setAuraOrigin({
      x: `${Math.round(rect.left + rect.width * 0.28)}px`,
      y: `${Math.round(rect.top + rect.height / 2)}px`,
    });
    setHoveredSlug(slug);
    setLastHoveredSlug(slug);
  };

  const handleLeave = (slug) => {
    setHoveredSlug((prev) => (prev === slug ? null : prev));
  };

  const countLabel = `${String(enrichedPosts.length).padStart(2, "0")} ${
    enrichedPosts.length === 1 ? "ENTRY" : "ENTRIES"
  }`;

  return (
    <div className={styles.page}>
      {/* Full-viewport hover wash + expanding ASCII aura matching ShopGrid */}
      {activePost && (
        <div
          className={styles.viewportOverlay}
          data-visible={hoveredSlug !== null}
          style={{
            "--hover-color": activePost.palette.wash,
            "--aura-x": auraOrigin.x,
            "--aura-y": auraOrigin.y,
          }}
          aria-hidden="true"
        >
          <div className={styles.viewportColorWash} />
          <div key={lastHoveredSlug} className={styles.viewportAuraAnchor}>
            <AsciiAura
              active={hoveredSlug !== null}
              cols={60}
              rows={38}
              seed={activePost.seed}
              color={activePost.palette.ascii}
              className={styles.viewportAura}
            />
          </div>
        </div>
      )}

      <SiteHeader mobileGlass showCart />

      <main className={styles.main}>
        <div className={styles.headerBar}>
          <div className={styles.headingGroup}>
            <h1 className={styles.heading}>BLOG</h1>
            <span className={styles.subtitle}>{"// PPL CLIMBING"}</span>
          </div>
          <span className={styles.count}>{countLabel}</span>
        </div>

        {enrichedPosts.length === 0 ? (
          <div className={styles.emptyCard}>
            <p className={styles.emptyText}>NO ENTRIES YET</p>
            <Link href="/shop" className={styles.emptyAction}>
              VISIT SHOP -&gt;
            </Link>
          </div>
        ) : (
          <div className={styles.postList}>
            {enrichedPosts.map((post) => {
              const isHovered = hoveredSlug === post.slug;
              return (
                <article
                  key={post.slug}
                  className={styles.postItem}
                  data-hovered={isHovered}
                  style={{
                    "--accent-color": post.palette.accent,
                    "--wash-color": post.palette.wash,
                  }}
                >
                  <Link
                    href={`/blog/${post.slug}`}
                    className={styles.postCard}
                    onMouseEnter={(e) => handleEnter(post.slug, e)}
                    onMouseLeave={() => handleLeave(post.slug)}
                    onFocus={(e) => handleEnter(post.slug, e)}
                    onBlur={() => handleLeave(post.slug)}
                  >
                    <div className={styles.holdSpecimen} aria-hidden="true">
                      <pre className={styles.holdAscii}>{post.holdAscii}</pre>
                    </div>

                    <div className={styles.postBody}>
                      <div className={styles.metaRow}>
                        <span className={styles.postIndex}>
                          {post.indexLabel}
                        </span>
                        {post.date && (
                          <time className={styles.postDate} dateTime={post.date}>
                            {formatBlogDate(post.date)}
                          </time>
                        )}
                        {post.author && (
                          <span className={styles.postAuthor}>
                            BY {post.author}
                          </span>
                        )}
                      </div>

                      <h2 className={styles.postTitle}>{post.title}</h2>

                      {post.excerpt && (
                        <p className={styles.postExcerpt}>{post.excerpt}</p>
                      )}

                      <div className={styles.cardFooter}>
                        {post.tags?.length > 0 ? (
                          <div className={styles.tagList}>
                            {post.tags.map((tag) => (
                              <span key={tag} className={styles.tag}>
                                #{tag}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className={styles.slugHint}>
                            /{post.slug}
                          </span>
                        )}
                        <span className={styles.readCue}>READ -&gt;</span>
                      </div>
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
