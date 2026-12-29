"use client";

import styles from "./PageHint.module.css";

/**
 * Standardized helper / control hint overlay shared across interactive 3D pages.
 */
export default function PageHint({
  children,
  mobileOnly = false,
  offset = "default",
}) {
  const classes = [
    styles.hint,
    mobileOnly ? styles.mobileOnly : "",
    offset === "belowHud" ? styles.belowHud : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <p className={classes} aria-hidden="true">
      {children}
    </p>
  );
}
