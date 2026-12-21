"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useCart } from "@/components/CartProvider";
import styles from "./CartDrawer.module.css";

function formatMoney(amount) {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

/**
 * Cav Empt-inspired translucent cart panel styled in the shop's dark theme.
 */
export default function CartDrawer() {
  const {
    items,
    hydrated,
    totalCount,
    subtotal,
    isOpen,
    checkoutError,
    isCheckingOut,
    closeCart,
    updateQuantity,
    removeItem,
    clearCart,
    checkout,
  } = useCart();

  const prevTotalCountRef = useRef(null);
  const [flickerState, setFlickerState] = useState({ active: false, id: 0 });

  useEffect(() => {
    if (!hydrated) return;
    if (!isOpen) {
      prevTotalCountRef.current = totalCount;
      const rafId = requestAnimationFrame(() => {
        setFlickerState((prev) =>
          prev.active ? { ...prev, active: false } : prev
        );
      });
      return () => cancelAnimationFrame(rafId);
    }
    if (prevTotalCountRef.current === null) {
      prevTotalCountRef.current = totalCount;
      return;
    }
    if (prevTotalCountRef.current === totalCount) return;
    prevTotalCountRef.current = totalCount;

    const rafId = requestAnimationFrame(() => {
      setFlickerState((prev) => ({ active: true, id: prev.id + 1 }));
    });
    const clearTimer = window.setTimeout(() => {
      setFlickerState((prev) =>
        prev.active ? { ...prev, active: false } : prev
      );
    }, 520);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(clearTimer);
    };
  }, [hydrated, isOpen, totalCount]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        closeCart();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closeCart]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.backdrop}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeCart();
        }
      }}
    >
      <aside
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
      >
      <div className={styles.header}>
        <span
          key={`drawer-cart-${flickerState.id}`}
          className={`${styles.heading} ${
            flickerState.active ? styles.crtFlicker : ""
          }`}
          onAnimationEnd={() =>
            setFlickerState((prev) =>
              prev.active ? { ...prev, active: false } : prev
            )
          }
        >
          CART ({totalCount})
        </span>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={closeCart}
          aria-label="Close cart"
        >
          ×
        </button>
      </div>

      <div className={styles.body}>
        {items.length === 0 ? (
          <p className={styles.empty}>YOUR CART IS EMPTY</p>
        ) : (
          <ul className={styles.list}>
            {items.map((item) => (
              <li key={item.key} className={styles.row}>
                {item.image && (
                  <Link
                    href={`/shop/${item.slug}`}
                    className={styles.thumbLink}
                    onClick={closeCart}
                  >
                    <Image
                      src={item.image}
                      alt={item.title}
                      width={60}
                      height={60}
                      className={styles.thumb}
                    />
                  </Link>
                )}

                <div className={styles.details}>
                  <div className={styles.rowTop}>
                    <Link
                      href={`/shop/${item.slug}`}
                      className={styles.itemTitle}
                      onClick={closeCart}
                    >
                      {item.title}
                    </Link>
                    <span className={styles.linePrice}>
                      {formatMoney(item.unitPrice * item.quantity)}
                    </span>
                  </div>

                  <span className={styles.itemSize}>
                    {item.styleLabel &&
                    !String(item.title || "")
                      .toLowerCase()
                      .includes(String(item.styleLabel).toLowerCase())
                      ? `${item.styleLabel} // ${item.sizeLabel}`
                      : item.sizeLabel}
                  </span>

                  <div className={styles.rowControls}>
                    <div className={styles.qtyBox}>
                      <button
                        type="button"
                        className={styles.qtyBtn}
                        onClick={() => updateQuantity(item.key, -1)}
                        aria-label={`Decrease ${item.title} quantity`}
                      >
                        -
                      </button>
                      <span className={styles.qtyVal}>{item.quantity}</span>
                      <button
                        type="button"
                        className={styles.qtyBtn}
                        onClick={() => updateQuantity(item.key, 1)}
                        disabled={item.quantity >= (item.maxQuantity ?? 10)}
                        aria-label={`Increase ${item.title} quantity`}
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      className={styles.removeBtn}
                      onClick={() => removeItem(item.key)}
                    >
                      REMOVE
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {items.length > 0 && (
        <div className={styles.footer}>
          <div className={styles.subtotalRow}>
            <span>SUBTOTAL</span>
            <span className={styles.subtotalAmount}>
              {formatMoney(subtotal)}
            </span>
          </div>

          {checkoutError && (
            <p className={styles.error} role="alert">
              {checkoutError}
            </p>
          )}

          <button
            type="button"
            className={styles.checkoutBtn}
            onClick={checkout}
            disabled={isCheckingOut}
          >
            {isCheckingOut ? "REDIRECTING..." : "CHECKOUT"}
          </button>

          <button
            type="button"
            className={styles.clearBtn}
            onClick={clearCart}
          >
            CLEAR CART
          </button>
        </div>
      )}
      </aside>
    </div>
  );
}
