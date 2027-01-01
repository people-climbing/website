"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/components/shop/CartProvider";
import PplTrioLogo from "@/components/layout/PplTrioLogo";
import {
  useCartCountFlicker,
  useEscapeKey,
  useMediaQuery,
} from "@/hooks/useBrowserState";
import styles from "./SiteHeader.module.css";

const DESKTOP_MEDIA_QUERY = "(min-width: 851px)";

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
  const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY);
  const [menuOpen, setMenuOpen] = useState(false);
  const prevPathnameRef = useRef(pathname);
  const { flickerState, handleFlickerEnd } = useCartCountFlicker(
    hydrated,
    totalCount,
    showCart
  );

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);

  useEscapeKey(menuOpen, closeMenu);

  // Close mobile menu on route change (only schedule RAF if menu is open)
  useEffect(() => {
    if (prevPathnameRef.current === pathname) return;
    prevPathnameRef.current = pathname;
    if (!menuOpen) return;
    const rafId = requestAnimationFrame(() => {
      setMenuOpen(false);
    });
    return () => cancelAnimationFrame(rafId);
  }, [pathname, menuOpen]);

  // Close mobile menu when cart opens or viewport resizes back to desktop
  useEffect(() => {
    if (!menuOpen || (!isCartOpen && !isDesktop)) return;
    const rafId = requestAnimationFrame(() => {
      setMenuOpen(false);
    });
    return () => cancelAnimationFrame(rafId);
  }, [menuOpen, isCartOpen, isDesktop]);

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

  const renderNavEntries = (isMobileOverlay) => (
    <>
      {NAV_ITEMS.map(({ href, label }, index) => {
        const isActive =
          pathname === href || pathname?.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            tabIndex={isMobileOverlay && !menuOpen ? -1 : undefined}
            onClick={isMobileOverlay ? closeMenu : undefined}
            className={
              isMobileOverlay
                ? `${styles.mobileOverlayLink} ${
                    isActive ? styles.mobileOverlayLinkActive : ""
                  }`
                : `${styles.navLink} ${isActive ? styles.active : ""}`
            }
            style={isMobileOverlay ? { "--item-idx": index } : undefined}
            aria-current={isActive ? "page" : undefined}
          >
            {label}
          </Link>
        );
      })}

      {showCart && (
        <button
          type="button"
          tabIndex={isMobileOverlay && !menuOpen ? -1 : undefined}
          onClick={handleCartClick}
          className={
            isMobileOverlay
              ? `${styles.mobileOverlayLink} ${styles.mobileOverlayBtn} ${
                  isCartOpen ? styles.mobileOverlayLinkActive : ""
                }`
              : `${styles.navLink} ${styles.cartBtn} ${
                  isCartOpen ? styles.active : ""
                }`
          }
          style={
            isMobileOverlay ? { "--item-idx": NAV_ITEMS.length } : undefined
          }
          aria-expanded={isCartOpen}
        >
          <span
            key={`${isMobileOverlay ? "overlay" : "desktop"}-cart-${flickerState.id}`}
            className={`${styles.flickerWrap} ${
              flickerState.active ? "ppl-crt-flicker" : ""
            }`}
            onAnimationEnd={handleFlickerEnd}
          >
            CART({totalCount})
          </span>
        </button>
      )}
    </>
  );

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
            {renderNavEntries(true)}
          </nav>
        </div>
      )}

      <header className={headerClasses}>
        <PplTrioLogo />

        {showNav && (
          <>
            {/* Desktop / tablet inline navigation */}
            <nav className={styles.nav} aria-label="Primary">
              {renderNavEntries(false)}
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
                    showCart && flickerState.active ? "ppl-crt-flicker" : ""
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
