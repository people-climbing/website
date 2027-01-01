"use client";

import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import CartDrawer from "@/components/shop/CartDrawer";
import { usePageTransition } from "@/components/layout/PageTransition";
import StarryBackground from "@/components/effects/StarryBackground";
import {
  buildCartItemKey,
  formatMoney,
  parseUnitPrice,
  resolveMaxCartQty,
} from "@/lib/cartUtils";
import { normalizeSizeValue } from "@/lib/shopItemUtils";

const STORAGE_KEY = "ppl-cart-v1";
const SIZE_STORAGE_KEY = "ppl-selected-size-v1";
const hasStripeKey = Boolean(process.env.NEXT_PUBLIC_STRIPE_KEY);
const checkoutApiUrl = process.env.NEXT_PUBLIC_CHECKOUT_API_URL
  ?.trim()
  .replace(/\/+$/, "");

const STARRY_WRAPPER_STYLE = {
  position: "fixed",
  inset: 0,
  zIndex: 0,
  background: "#000000",
  pointerEvents: "none",
  filter: "none",
  textShadow: "none",
};

const STARRY_CANVAS_STYLE = {
  width: "100%",
  height: "100%",
  opacity: 0.78,
  filter: "none",
  textShadow: "none",
};

const StaticStarryBackdrop = memo(function StaticStarryBackdrop() {
  return (
    <div aria-hidden="true" style={STARRY_WRAPPER_STYLE}>
      <StarryBackground
        style={STARRY_CANVAS_STYLE}
        starCount={1875}
        starFactor={6.5}
        resolution={0.22}
      />
    </div>
  );
});

const CartContext = createContext(null);
const CartOpenContext = createContext(false);

export { formatMoney };

function sanitizeHydratedCartItems(raw) {
  if (!Array.isArray(raw)) return [];
  const seenKeys = new Set();
  const valid = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const slug = typeof entry.slug === "string" ? entry.slug.trim() : "";
    const title = typeof entry.title === "string" ? entry.title.trim() : "";
    const size = normalizeSizeValue(entry.size);
    const rawQty = Number(entry.quantity);
    if (!slug || !title || !size || !Number.isFinite(rawQty) || rawQty < 1) {
      continue;
    }

    const style =
      typeof entry.style === "string" && entry.style.trim()
        ? entry.style.trim()
        : null;
    const key =
      typeof entry.key === "string" && entry.key.trim()
        ? entry.key.trim()
        : buildCartItemKey(slug, size, style);
    if (seenKeys.has(key)) continue;

    const maxQuantity =
      typeof entry.maxQuantity === "number" &&
      Number.isFinite(entry.maxQuantity) &&
      entry.maxQuantity >= 0
        ? entry.maxQuantity
        : null;
    const cap = resolveMaxCartQty(maxQuantity, null);
    if (cap <= 0) continue;

    const quantity = Math.max(1, Math.min(cap, Math.floor(rawQty)));
    const unitPrice =
      typeof entry.unitPrice === "number" &&
      Number.isFinite(entry.unitPrice) &&
      entry.unitPrice >= 0
        ? entry.unitPrice
        : parseUnitPrice(entry.price);
    const price =
      typeof entry.price === "string" && entry.price.trim()
        ? entry.price
        : formatMoney(unitPrice);

    seenKeys.add(key);
    valid.push({
      key,
      slug,
      title,
      price,
      unitPrice,
      style,
      styleLabel:
        typeof entry.styleLabel === "string" && entry.styleLabel.trim()
          ? entry.styleLabel
          : null,
      size,
      sizeLabel:
        typeof entry.sizeLabel === "string" && entry.sizeLabel.trim()
          ? entry.sizeLabel
          : size,
      image: typeof entry.image === "string" ? entry.image : "",
      quantity,
      maxQuantity: cap,
      printfulSyncVariantId: entry.printfulSyncVariantId || null,
    });
  }

  return valid;
}

