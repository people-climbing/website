import Link from "next/link";
import styles from "./PplTrioLogo.module.css";

const REST_POSE = [
  " o    o    o ",
  "<p>  <p>  <l>",
  "/ \\  / \\  / \\",
].join("\n");

const SPOTTING_POSE = [
  "\\o/  \\o/  \\o/",
  " p    p    l ",
  "/ \\  / \\  / \\",
].join("\n");

/**
 * Header brand mark featuring three tiny ASCII figures spelling "p p l":
 * all chalking up at rest and spotting on hover.
 */
export default function PplTrioLogo({ href = "/", className = "" }) {
  return (
    <Link
      href={href}
      className={`${styles.logo} ${className}`.trim()}
      aria-label="PPL home"
    >
      <pre className={`${styles.art} ${styles.rest}`} aria-hidden="true">
        {REST_POSE}
      </pre>
      <pre className={`${styles.art} ${styles.spotting}`} aria-hidden="true">
        {SPOTTING_POSE}
      </pre>
    </Link>
  );
}
