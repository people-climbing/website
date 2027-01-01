"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { loadStripe } from "@stripe/stripe-js";

import { useCart } from "@/components/shop/CartProvider";
import { usePageLoadingLock } from "@/components/layout/PageTransition";
import SiteHeader from "@/components/layout/SiteHeader";
import { formatCartItemVariant, formatMoney } from "@/lib/cartUtils";
import styles from "./page.module.css";

const stripeKey = process.env.NEXT_PUBLIC_STRIPE_KEY;
let stripePromise = null;

function getStripePromise() {
  if (!stripeKey) return null;
  if (!stripePromise) {
    stripePromise = loadStripe(stripeKey);
  }
  return stripePromise;
}

function cleanupStripeElement(el) {
  if (!el) return;
  try {
    if (typeof el.destroy === "function") {
      el.destroy();
    } else {
      el.unmount?.();
    }
  } catch {}
}

const CHECKOUT_APPEARANCE = {
  theme: "night",
  variables: {
    colorPrimary: "#ffffff",
    colorBackground: "#000000",
    colorText: "#ffffff",
    colorTextSecondary: "#a4a4a4",
    colorDanger: "#ff8e8e",
    borderRadius: "0px",
    spacingUnit: "4px",
  },
  rules: {
    ".Input": {
      backgroundColor: "#050505",
      border: "1px solid rgba(255, 255, 255, 0.24)",
      color: "#ffffff",
      boxShadow: "none",
    },
    ".Input:focus": {
      borderColor: "#ffffff",
      boxShadow: "none",
    },
    ".Label": {
      color: "#a4a4a4",
      textTransform: "uppercase",
      letterSpacing: "0.08em",
      fontSize: "12px",
    },
    ".Tab": {
      backgroundColor: "#050505",
      border: "1px solid rgba(255, 255, 255, 0.2)",
      color: "#a4a4a4",
      boxShadow: "none",
    },
    ".Tab:hover": {
      color: "#ffffff",
      borderColor: "rgba(255, 255, 255, 0.5)",
    },
    ".Tab--selected": {
      backgroundColor: "#161616",
      borderColor: "#ffffff",
      color: "#ffffff",
      boxShadow: "none",
    },
    ".Tab--selected:hover": {
      color: "#ffffff",
    },
    ".TabLabel": {
      color: "#a4a4a4",
    },
    ".TabLabel--selected": {
      color: "#ffffff",
    },
    ".TabIcon": {
      fill: "#a4a4a4",
    },
    ".TabIcon--selected": {
      fill: "#ffffff",
    },
    ".CheckboxInput": {
      backgroundColor: "#050505",
      border: "1px solid rgba(255, 255, 255, 0.35)",
    },
    ".CheckboxInput--checked": {
      backgroundColor: "#ffffff",
      borderColor: "#ffffff",
      color: "#000000",
    },
  },
};

