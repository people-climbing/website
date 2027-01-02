"use client";

import { useEffect, useRef } from "react";

const SELECT_SFX_URL = "/sounds/select.wav";
// -10.5 dB attenuation brings the -11.55 LUFS (-9.20 LUFS attack peak, 3.7 kHz tonal spike)
// hover chime down to ~-22 LUFS / -14.75 dBFS peak so it sits cleanly alongside page audio.
const SELECT_SFX_GAIN = 0.3;

function resumeSfxContext(sfx) {
  const { ctx } = sfx;
  if (!ctx || ctx.state === "running") return Promise.resolve();
  if (!sfx.resumePromise) {
    sfx.resumePromise = ctx
      .resume()
      .catch(() => {})
      .finally(() => {
        sfx.resumePromise = null;
      });
  }
  return sfx.resumePromise;
}

/**
 * Preloads & decodes a UI select chime via Web Audio API and plays it once
 * whenever `selected` changes to a different non-null value while `muted` is false.
 */
export default function useSelectSfx(
  selected,
  muted = false,
  { url = SELECT_SFX_URL, gain: gainValue = SELECT_SFX_GAIN } = {}
) {
  const prevSelectedRef = useRef(selected);
  const sfxRef = useRef({
    ctx: null,
    gain: null,
    buffer: null,
    resumePromise: null,
    pendingToken: 0,
    hasUserGesture: false,
    primed: false,
  });

  useEffect(() => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    let cancelled = false;
    const controller = new AbortController();
    const ctx = new AudioCtx();
    const gain = ctx.createGain();
    gain.gain.value = gainValue;
    gain.connect(ctx.destination);

    const sfx = sfxRef.current;
    sfx.ctx = ctx;
    sfx.gain = gain;
    sfx.resumePromise = null;
    sfx.pendingToken = 0;
    sfx.primed = false;
    sfx.hasUserGesture = Boolean(
      ctx.state === "running" ||
        navigator.userActivation?.hasBeenActive ||
        navigator.userActivation?.isActive
    );

    const ensureRunning = () => resumeSfxContext(sfx);

    const primeHardware = () => {
      if (sfx.primed || ctx.state === "closed") return;
      try {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
        sfx.primed = true;
      } catch {
        // Ignore if context cannot start yet
      }
    };

    // Opportunistically resume on mount for browsers/profiles that allow site autoplay
    if (ctx.state !== "running") {
      ctx.resume().catch(() => {});
    }

    // Capture phase ensures unlock runs synchronously before keydown/pointer selection handlers
    const unlock = () => {
      sfx.hasUserGesture = true;
      if (ctx.state !== "running") {
        ensureRunning();
      }
      primeHardware();
    };

    const handleVisibilityResume = () => {
      if (!document.hidden && sfx.hasUserGesture && ctx.state !== "running") {
        ensureRunning();
      }
    };

    window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
    window.addEventListener("keydown", unlock, { capture: true, passive: true });
    window.addEventListener("touchstart", unlock, { capture: true, passive: true });
    window.addEventListener("click", unlock, { capture: true, passive: true });
    document.addEventListener("visibilitychange", handleVisibilityResume);

    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr && !cancelled ? ctx.decodeAudioData(arr) : null))
      .then((decoded) => {
        if (!cancelled && decoded) {
          sfx.buffer = decoded;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      controller.abort();
      window.removeEventListener("pointerdown", unlock, { capture: true });
      window.removeEventListener("keydown", unlock, { capture: true });
      window.removeEventListener("touchstart", unlock, { capture: true });
      window.removeEventListener("click", unlock, { capture: true });
      document.removeEventListener("visibilitychange", handleVisibilityResume);
      sfx.buffer = null;
      sfx.gain?.disconnect();
      sfx.gain = null;
      sfx.ctx = null;
      sfx.resumePromise = null;
      sfx.primed = false;
      ctx.close().catch(() => {});
    };
  }, [url, gainValue]);

  useEffect(() => {
    const prev = prevSelectedRef.current;
    prevSelectedRef.current = selected;

    if (selected === null || selected === prev || muted) return;

    const sfx = sfxRef.current;
    const { ctx, buffer } = sfx;
    if (!ctx || !buffer) return;

    const token = ++sfx.pendingToken;
    const requestedAt = performance.now();

    const triggerOnce = () => {
      if (
        !sfx.ctx ||
        !sfx.buffer ||
        sfx.ctx !== ctx ||
        sfx.pendingToken !== token ||
        sfx.ctx.state !== "running"
      ) {
        return;
      }
      // Drop stale chimes if resume only resolved much later on an unrelated click
      if (performance.now() - requestedAt > 250) return;

      const source = sfx.ctx.createBufferSource();
      source.buffer = sfx.buffer;
      source.connect(sfx.gain || sfx.ctx.destination);
      // Small 5ms schedule offset prevents the 80ms clip from getting swallowed on wake-up
      source.start(sfx.ctx.currentTime + 0.005);
    };

    if (ctx.state === "running") {
      triggerOnce();
      return;
    }

    const canResume =
      sfx.hasUserGesture ||
      Boolean(
        navigator.userActivation?.hasBeenActive ||
          navigator.userActivation?.isActive
      );

    if (!canResume) return;

    resumeSfxContext(sfx).then(triggerOnce);
  }, [selected, muted]);
}
