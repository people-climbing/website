"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/components/CartProvider";
import PplTrioLogo from "@/components/PplTrioLogo";
import styles from "./SiteHeader.module.css";

const NAV_ITEMS = [
  { href: "/shop", label: "SHOP" },
  { href: "/videos", label: "VIDEOS" },
];

/**
 * Shared top navigation bar with the ASCII "p p l" trio mark on the left
 * and normalized uppercase links on the right.
 */
export default function SiteHeader({
  fixed = false,
  mobileGlass = false,
  showNav = true,
  showCart = false,
}) {
  const pathname = usePathname();
  const { totalCount, isOpen, toggleCart } = useCart();

  const headerClasses = [
    styles.header,
    fixed ? styles.fixed : "",
    mobileGlass ? styles.mobileGlass : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <header className={headerClasses}>
      <PplTrioLogo />
      {showNav && (
        <nav className={styles.nav} aria-label="Primary">
          {NAV_ITEMS.map(({ href, label }) => {
            const isActive =
              pathname === href || pathname?.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`${styles.navLink} ${isActive ? styles.active : ""}`}
                aria-current={isActive ? "page" : undefined}
              >
                {label}
              </Link>
            );
          })}
          {showCart && (
            <button
              type="button"
              onClick={toggleCart}
              className={`${styles.navLink} ${styles.cartBtn} ${
                isOpen ? styles.active : ""
              }`}
              aria-expanded={isOpen}
            >
              CART ({totalCount})
            </button>
          )}
        </nav>
      )}
    </header>
  );
}