export default function CheckoutPage() {
  const { items, hydrated, subtotal, createEmbeddedCheckoutSession } =
    useCart();

  const [email, setEmail] = useState("");
  const [sessionError, setSessionError] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [sdkReady, setSdkReady] = useState(false);
  const [hasExpressMethods, setHasExpressMethods] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sessionTotalLabel, setSessionTotalLabel] = useState(null);

  const expressRef = useRef(null);
  const addressRef = useRef(null);
  const paymentRef = useRef(null);
  const actionsRef = useRef(null);
  const createSessionRef = useRef(createEmbeddedCheckoutSession);

  useEffect(() => {
    createSessionRef.current = createEmbeddedCheckoutSession;
  }, [createEmbeddedCheckoutSession]);

  const cartSignature = useMemo(
    () => items.map((item) => `${item.key}:${item.quantity}`).join("|"),
    [items]
  );

  const isCheckoutLoading =
    !hydrated || (items.length > 0 && !sdkReady && !sessionError);
  usePageLoadingLock(isCheckoutLoading, "checkout-stripe", 10000);

  useEffect(() => {
    if (!hydrated || !cartSignature) return;

    let cancelled = false;
    let expressEl = null;
    let addressEl = null;
    let paymentEl = null;

    const init = async () => {
      setSessionError(null);
      setSubmitError(null);
      setSdkReady(false);
      setHasExpressMethods(false);
      setSessionTotalLabel(null);
      actionsRef.current = null;

      const stripeLoader = getStripePromise();
      if (!stripeLoader) {
        setSessionError("Stripe publishable key is not configured.");
        return;
      }

      try {
        const [{ clientSecret }, stripe] = await Promise.all([
          createSessionRef.current(),
          stripeLoader,
        ]);

        if (cancelled) return;
        if (!stripe) {
          throw new Error("Unable to initialize Stripe.");
        }

        const checkout = stripe.initCheckoutElementsSdk({
          clientSecret,
          elementsOptions: { appearance: CHECKOUT_APPEARANCE },
        });

        checkout.on("change", (session) => {
          if (cancelled) return;
          if (session?.total?.total?.amount) {
            setSessionTotalLabel(session.total.total.amount);
          }
        });

        const loadResult = await checkout.loadActions();
        if (cancelled) return;

        if (loadResult.type !== "success") {
          throw new Error(
            loadResult.error?.message || "Unable to load checkout actions."
          );
        }

        const actions = loadResult.actions;
        actionsRef.current = actions;
        const initialTotal = actions.getSession()?.total?.total?.amount;
        if (initialTotal) {
          setSessionTotalLabel(initialTotal);
        }

        if (expressRef.current) {
          expressEl = checkout.createExpressCheckoutElement({
            buttonTheme: {
              applePay: "white-outline",
              googlePay: "white",
            },
          });
          expressEl.on("ready", (event) => {
            if (cancelled) return;
            const methods = event?.availablePaymentMethods || {};
            setHasExpressMethods(
              Boolean(
                methods.applePay ||
                  methods.googlePay ||
                  methods.link ||
                  methods.amazonPay ||
                  methods.paypal ||
                  methods.klarna
              )
            );
          });
          expressEl.on("confirm", async (event) => {
            if (cancelled) return;
            setSubmitError(null);
            setIsSubmitting(true);
            try {
              const result = await actions.confirm({
                expressCheckoutConfirmEvent: event,
              });
              if (cancelled) return;
              if (result.type === "error") {
                setSubmitError(
                  result.error?.message || "Express checkout failed."
                );
              }
            } finally {
              if (!cancelled) setIsSubmitting(false);
            }
          });
          expressEl.mount(expressRef.current);
        }

        if (addressRef.current) {
          addressEl = checkout.createShippingAddressElement();
          addressEl.mount(addressRef.current);
        }

        if (paymentRef.current) {
          paymentEl = checkout.createPaymentElement({ layout: "tabs" });
          paymentEl.mount(paymentRef.current);
        }

        if (!cancelled) {
          setSdkReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          setSessionError(err?.message || "Unable to start checkout.");
        }
      }
    };

    init();

    return () => {
      cancelled = true;
      actionsRef.current = null;
      cleanupStripeElement(expressEl);
      cleanupStripeElement(addressEl);
      cleanupStripeElement(paymentEl);
    };
  }, [hydrated, cartSignature]);

  const handleEmailBlur = async () => {
    const trimmed = email.trim();
    if (!trimmed || !actionsRef.current) return;
    try {
      await actionsRef.current.updateEmail(trimmed);
    } catch {
      // Non-fatal; email validation will be surfaced on form submit
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!actionsRef.current || isSubmitting || !sdkReady) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setSubmitError("enter your email address for receipt + tracking");
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const emailResult = await actionsRef.current.updateEmail(trimmedEmail);
      if (emailResult.type === "error") {
        setSubmitError(
          emailResult.error?.message || "enter a valid email address"
        );
        return;
      }

      const confirmResult = await actionsRef.current.confirm();
      if (confirmResult.type === "error") {
        setSubmitError(
          confirmResult.error?.message || "payment failed — please check your details"
        );
      }
    } catch (err) {
      setSubmitError(err?.message || "payment failed — please try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayTotal = sessionTotalLabel || formatMoney(subtotal);

  return (
    <div className={styles.page}>
      <SiteHeader mobileGlass />

      <main className={styles.main}>
        {!hydrated ? (
          <div className={styles.stateCard}>
            <p className={styles.stateText}>LOADING CHECKOUT...</p>
          </div>
        ) : items.length === 0 ? (
          <div className={styles.stateCard}>
            <p className={styles.stateText}>YOUR CART IS EMPTY</p>
            <Link href="/shop" className={styles.backLink}>
              &lt;- BACK TO SHOP
            </Link>
          </div>
        ) : (
          <div className={styles.layout}>
            <section className={styles.summaryPanel} aria-label="Order summary">
              <h1 className={styles.heading}>ORDER SUMMARY</h1>

              <ul className={styles.itemList}>
                {items.map((item) => (
                  <li key={item.key} className={styles.itemRow}>
                    {item.image && (
                      <div className={styles.thumbBox}>
                        <Image
                          src={item.image}
                          alt={item.title}
                          width={60}
                          height={60}
                          className={styles.thumb}
                        />
                      </div>
                    )}
                    <div className={styles.itemInfo}>
                      <div className={styles.itemTitleRow}>
                        <span className={styles.itemTitle}>{item.title}</span>
                        <span className={styles.itemPrice}>
                          {formatMoney(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                      <span className={styles.itemMeta}>
                        {formatCartItemVariant(item, " / ").toUpperCase()} ×{" "}
                        {item.quantity}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              <div className={styles.totals}>
                <div className={styles.totalRow}>
                  <span>SUBTOTAL</span>
                  <span>{formatMoney(subtotal)}</span>
                </div>
                <div className={styles.totalRow}>
                  <span>SHIPPING (US)</span>
                  <span>FREE</span>
                </div>
                <div className={`${styles.totalRow} ${styles.grandTotal}`}>
                  <span>TOTAL</span>
                  <span>{displayTotal}</span>
                </div>
              </div>
            </section>

            <section className={styles.paymentPanel} aria-label="Payment details">
              <h2 className={styles.heading}>CHECKOUT</h2>

              {sessionError ? (
                <div className={styles.errorBanner} role="alert">
                  <p>{sessionError}</p>
                  <Link href="/shop" className={styles.backLink}>
                    &lt;- RETURN TO SHOP
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className={styles.form} noValidate>
                  <div
                    className={`${styles.expressWrap} ${
                      hasExpressMethods ? styles.expressVisible : ""
                    }`}
                  >
                    <div ref={expressRef} />
                    {hasExpressMethods && (
                      <div className={styles.divider}>
                        <span>OR</span>
                      </div>
                    )}
                  </div>

                  <div className={styles.fieldGroup}>
                    <label htmlFor="checkout-email" className={styles.label}>
                      EMAIL
                    </label>
                    <input
                      id="checkout-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (submitError) setSubmitError(null);
                      }}
                      onBlur={handleEmailBlur}
                      placeholder="you@example.com"
                      className={styles.emailInput}
                    />
                  </div>

                  <div className={styles.fieldGroup}>
                    <span className={styles.label}>SHIPPING ADDRESS</span>
                    <div ref={addressRef} className={styles.elementHost} />
                  </div>

                  <div className={styles.fieldGroup}>
                    <span className={styles.label}>PAYMENT</span>
                    <div ref={paymentRef} className={styles.elementHost} />
                  </div>

                  {!sdkReady && (
                    <p className={styles.loadingHint}>
                      loading secure stripe elements...
                    </p>
                  )}

                  {submitError && (
                    <p className={styles.errorText} role="alert">
                      {submitError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={!sdkReady || isSubmitting}
                    className={styles.payBtn}
                  >
                    {isSubmitting ? "PROCESSING..." : `PAY ${displayTotal}`}
                  </button>

                  <Link href="/shop" className={styles.cancelBtn}>
                    CANCEL &amp; RETURN TO SHOP
                  </Link>
                </form>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
