"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import PhotoSwipeLightbox from "photoswipe/lightbox";
import "photoswipe/style.css";

import { useCart } from "@/context/CartContext";
import styles from "./ShopItem.module.css";

const SIZES = ["small", "medium", "large", "xlarge"];

/**
 * Interactive product detail view with PhotoSwipe gallery and multi-item cart controls.
 */
export default function ShopItem({ item, backHref = "/shop", backLabel = "← shop" }) {
  const { itemCount, openCart, addItem } = useCart();
  const [size, setSize] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [sizeError, setSizeError] = useState(null);

  useEffect(() => {
    let lightbox = new PhotoSwipeLightbox({
      gallery: "#gallery",
      children: "a",
      pswpModule: () => import("photoswipe"),
    });
    lightbox.init();

    return () => {
      lightbox.destroy();
      lightbox = null;
    };
  }, []);

  const isAvailable = item.available !== false;

  const handleAddToCart = () => {
    if (!isAvailable) return;
    if (!size) {
      setSizeError("select a size first");
      return;
    }
    const safeQty =
      Number.isFinite(quantity) && quantity >= 1 ? Math.min(10, quantity) : 1;
    setSizeError(null);
    addItem({ slug: item.slug, size, quantity: safeQty });
  };

  const isTwoUp = item.images.length === 2;

  return (
    <div className={styles.container}>
      <div
        className={`${styles["image-container"]} ${
          isTwoUp ? styles["two-up"] : ""
        }`}
        id="gallery"
      >
        {item.images.map((img, index) => (
          <a
            key={`${img.src}-${index}`}
            href={img.href}
            data-pswp-src={img.pswpSrc}
            data-pswp-width={img.width}
            data-pswp-height={img.height}
            data-cropped={img.cropped ? "true" : undefined}
            target="_blank"
            rel="noreferrer"
          >
            <img
              className={index === 0 ? styles.image : undefined}
              src={img.src}
              alt={img.alt || item.title}
            />
          </a>
        ))}
      </div>

      <div className={styles["info-container"]}>
        <h1>{item.price}</h1>
        <h2>{item.title}</h2>
        <br />
        <p>{item.description}</p>
        <br />
        <h2>sizing info</h2>
        <p>{item.sizingInfo}</p>
        <br />
        <h2>size</h2>
        <div className={styles["size-options"]}>
          {SIZES.map((sizeOption) => (
            <span
              key={sizeOption}
              onClick={() => {
                setSize(sizeOption);
                setSizeError(null);
              }}
              className={`${styles.option} ${
                size === sizeOption ? styles.selected : ""
              }`}
            >
              {sizeOption}
            </span>
          ))}
        </div>
        <br />
        <br />
        <h2>quantity</h2>
        <input
          type="number"
          inputMode="numeric"
          value={Number.isNaN(quantity) ? "" : quantity}
          min="1"
          max="10"
          onChange={(e) => {
            const val = e.target.valueAsNumber;
            setQuantity(Number.isNaN(val) ? NaN : Math.max(1, Math.min(10, val)));
          }}
        />
        {sizeError && (
          <p className={styles.sizeError} role="alert">
            {sizeError}
          </p>
        )}
        <button type="button" onClick={handleAddToCart} disabled={!isAvailable}>
          {isAvailable ? "add to cart" : "unavailable"}
        </button>

        <nav className={styles.nav}>
          {backHref && (
            <Link href={backHref} className={styles.backLink}>
              {backLabel}
            </Link>
          )}
          <button
            type="button"
            onClick={openCart}
            className={styles.cartNavButton}
          >
            cart ({itemCount})
          </button>
        </nav>
      </div>
    </div>
  );
}
