"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { loadStripe } from "@stripe/stripe-js";
import PhotoSwipeLightbox from "photoswipe/lightbox";
import "photoswipe/style.css";

import styles from "./ShopItem.module.css";

const stripeKey = process.env.NEXT_PUBLIC_STRIPE_KEY;
const stripePromise = stripeKey ? loadStripe(stripeKey) : null;

const SIZES = ["small", "medium", "large", "xlarge"];

/**
 * Interactive product detail view with PhotoSwipe gallery and Stripe checkout.
 */
export default function ShopItem({ item, backHref = "/shop", backLabel = "← shop" }) {
  const [size, setSize] = useState(null);
  const [quantity, setQuantity] = useState(1);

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

  const checkout = async () => {
    if (!isAvailable) return;
    const priceId = size ? item.priceMap?.[size] : null;
    if (!priceId || Number.isNaN(quantity) || !stripePromise) return;
    const stripe = await stripePromise;
    if (!stripe) return;

    await stripe.redirectToCheckout({
      lineItems: [
        {
          price: priceId,
          quantity,
        },
      ],
      mode: "payment",
      shippingAddressCollection: { allowedCountries: ["US"] },
      successUrl: `${window.location.origin}/thanks`,
      cancelUrl: window.location.href,
    });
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
              onClick={() => setSize(sizeOption)}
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
          defaultValue="1"
          min="1"
          max="10"
          onChange={(e) => setQuantity(e.target.valueAsNumber)}
        />
        <button type="button" onClick={checkout} disabled={!isAvailable}>
          {isAvailable ? "checkout" : "unavailable"}
        </button>

        {backHref && (
          <nav className={styles.nav}>
            <Link href={backHref} className={styles.backLink}>
              {backLabel}
            </Link>
          </nav>
        )}
      </div>
    </div>
  );
}
