import React, { useEffect, useMemo, useState } from "react";
import { MotionConfig } from "framer-motion";
import { PerformanceContext } from "@/hooks/useDevicePerformance";
import { useAdaptiveFPS } from "@/hooks/useAdaptiveFPS";
import {
  BatteryStatusInfo,
  classifyDeviceCapabilities,
  detectReducedMotion,
} from "@/utils/deviceCapabilities";
import { PERFORMANCE_PROFILES, PerformanceTier } from "@/utils/performanceConfig";

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export const PerformanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [battery, setBattery] = useState<BatteryStatusInfo | undefined>(undefined);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(detectReducedMotion);

  // Initial synchronous hardware classification (zero render delay)
  const capabilities = useMemo(
    () => classifyDeviceCapabilities(battery),
    [battery]
  );

  // Live listener for prefers-reduced-motion media query
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Optional Battery Status API check without requiring extra permissions
  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> };
    if (typeof nav?.getBattery !== "function") return;

    let batteryRef: BatteryManagerLike | null = null;
    let active = true;

    const syncBattery = () => {
      if (!active || !batteryRef) return;
      setBattery({
        supported: true,
        level: batteryRef.level,
        charging: batteryRef.charging,
      });
    };

    nav
      .getBattery()
      .then((bat) => {
        if (!active) return;
        batteryRef = bat;
        syncBattery();
        bat.addEventListener?.("levelchange", syncBattery);
        bat.addEventListener?.("chargingchange", syncBattery);
      })
      .catch(() => {
        /* Battery API optional */
      });

    return () => {
      active = false;
      if (batteryRef) {
        batteryRef.removeEventListener?.("levelchange", syncBattery);
        batteryRef.removeEventListener?.("chargingchange", syncBattery);
      }
    };
  }, []);

  const initialTier: PerformanceTier = prefersReducedMotion
    ? "low"
    : capabilities.recommendedTier;

  const { tier: monitoredTier, currentFps } = useAdaptiveFPS({
    initialTier,
    disabled: prefersReducedMotion || !capabilities.webglSupported,
  });

  const effectiveTier: PerformanceTier = prefersReducedMotion ? "low" : monitoredTier;

  const config = useMemo(() => {
    const base = PERFORMANCE_PROFILES[effectiveTier];
    const shouldDisableWebGL =
      prefersReducedMotion || !capabilities.webglSupported || capabilities.isSoftwareRenderer;
    return {
      ...base,
      enableWebGL: shouldDisableWebGL ? false : base.enableWebGL,
    };
  }, [effectiveTier, prefersReducedMotion, capabilities.webglSupported, capabilities.isSoftwareRenderer]);

  // Sync adaptive attributes onto <html> so CSS optimizes blur/shadows/animations globally
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-perf-tier", effectiveTier);
    root.setAttribute("data-reduced-motion", String(prefersReducedMotion));
    root.setAttribute("data-touch", String(capabilities.isTouchDevice));
  }, [effectiveTier, prefersReducedMotion, capabilities.isTouchDevice]);

  const contextValue = useMemo(
    () => ({
      tier: effectiveTier,
      config,
      capabilities,
      fps: currentFps,
      prefersReducedMotion,
      isTouchDevice: capabilities.isTouchDevice,
    }),
    [effectiveTier, config, capabilities, currentFps, prefersReducedMotion]
  );

  return (
    <PerformanceContext.Provider value={contextValue}>
      <MotionConfig reducedMotion={prefersReducedMotion ? "always" : "user"}>
        {children}
      </MotionConfig>
    </PerformanceContext.Provider>
  );
};

export default PerformanceProvider;
