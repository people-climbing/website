"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getShopItemBySlug } from "@/config/shop";

const CART_STORAGE_KEY = "ppl_cart_v1";
const VALID_SIZES = new Set(["small", "medium", "large", "xlarge"]);
const MAX_LINE_QUANTITY = 10;

const CartContext = createContext(null);

function parsePriceCents(price) {
  const numeric = Number.parseFloat(String(price || "").replace(/[^0-9.]/g, ""));
  if (Number.isNaN(numeric) || numeric < 0) return 0;
  return Math.round(numeric * 100);
}

function sanitizeCartItems(raw) {
  if (!Array.isArray(raw)) return [];
  const merged = new Map();

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const slug = typeof entry.slug === "string" ? entry.slug : "";
    const size = typeof entry.size === "string" ? entry.size : "";
    const qty = Number.parseInt(entry.quantity, 10);

    if (!getShopItemBySlug(slug) || !VALID_SIZES.has(size)) continue;
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const key = `${slug}:${size}`;
    const prevQty = merged.get(key)?.quantity || 0;
    merged.set(key, {
      slug,
      size,
      quantity: Math.min(MAX_LINE_QUANTITY, prevQty + qty),
    });
  }

  return Array.from(merged.values());
}

function readStoredCart() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    return raw ? sanitizeCartItems(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function writeStoredCart(items) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Shared cart state persisted to localStorage across static GitHub Pages routes.
 */
export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setItems(readStoredCart());
    });

    const handleStorage = (event) => {
      if (event.key === CART_STORAGE_KEY) {
        setItems(readStoredCart());
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const openCart = useCallback(() => {
    setCheckoutError(null);
    setIsOpen(true);
  }, []);

  const closeCart = useCallback(() => {
    setIsOpen(false);
  }, []);

  const addItem = useCallback(({ slug, size, quantity = 1 }) => {
    const item = getShopItemBySlug(slug);
    const parsedQty = Number.parseInt(quantity, 10);
    if (!item || item.available === false || !VALID_SIZES.has(size)) return;
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) return;

    setCheckoutError(null);
    setItems((prev) => {
      const next = [...prev];
      const existingIdx = next.findIndex(
        (entry) => entry.slug === slug && entry.size === size
      );

      if (existingIdx >= 0) {
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: Math.min(
            MAX_LINE_QUANTITY,
            next[existingIdx].quantity + parsedQty
          ),
        };
      } else {
        next.push({
          slug,
          size,
          quantity: Math.min(MAX_LINE_QUANTITY, parsedQty),
        });
      }

      writeStoredCart(next);
      return next;
    });
    setIsOpen(true);
  }, []);

  const updateQuantity = useCallback((slug, size, quantity) => {
    const parsedQty = Number.parseInt(quantity, 10);
    setCheckoutError(null);
    setItems((prev) => {
      const next =
        !Number.isFinite(parsedQty) || parsedQty <= 0
          ? prev.filter(
              (entry) => !(entry.slug === slug && entry.size === size)
            )
          : prev.map((entry) =>
              entry.slug === slug && entry.size === size
                ? {
                    ...entry,
                    quantity: Math.min(MAX_LINE_QUANTITY, parsedQty),
                  }
                : entry
            );
      writeStoredCart(next);
      return next;
    });
  }, []);

  const removeItem = useCallback((slug, size) => {
    setCheckoutError(null);
    setItems((prev) => {
      const next = prev.filter(
        (entry) => !(entry.slug === slug && entry.size === size)
      );
      writeStoredCart(next);
      return next;
    });
  }, []);

  const clearCart = useCallback(() => {
    setCheckoutError(null);
    setItems([]);
    writeStoredCart([]);
  }, []);

  const detailedItems = useMemo(() => {
    return items
      .map((entry) => {
        const product = getShopItemBySlug(entry.slug);
        if (!product) return null;
        const unitCents = parsePriceCents(product.price);
        return {
          ...entry,
          product,
          unitCents,
          lineCents: unitCents * entry.quantity,
        };
      })
      .filter(Boolean);
  }, [items]);

  const itemCount = useMemo(
    () => detailedItems.reduce((sum, entry) => sum + entry.quantity, 0),
    [detailedItems]
  );

  const subtotalCents = useMemo(
    () => detailedItems.reduce((sum, entry) => sum + entry.lineCents, 0),
    [detailedItems]
  );

  const checkout = useCallback(async () => {
    if (detailedItems.length === 0 || isCheckingOut) return;

    const apiBase = (process.env.NEXT_PUBLIC_CHECKOUT_API_URL || "")
      .trim()
      .replace(/\/+$/, "");
    if (!apiBase) {
      setCheckoutError(
        "checkout backend url is not configured yet (NEXT_PUBLIC_CHECKOUT_API_URL)."
      );
      return;
    }

    setIsCheckingOut(true);
    setCheckoutError(null);

    try {
      const res = await fetch(`${apiBase}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: detailedItems.map(({ slug, size, quantity }) => ({
            slug,
            size,
            quantity,
          })),
          cancelUrl: window.location.href,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.url) {
        throw new Error(payload?.error || "failed to create checkout session");
      }

      window.location.assign(payload.url);
    } catch (err) {
      setCheckoutError(err?.message || "unable to start checkout");
      setIsCheckingOut(false);
    }
  }, [detailedItems, isCheckingOut]);

  const value = useMemo(
    () => ({
      items: detailedItems,
      itemCount,
      subtotalCents,
      isOpen,
      isCheckingOut,
      checkoutError,
      openCart,
      closeCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      checkout,
    }),
    [
      detailedItems,
      itemCount,
      subtotalCents,
      isOpen,
      isCheckingOut,
      checkoutError,
      openCart,
      closeCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      checkout,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}
