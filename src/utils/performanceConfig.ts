export type PerformanceTier = "high" | "balanced" | "low";
export type AnimationComplexity = "full" | "medium" | "minimal";

export interface PerformanceProfileConfig {
  tier: PerformanceTier;
  particleCount: number;
  shapeCount: number;
  pixelRatio: number;
  targetFps: number;
  enableWebGL: boolean;
  enable3D: boolean;
  enableBlur: boolean;
  enableAurora: boolean;
  enableTilt: boolean;
  enableCustomCursor: boolean;
  enableContinuousAnimations: boolean;
  animationComplexity: AnimationComplexity;
}

/**
 * Configurable thresholds for initial hardware classification
 * and real-time adaptive FPS downgrading/upgrading.
 */
export const PERFORMANCE_THRESHOLDS = {
  // Hardware detection weights & boundaries
  highScoreMin: 70,
  balancedScoreMin: 40,
  lowCoreCutoff: 4,
  highCoreCutoff: 8,
  lowMemoryCutoffGB: 4,
  highMemoryCutoffGB: 6,
  highDprCutoff: 2.5,
  lowBatteryLevel: 0.2,

  // Real-time FPS monitoring (hysteresis + cooldown)
  fpsSampleWindowMs: 2500,
  minFramesPerWindow: 15,
  maxFrameDeltaMs: 250,
  downgradeFpsThreshold: 38,
  upgradeFpsThreshold: 55,
  poorWindowsToDowngrade: 2,
  goodWindowsToUpgrade: 4,
  switchCooldownMs: 15000,
  maxAutoUpgrades: 1,
} as const;

export const PERFORMANCE_PROFILES: Record<PerformanceTier, PerformanceProfileConfig> = {
  high: {
    tier: "high",
    particleCount: 200, // Original portfolio particle density
    shapeCount: 6,
    pixelRatio: 1.5,
    targetFps: 60,
    enableWebGL: true,
    enable3D: true,
    enableBlur: true,
    enableAurora: true,
    enableTilt: true,
    enableCustomCursor: true,
    enableContinuousAnimations: true,
    animationComplexity: "full",
  },
  balanced: {
    tier: "balanced",
    particleCount: 110, // ~45% reduction
    shapeCount: 3,
    pixelRatio: 1.25,
    targetFps: 60,
    enableWebGL: true,
    enable3D: true,
    enableBlur: false,
    enableAurora: true,
    enableTilt: true,
    enableCustomCursor: true,
    enableContinuousAnimations: true,
    animationComplexity: "medium",
  },
  low: {
    tier: "low",
    particleCount: 30, // 85% reduction
    shapeCount: 0,
    pixelRatio: 1,
    targetFps: 30,
    enableWebGL: true, // Lightweight 30-point fallback (disabled automatically if WebGL unavailable or reduced-motion)
    enable3D: false,
    enableBlur: false,
    enableAurora: false,
    enableTilt: false,
    enableCustomCursor: false,
    enableContinuousAnimations: false,
    animationComplexity: "minimal",
  },
};