export function CartProvider({ children }) {
  const pathname = usePathname();
  const { navigate } = usePageTransition();
  const [items, setItems] = useState([]);
  const [hydrated, setHydrated] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [liveStock, setLiveStock] = useState(null);
  const [preferredSize, setPreferredSize] = useState(null);
  const [stockRefreshVersion, setStockRefreshVersion] = useState(0);
  const clearedBeforeHydrationRef = useRef(false);
  const stockFetchedRef = useRef(false);
  const itemsRef = useRef(items);
  const liveStockRef = useRef(liveStock);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    liveStockRef.current = liveStock;
  }, [liveStock]);

  const needsLiveStock = Boolean(
    pathname &&
      (pathname === "/shop" ||
        pathname.startsWith("/shop/") ||
        pathname === "/checkout" ||
        pathname.startsWith("/checkout/"))
  );

  useEffect(() => {
    if (!checkoutApiUrl || !needsLiveStock || stockFetchedRef.current) return;
    stockFetchedRef.current = true;
    let cancelled = false;
    let settled = false;
    fetch(`${checkoutApiUrl}/stock`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        settled = true;
        if (!cancelled && data?.stock && typeof data.stock === "object") {
          setLiveStock(data.stock);
        }
      })
      .catch(() => {
        settled = true;
        // Non-fatal: falls back to static sizeStock until Worker is reachable
      });
    return () => {
      cancelled = true;
      if (!settled) {
        stockFetchedRef.current = false;
      }
    };
  }, [needsLiveStock, stockRefreshVersion]);

  // Hydrate persisted cart on client mount to keep static/SSR markup deterministic
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      try {
        if (!clearedBeforeHydrationRef.current) {
          const raw = window.localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              setItems(sanitizeHydratedCartItems(parsed));
            }
          }
        }
        const savedSize = window.localStorage.getItem(SIZE_STORAGE_KEY);
        const normalizedSavedSize = normalizeSizeValue(savedSize);
        if (normalizedSavedSize) {
          setPreferredSize(normalizedSavedSize);
        }
      } catch {
        // Ignore storage read errors
      } finally {
        setHydrated(true);
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota/privacy errors
    }
  }, [items, hydrated]);

  useEffect(() => {
    if (!hydrated || !preferredSize) return;
    try {
      window.localStorage.setItem(SIZE_STORAGE_KEY, preferredSize);
    } catch {
      // Ignore storage quota/privacy errors
    }
  }, [preferredSize, hydrated]);

  const updatePreferredSize = useCallback((nextSize) => {
    const normalized = normalizeSizeValue(nextSize);
    if (!normalized) return;
    setPreferredSize(normalized);
  }, []);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setIsOpen(false);
      setCheckoutError(null);
    });
    return () => cancelAnimationFrame(rafId);
  }, [pathname]);

  const closeCart = useCallback(() => {
    setIsOpen(false);
    setCheckoutError(null);
  }, []);

  const toggleCart = useCallback(() => {
    setCheckoutError(null);
    setIsOpen((prev) => !prev);
  }, []);

  const addItem = useCallback((entry) => {
    const key = buildCartItemKey(entry.slug, entry.size, entry.style);
    const liveCount = liveStockRef.current?.[key] ?? null;
    const maxQty = resolveMaxCartQty(entry.maxQuantity, liveCount);
    if (maxQty <= 0) return;
    const qty = Math.max(1, Math.min(maxQty, Number(entry.quantity) || 1));
    const unitPrice =
      typeof entry.unitPrice === "number"
        ? entry.unitPrice
        : parseUnitPrice(entry.price);

    setCheckoutError(null);
    setItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.key === key);
      if (existingIdx !== -1) {
        return prev
          .map((item, idx) => {
            if (idx !== existingIdx) return item;
            const cap = resolveMaxCartQty(
              entry.maxQuantity ?? item.maxQuantity,
              liveCount
            );
            return {
              ...item,
              maxQuantity: cap,
              quantity: Math.min(cap, item.quantity + qty),
              printfulSyncVariantId:
                entry.printfulSyncVariantId || item.printfulSyncVariantId,
            };
          })
          .filter((item) => item.quantity > 0);
      }
      return [
        ...prev,
        {
          key,
          slug: entry.slug,
          title: entry.title,
          price: entry.price,
          unitPrice,
          style: entry.style || null,
          styleLabel: entry.styleLabel || null,
          size: entry.size,
          sizeLabel: entry.sizeLabel || entry.size,
          image: entry.image || "",
          quantity: qty,
          maxQuantity: maxQty,
          printfulSyncVariantId: entry.printfulSyncVariantId || null,
        },
      ];
    });
  }, []);

  const updateQuantity = useCallback((key, delta) => {
    setCheckoutError(null);
    const liveCount = liveStockRef.current?.[key] ?? null;
    setItems((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          const cap = resolveMaxCartQty(item.maxQuantity, liveCount);
          return {
            ...item,
            maxQuantity: cap,
            quantity: Math.min(cap, item.quantity + delta),
          };
        })
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const removeItem = useCallback((key) => {
    setCheckoutError(null);
    setItems((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const clearCart = useCallback(() => {
    clearedBeforeHydrationRef.current = true;
    stockFetchedRef.current = false;
    setStockRefreshVersion((v) => v + 1);
    setCheckoutError(null);
    setItems([]);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage removal errors
    }
  }, []);

  const totalCount = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [items]
  );

  const requestCheckoutSession = useCallback(async (uiMode = "hosted") => {
    if (!checkoutApiUrl) {
      throw new Error("Checkout backend URL is not configured.");
    }
    const res = await fetch(`${checkoutApiUrl}/create-checkout-session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        origin: window.location.origin,
        cancelUrl: window.location.href,
        uiMode,
        items: itemsRef.current.map((item) => ({
          slug: item.slug,
          style: item.style || null,
          size: item.size,
          quantity: item.quantity,
          image:
            item.image && item.image.startsWith("/")
              ? `${window.location.origin}${item.image}`
              : item.image || "",
          printfulSyncVariantId: item.printfulSyncVariantId || null,
        })),
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || "Checkout failed. Please try again.");
    }
    return data;
  }, []);

  const createEmbeddedCheckoutSession = useCallback(async () => {
    if (itemsRef.current.length === 0) {
      throw new Error("Your cart is empty.");
    }
    const data = await requestCheckoutSession("elements");
    if (!data?.clientSecret) {
      throw new Error("Checkout session did not return a client secret.");
    }
    return data;
  }, [requestCheckoutSession]);

  const checkout = useCallback(async () => {
    if (itemsRef.current.length === 0 || isCheckingOut) return;
    setCheckoutError(null);

    // Preferred path: dark embedded checkout page inside pplclimb.ing
    if (checkoutApiUrl && hasStripeKey) {
      setIsOpen(false);
      navigate("/checkout");
      return;
    }

    // Fallback: hosted Stripe Checkout when frontend publishable key isn't configured
    if (checkoutApiUrl) {
      setIsCheckingOut(true);
      try {
        const data = await requestCheckoutSession("hosted");
        if (!data?.url) {
          setCheckoutError("Checkout failed. Please try again.");
          return;
        }
        window.location.assign(data.url);
      } catch (err) {
        setCheckoutError(err?.message || "Unable to reach checkout server.");
      } finally {
        setIsCheckingOut(false);
      }
      return;
    }

    setCheckoutError("Checkout backend URL is not configured.");
  }, [isCheckingOut, navigate, requestCheckoutSession]);

  const value = useMemo(
    () => ({
      items,
      hydrated,
      totalCount,
      subtotal,
      isOpen,
      checkoutError,
      isCheckingOut,
      liveStock,
      preferredSize,
      setPreferredSize: updatePreferredSize,
      closeCart,
      toggleCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      checkout,
      createEmbeddedCheckoutSession,
    }),
    [
      items,
      hydrated,
      totalCount,
      subtotal,
      isOpen,
      checkoutError,
      isCheckingOut,
      liveStock,
      preferredSize,
      updatePreferredSize,
      closeCart,
      toggleCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      checkout,
      createEmbeddedCheckoutSession,
    ]
  );

  return (
    <CartOpenContext.Provider value={isOpen}>
      <CartContext.Provider value={value}>
        <StaticStarryBackdrop />
        {children}
        <CartDrawer />
      </CartContext.Provider>
    </CartOpenContext.Provider>
  );
}

export function useCartOpen() {
  return useContext(CartOpenContext);
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}
