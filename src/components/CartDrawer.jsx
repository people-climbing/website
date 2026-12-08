"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useCart } from "@/context/CartContext";
import styles from "./CartDrawer.module.css";

function formatUsd(cents) {
  const dollars = cents / 100;
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
}

/**
 * Slide-over multi-item shopping cart connected to Stripe Checkout Sessions.
 */
export default function CartDrawer() {
  const {
    items,
    itemCount,
    subtotalCents,
    isOpen,
    isCheckingOut,
    checkoutError,
    closeCart,
    updateQuantity,
    removeItem,
    checkout,
  } = useCart();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeCart();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closeCart]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.backdrop}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeCart();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="shopping cart"
    >
      <aside className={styles.drawer}>
        <div className={styles.header}>
          <h2 className={styles.heading}>cart ({itemCount})</h2>
          <button
            type="button"
            onClick={closeCart}
            className={styles.closeBtn}
            aria-label="close cart"
          >
            close
          </button>
        </div>

        {items.length === 0 ? (
          <div className={styles.empty}>
            <p>your cart is empty</p>
            <Link href="/shop" onClick={closeCart} className={styles.shopLink}>
              browse shop
            </Link>
          </div>
        ) : (
          <>
            <ul className={styles.list}>
              {items.map(({ slug, size, quantity, product, lineCents }) => {
                const thumb =
                  product.images[0]?.shopSrc || product.images[0]?.src;
                return (
                  <li key={`${slug}:${size}`} className={styles.row}>
                    {thumb && (
                      <Link
                        href={`/shop/${slug}`}
                        onClick={closeCart}
                        className={styles.thumbWrap}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={thumb}
                          alt={product.title}
                          className={styles.thumb}
                        />
                      </Link>
                    )}

                    <div className={styles.details}>
                      <div className={styles.rowTop}>
                        <Link
                          href={`/shop/${slug}`}
                          onClick={closeCart}
                          className={styles.itemTitle}
                        >
                          {product.title}
                        </Link>
                        <span className={styles.linePrice}>
                          {formatUsd(lineCents)}
                        </span>
                      </div>

                      <p className={styles.sizeLabel}>size: {size}</p>

                      <div className={styles.controls}>
                        <div className={styles.qtyBox}>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(slug, size, quantity - 1)
                            }
                            aria-label={`decrease ${product.title} quantity`}
                          >
                            -
                          </button>
                          <span>{quantity}</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(slug, size, quantity + 1)
                            }
                            aria-label={`increase ${product.title} quantity`}
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(slug, size)}
                          className={styles.removeBtn}
                        >
                          remove
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className={styles.footer}>
              <div className={styles.subtotalRow}>
                <span>subtotal</span>
                <span>{formatUsd(subtotalCents)}</span>
              </div>
              <p className={styles.note}>
                shipping calculated at stripe checkout (us only)
              </p>

              {checkoutError && (
                <p className={styles.error} role="alert">
                  {checkoutError}
                </p>
              )}

              <button
                type="button"
                onClick={checkout}
                disabled={isCheckingOut}
                className={styles.checkoutBtn}
              >
                {isCheckingOut ? "redirecting..." : "checkout"}
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
