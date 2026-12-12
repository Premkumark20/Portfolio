import { useEffect, useRef, useState } from "react";
import { PERFORMANCE_THRESHOLDS, PerformanceTier } from "@/utils/performanceConfig";

interface UseAdaptiveFPSOptions {
  initialTier: PerformanceTier;
  disabled: boolean;
}

interface UseAdaptiveFPSResult {
  tier: PerformanceTier;
  currentFps: number;
}

const downgradeTier = (tier: PerformanceTier): PerformanceTier => {
  if (tier === "high") return "balanced";
  if (tier === "balanced") return "low";
  return "low";
};

const upgradeTier = (tier: PerformanceTier): PerformanceTier => {
  if (tier === "low") return "balanced";
  if (tier === "balanced") return "high";
  return "high";
};

/**
 * Lightweight frame-time monitor with hysteresis and cooldowns.
 * Avoids single-frame jitter switches and pauses when tab is hidden.
 */
export function useAdaptiveFPS({
  initialTier,
  disabled,
}: UseAdaptiveFPSOptions): UseAdaptiveFPSResult {
  const [tier, setTier] = useState<PerformanceTier>(initialTier);
  const [currentFps, setCurrentFps] = useState<number>(60);
  const tierRef = useRef<PerformanceTier>(initialTier);
  const autoUpgradesRef = useRef<number>(0);
  const lastSwitchTimeRef = useRef<number>(0);

  useEffect(() => {
    tierRef.current = initialTier;
    setTier(initialTier);
  }, [initialTier]);

  useEffect(() => {
    if (disabled || typeof window === "undefined") {
      return;
    }

    let rafId = 0;
    let windowStart = performance.now();
    let lastFrameTime = windowStart;
    let validFrames = 0;
    let accumulatedMs = 0;
    let poorWindows = 0;
    let goodWindows = 0;

    const resetWindow = (now: number) => {
      windowStart = now;
      lastFrameTime = now;
      validFrames = 0;
      accumulatedMs = 0;
    };

    const tick = (now: number) => {
      if (document.visibilityState !== "visible") {
        resetWindow(now);
        return;
      }

      const delta = now - lastFrameTime;
      lastFrameTime = now;

      // Ignore huge spikes caused by tab switches / OS pauses
      if (delta > 0 && delta < PERFORMANCE_THRESHOLDS.maxFrameDeltaMs) {
        validFrames += 1;
        accumulatedMs += delta;
      }

      const windowElapsed = now - windowStart;
      if (windowElapsed >= PERFORMANCE_THRESHOLDS.fpsSampleWindowMs) {
        if (validFrames >= PERFORMANCE_THRESHOLDS.minFramesPerWindow && accumulatedMs > 0) {
          const avgFps = Math.round((validFrames * 1000) / accumulatedMs);
          setCurrentFps(avgFps);

          const sinceLastSwitch = now - lastSwitchTimeRef.current;
          const canSwitch = sinceLastSwitch >= PERFORMANCE_THRESHOLDS.switchCooldownMs;

          if (avgFps < PERFORMANCE_THRESHOLDS.downgradeFpsThreshold) {
            poorWindows += 1;
            goodWindows = 0;
            if (canSwitch && poorWindows >= PERFORMANCE_THRESHOLDS.poorWindowsToDowngrade) {
              const next = downgradeTier(tierRef.current);
              if (next !== tierRef.current) {
                tierRef.current = next;
                setTier(next);
                lastSwitchTimeRef.current = now;
              }
              poorWindows = 0;
            }
          } else if (avgFps >= PERFORMANCE_THRESHOLDS.upgradeFpsThreshold) {
            goodWindows += 1;
            poorWindows = 0;
            if (
              canSwitch &&
              autoUpgradesRef.current < PERFORMANCE_THRESHOLDS.maxAutoUpgrades &&
              goodWindows >= PERFORMANCE_THRESHOLDS.goodWindowsToUpgrade
            ) {
              const next = upgradeTier(tierRef.current);
              if (next !== tierRef.current) {
                tierRef.current = next;
                setTier(next);
                autoUpgradesRef.current += 1;
                lastSwitchTimeRef.current = now;
              }
              goodWindows = 0;
            }
          } else {
            poorWindows = 0;
            goodWindows = 0;
          }
        }
        resetWindow(now);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      window.cancelAnimationFrame(rafId);
      if (document.visibilityState === "visible") {
        resetWindow(performance.now());
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [disabled]);

  return { tier, currentFps };
}
