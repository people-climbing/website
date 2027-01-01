"use client";

import { useLayoutEffect } from "react";

/**
 * Scales CSS custom properties `--fit` and `--desc-boost` inside the product
 * info panel so all text and buttons fit cleanly without clipping or scrolling.
 * Throttles ResizeObserver notifications via requestAnimationFrame so continuous
 * window resizing never triggers synchronous reflow loops on every tick.
 */
export default function usePanelAutoFit({
  panelRef,
  descriptionSlotRef,
  descriptionContentRef,
  fitKey,
}) {
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const descSlot = descriptionSlotRef.current;
    if (!panel || !descSlot) return;

    let rafId = null;
    let cancelled = false;

    const fitPanel = () => {
      if (cancelled || panel.clientWidth <= 0 || panel.clientHeight <= 0) {
        return;
      }

      const descContent = descriptionContentRef.current;
      const nowrapEls = panel.querySelectorAll('[data-fit-nowrap="true"]');
      const minDescPad = Math.max(8, Math.round(panel.clientHeight * 0.024));

      const overflows = () => {
        if (
          panel.scrollHeight > panel.clientHeight + 1 ||
          panel.scrollWidth > panel.clientWidth + 1
        ) {
          return true;
        }
        if (descContent) {
          if (
            descContent.offsetHeight > descSlot.clientHeight - minDescPad ||
            descContent.scrollWidth > descSlot.clientWidth + 1
          ) {
            return true;
          }
        }
        for (let i = 0; i < nowrapEls.length; i++) {
          const el = nowrapEls[i];
          if (el.scrollWidth > el.clientWidth + 1) {
            return true;
          }
        }
        return false;
      };

      // Pass 1: maximize unified scale across every element in the panel
      panel.style.setProperty("--desc-boost", "1");
      let lo = 0.55;
      let hi = 1.48;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) * 0.5;
        panel.style.setProperty("--fit", mid.toFixed(4));
        if (overflows()) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      panel.style.setProperty("--fit", lo.toFixed(4));

      // Pass 2: if buttons/heading capped Pass 1 horizontally while vertical space
      // still remains around the description, gently boost the description text
      if (
        descContent &&
        descContent.offsetHeight < descSlot.clientHeight - minDescPad - 6
      ) {
        let dLo = 1;
        let dHi = 1.28;
        for (let i = 0; i < 8; i++) {
          const mid = (dLo + dHi) * 0.5;
          panel.style.setProperty("--desc-boost", mid.toFixed(4));
          if (overflows()) {
            dHi = mid;
          } else {
            dLo = mid;
          }
        }
        panel.style.setProperty("--desc-boost", dLo.toFixed(4));
      }
    };

    const scheduleFit = () => {
      if (cancelled || rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        fitPanel();
      });
    };

    fitPanel();

    const ro = new ResizeObserver(scheduleFit);
    ro.observe(panel);

    document.fonts?.ready?.then(() => {
      if (!cancelled) scheduleFit();
    });

    return () => {
      cancelled = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      ro.disconnect();
    };
  }, [panelRef, descriptionSlotRef, descriptionContentRef, fitKey]);
}
