"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useCart } from "@/components/CartProvider";
import SiteHeader from "@/components/SiteHeader";
import StarryBackground from "@/components/StarryBackground";

import styles from "./page.module.css";
import himal from "./himalsmall.gif";

export default function ThanksPage() {
  const { clearCart } = useCart();

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      clearCart();
    });
    return () => cancelAnimationFrame(rafId);
  }, [clearCart]);

  return (
    <div className={styles.page}>
      <StarryBackground
        className={styles.backgroundCanvas}
        ascii
        starCount={15000}
        starFactor={6.5}
        starRadius={80}
        starDepth={50}
        starFade={false}
        resolution={0.22}
      />

      <SiteHeader showNav={false} />

      <main className={styles.main}>
        <div className={styles.card}>
          <div className={styles.gifFrame}>
            <Image
              src={himal}
              height={112}
              width={112}
              alt="himal dancing"
              unoptimized
            />
          </div>

          <h1 className={styles.title}>THANK YOU FOR YOUR ORDER</h1>

          <p className={styles.copy}>
            your payment went through and we&apos;re getting everything ready
          </p>
          <p className={styles.subcopy}>
            an email confirmation will be sent shortly, and tracking details
            will follow once it ships
          </p>
          <p className={styles.subcopy}>
            no takesies backsies (all sales are final, no returns accepted)
          </p>

          <div className={styles.actions}>
            <Link href="/shop" className={styles.actionBtn}>
              BACK TO SHOP
            </Link>
            <Link href="/videos" className={styles.actionBtn}>
              WATCH VIDEOS
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
