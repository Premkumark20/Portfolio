import { createContext, useContext } from "react";
import {
  PERFORMANCE_PROFILES,
  PerformanceProfileConfig,
  PerformanceTier,
} from "@/utils/performanceConfig";
import { DeviceCapabilities } from "@/utils/deviceCapabilities";

export interface PerformanceContextValue {
  tier: PerformanceTier;
  config: PerformanceProfileConfig;
  capabilities: DeviceCapabilities;
  fps: number;
  prefersReducedMotion: boolean;
  isTouchDevice: boolean;
}

const defaultCapabilities: DeviceCapabilities = {
  hardwareConcurrency: 4,
  deviceMemoryGB: null,
  devicePixelRatio: 1,
  screenWidth: 1280,
  screenHeight: 720,
  viewportWidth: 1280,
  isTouchDevice: false,
  webglSupported: true,
  isSoftwareRenderer: false,
  gpuRenderer: null,
  prefersReducedMotion: false,
  saveData: false,
  battery: { supported: false, level: null, charging: null },
  score: 75,
  recommendedTier: "high",
};

export const PerformanceContext = createContext<PerformanceContextValue>({
  tier: "high",
  config: PERFORMANCE_PROFILES.high,
  capabilities: defaultCapabilities,
  fps: 60,
  prefersReducedMotion: false,
  isTouchDevice: false,
});

export const useDevicePerformance = () => useContext(PerformanceContext);

/**
 * Returns adaptive Framer Motion viewport & transition settings
 * tailored to the active device profile and reduced-motion preference.
 */
export const useAdaptiveMotion = () => {
  const { tier, prefersReducedMotion, isTouchDevice } = useDevicePerformance();
  const isMinimal = prefersReducedMotion || tier === "low";
  const isMedium = tier === "balanced" || isTouchDevice;

  return {
    isMinimal,
    isMedium,
    viewport: {
      once: tier !== "high" || isTouchDevice,
      amount: isMinimal ? 0.05 : 0.1,
    } as const,
    sectionInitial: isMinimal ? { opacity: 1, y: 0 } : { opacity: 0, y: isMedium ? 16 : 25 },
    sectionAnimate: { opacity: 1, y: 0 },
    sectionTransition: {
      duration: isMinimal ? 0 : isMedium ? 0.25 : 0.35,
      ease: [0.25, 1, 0.5, 1] as [number, number, number, number],
    },
  };
};
