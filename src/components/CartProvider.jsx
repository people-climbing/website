"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { loadStripe } from "@stripe/stripe-js";
import CartDrawer from "@/components/CartDrawer";
import StarryBackground from "@/components/StarryBackground";

const STORAGE_KEY = "ppl-cart-v1";
const SIZE_STORAGE_KEY = "ppl-selected-size-v1";
const STARRY_ROUTES = new Set(["/shop", "/checkout", "/thanks"]);
const stripeKey = process.env.NEXT_PUBLIC_STRIPE_KEY;
const stripePromise = stripeKey ? loadStripe(stripeKey) : null;
const checkoutApiUrl = process.env.NEXT_PUBLIC_CHECKOUT_API_URL
  ?.trim()
  .replace(/\/+$/, "");

const CartContext = createContext(null);

function parseUnitPrice(priceStr) {
  const numeric = Number.parseFloat(String(priceStr || "").replace(/[^0-9.]/g, ""));
  return Number.isNaN(numeric) ? 0 : numeric;
}

export function CartProvider({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [hydrated, setHydrated] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [inlineHostCount, setInlineHostCount] = useState(0);
  const [liveStock, setLiveStock] = useState(null);
  const [preferredSize, setPreferredSize] = useState(null);
  const clearedBeforeHydrationRef = useRef(false);

  useEffect(() => {
    if (!checkoutApiUrl) return;
    let cancelled = false;
    fetch(`${checkoutApiUrl}/stock`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.stock && typeof data.stock === "object") {
          setLiveStock(data.stock);
        }
      })
      .catch(() => {
        // Non-fatal: falls back to static sizeStock until Worker is reachable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const registerInlineHost = useCallback(() => {
    setInlineHostCount((count) => count + 1);
    return () => {
      setInlineHostCount((count) => Math.max(0, count - 1));
    };
  }, []);

  // Hydrate persisted cart on client mount to keep static/SSR markup deterministic
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      try {
        if (!clearedBeforeHydrationRef.current) {
          const raw = window.localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              setItems(parsed);
            }
          }
        }
        const savedSize = window.localStorage.getItem(SIZE_STORAGE_KEY);
        if (typeof savedSize === "string" && savedSize.trim()) {
          setPreferredSize(savedSize.trim().toLowerCase());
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
    const normalized =
      typeof nextSize === "string" && nextSize.trim()
        ? nextSize.trim().toLowerCase()
        : null;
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

  const openCart = useCallback(() => {
    setCheckoutError(null);
    setIsOpen(true);
  }, []);

  const closeCart = useCallback(() => {
    setIsOpen(false);
    setCheckoutError(null);
  }, []);

  const toggleCart = useCallback(() => {
    setCheckoutError(null);
    setIsOpen((prev) => !prev);
  }, []);

  const addItem = useCallback((entry) => {
    const maxQty =
      typeof entry.maxQuantity === "number" && entry.maxQuantity > 0
        ? Math.min(10, entry.maxQuantity)
        : 10;
    const qty = Math.max(1, Math.min(maxQty, Number(entry.quantity) || 1));
    const key = entry.style
      ? `${entry.slug}::${entry.style}::${entry.size}`
      : `${entry.slug}::${entry.size}`;
    const unitPrice =
      typeof entry.unitPrice === "number"
        ? entry.unitPrice
        : parseUnitPrice(entry.price);

    setCheckoutError(null);
    setItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.key === key);
      if (existingIdx !== -1) {
        return prev.map((item, idx) => {
          if (idx !== existingIdx) return item;
          const cap =
            typeof entry.maxQuantity === "number" && entry.maxQuantity > 0
              ? entry.maxQuantity
              : item.maxQuantity ?? 10;
          return {
            ...item,
            maxQuantity: cap,
            quantity: Math.min(cap, item.quantity + qty),
            priceId: entry.priceId || item.priceId,
            printfulSyncVariantId:
              entry.printfulSyncVariantId || item.printfulSyncVariantId,
          };
        });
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
          maxQuantity:
            typeof entry.maxQuantity === "number" && entry.maxQuantity > 0
              ? entry.maxQuantity
              : 10,
          priceId: entry.priceId || null,
          printfulSyncVariantId: entry.printfulSyncVariantId || null,
        },
      ];
    });
  }, []);

  const updateQuantity = useCallback((key, delta) => {
    setCheckoutError(null);
    setItems((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          const cap =
            typeof item.maxQuantity === "number" && item.maxQuantity > 0
              ? item.maxQuantity
              : 10;
          return { ...item, quantity: Math.min(cap, item.quantity + delta) };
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
        items: items.map((item) => ({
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
  }, [items]);

  const createEmbeddedCheckoutSession = useCallback(async () => {
    if (items.length === 0) {
      throw new Error("Your cart is empty.");
    }
    const data = await requestCheckoutSession("elements");
    if (!data?.clientSecret) {
      throw new Error("Checkout session did not return a client secret.");
    }
    return data;
  }, [items.length, requestCheckoutSession]);

  const checkout = useCallback(async () => {
    if (items.length === 0 || isCheckingOut) return;
    setCheckoutError(null);

    // Preferred path: dark embedded checkout page inside pplclimb.ing
    if (checkoutApiUrl && stripePromise) {
      setIsOpen(false);
      router.push("/checkout");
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

    // Fallback: legacy client-only Stripe Checkout when Worker URL isn't configured yet
    if (!stripePromise) {
      setCheckoutError("Stripe checkout is not configured in this environment.");
      return;
    }

    const missingPriceItem = items.find((item) => !item.priceId);
    if (missingPriceItem) {
      setCheckoutError(
        `Set NEXT_PUBLIC_CHECKOUT_API_URL to check out "${missingPriceItem.title}".`
      );
      return;
    }

    // Aggregate quantities by Stripe Price ID in case two entries share one price
    const priceQuantities = new Map();
    for (const item of items) {
      priceQuantities.set(
        item.priceId,
        (priceQuantities.get(item.priceId) || 0) + item.quantity
      );
    }

    const lineItems = Array.from(priceQuantities.entries()).map(
      ([price, quantity]) => ({ price, quantity })
    );

    setIsCheckingOut(true);
    try {
      const stripe = await stripePromise;
      if (!stripe) {
        setCheckoutError("Unable to initialize Stripe.");
        return;
      }

      const { error } = await stripe.redirectToCheckout({
        lineItems,
        mode: "payment",
        shippingAddressCollection: { allowedCountries: ["US"] },
        successUrl: `${window.location.origin}/thanks`,
        cancelUrl: window.location.href,
      });

      if (error) {
        setCheckoutError(error.message || "Checkout failed.");
      }
    } catch (err) {
      setCheckoutError(err?.message || "Checkout failed.");
    } finally {
      setIsCheckingOut(false);
    }
  }, [items, isCheckingOut, router, requestCheckoutSession]);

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
      openCart,
      closeCart,
      toggleCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      checkout,
      createEmbeddedCheckoutSession,
      registerInlineHost,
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
      openCart,
      closeCart,
      toggleCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      checkout,
      createEmbeddedCheckoutSession,
      registerInlineHost,
    ]
  );

  const showSharedStars =
    Boolean(pathname) &&
    (STARRY_ROUTES.has(pathname) || pathname.startsWith("/shop/"));

  return (
    <CartContext.Provider value={value}>
      {showSharedStars && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 0,
            background: "#000000",
            pointerEvents: "none",
            filter: "none",
            textShadow: "none",
          }}
        >
          <StarryBackground
            style={{
              width: "100%",
              height: "100%",
              opacity: 0.78,
              filter: "none",
              textShadow: "none",
            }}
            ascii
            starCount={15000}
            starFactor={6.5}
            starRadius={80}
            starDepth={50}
            starFade={false}
            resolution={0.22}
          />
        </div>
      )}
      {children}
      {inlineHostCount === 0 && <CartDrawer />}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}
