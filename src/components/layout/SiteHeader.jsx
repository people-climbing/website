"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/components/shop/CartProvider";
import PplTrioLogo from "@/components/layout/PplTrioLogo";
import { useCartCountFlicker, useEscapeKey } from "@/hooks/useBrowserState";
import styles from "./SiteHeader.module.css";

const NAV_ITEMS = [
  { href: "/videos", label: "VIDEOS" },
  // { href: "/blog", label: "BLOG" },
  { href: "/shop", label: "SHOP" },
];

/**
 * Shared navigation bar: top-aligned inline links on desktop, flipped to a
 * thumb-zone bottom bar on mobile with a full-screen glowing overlay menu.
 */
export default function SiteHeader({
  fixed = false,
  mobileGlass = false,
  showNav = true,
  showCart = false,
}) {
  const pathname = usePathname();
  const { totalCount, hydrated, isOpen: isCartOpen, toggleCart } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const { flickerState, handleFlickerEnd } = useCartCountFlicker(
    hydrated,
    totalCount,
    showCart
  );

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);

  useEscapeKey(menuOpen, closeMenu);

  // Close mobile menu on route change
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setMenuOpen(false);
    });
    return () => cancelAnimationFrame(rafId);
  }, [pathname]);

  // Close mobile menu when cart opens
  useEffect(() => {
    if (!isCartOpen) return;
    const rafId = requestAnimationFrame(() => {
      setMenuOpen(false);
    });
    return () => cancelAnimationFrame(rafId);
  }, [isCartOpen]);

  // Close mobile menu when resizing back to desktop
  useEffect(() => {
    if (!menuOpen) return;

    const mq = window.matchMedia("(min-width: 851px)");
    const handleMediaChange = (event) => {
      if (event.matches) {
        setMenuOpen(false);
      }
    };

    mq.addEventListener("change", handleMediaChange);
    return () => {
      mq.removeEventListener("change", handleMediaChange);
    };
  }, [menuOpen]);

  const headerClasses = [
    styles.header,
    fixed ? styles.fixed : "",
    mobileGlass ? styles.mobileGlass : "",
    menuOpen ? styles.headerOpen : "",
  ]
    .filter(Boolean)
    .join(" ");

  const handleCartClick = () => {
    setMenuOpen(false);
    toggleCart();
  };

  return (
    <>
      {/* Mobile full-screen glowing navigation overlay */}
      {showNav && (
        <div
          id="mobile-site-nav"
          className={styles.mobileOverlay}
          data-open={menuOpen}
          aria-hidden={!menuOpen}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setMenuOpen(false);
            }
          }}
        >
          <nav className={styles.mobileOverlayNav} aria-label="Mobile navigation">
            {NAV_ITEMS.map(({ href, label }, index) => {
              const isActive =
                pathname === href || pathname?.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  tabIndex={menuOpen ? undefined : -1}
                  onClick={() => setMenuOpen(false)}
                  className={`${styles.mobileOverlayLink} ${
                    isActive ? styles.mobileOverlayLinkActive : ""
                  }`}
                  style={{ "--item-idx": index }}
                  aria-current={isActive ? "page" : undefined}
                >
                  {label}
                </Link>
              );
            })}

            {showCart && (
              <button
                type="button"
                tabIndex={menuOpen ? undefined : -1}
                onClick={handleCartClick}
                className={`${styles.mobileOverlayLink} ${styles.mobileOverlayBtn} ${
                  isCartOpen ? styles.mobileOverlayLinkActive : ""
                }`}
                style={{ "--item-idx": NAV_ITEMS.length }}
                aria-expanded={isCartOpen}
              >
                <span
                  key={`overlay-cart-${flickerState.id}`}
                  className={`${styles.flickerWrap} ${
                    flickerState.active ? styles.crtFlicker : ""
                  }`}
                  onAnimationEnd={handleFlickerEnd}
                >
                  CART({totalCount})
                </span>
              </button>
            )}
          </nav>
        </div>
      )}

      <header className={headerClasses}>
        <PplTrioLogo />

        {showNav && (
          <>
            {/* Desktop / tablet inline navigation */}
            <nav className={styles.nav} aria-label="Primary">
              {NAV_ITEMS.map(({ href, label }) => {
                const isActive =
                  pathname === href || pathname?.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`${styles.navLink} ${
                      isActive ? styles.active : ""
                    }`}
                    aria-current={isActive ? "page" : undefined}
                  >
                    {label}
                  </Link>
                );
              })}
              {showCart && (
                <button
                  type="button"
                  onClick={handleCartClick}
                  className={`${styles.navLink} ${styles.cartBtn} ${
                    isCartOpen ? styles.active : ""
                  }`}
                  aria-expanded={isCartOpen}
                >
                  <span
                    key={`desktop-cart-${flickerState.id}`}
                    className={`${styles.flickerWrap} ${
                      flickerState.active ? styles.crtFlicker : ""
                    }`}
                    onAnimationEnd={handleFlickerEnd}
                  >
                    CART({totalCount})
                  </span>
                </button>
              )}
            </nav>

            {/* Mobile bottom bar menu trigger */}
            <div className={styles.mobileControls}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className={`${styles.navLink} ${styles.menuToggle} ${
                  menuOpen ? styles.active : ""
                }`}
                aria-expanded={menuOpen}
                aria-controls="mobile-site-nav"
                aria-label={
                  menuOpen ? "Close navigation menu" : "Open navigation menu"
                }
              >
                <span
                  key={
                    showCart ? `mobile-menu-${flickerState.id}` : "mobile-menu"
                  }
                  className={`${styles.flickerWrap} ${
                    showCart && flickerState.active ? styles.crtFlicker : ""
                  }`}
                  onAnimationEnd={showCart ? handleFlickerEnd : undefined}
                >
                  <span>{menuOpen ? "CLOSE" : "MENU"}</span>
                  {!menuOpen && showCart && totalCount > 0 && (
                    <span
                      className={styles.menuBadge}
                      aria-label={`${totalCount} items in cart`}
                    >
                      ({totalCount})
                    </span>
                  )}
                </span>
              </button>
            </div>
          </>
        )}
      </header>
    </>
  );
}
