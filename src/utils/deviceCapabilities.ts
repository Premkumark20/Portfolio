import { PERFORMANCE_THRESHOLDS, PerformanceTier } from "./performanceConfig";

export interface BatteryStatusInfo {
  supported: boolean;
  level: number | null;
  charging: boolean | null;
}

export interface DeviceCapabilities {
  hardwareConcurrency: number;
  deviceMemoryGB: number | null;
  devicePixelRatio: number;
  screenWidth: number;
  screenHeight: number;
  viewportWidth: number;
  isTouchDevice: boolean;
  webglSupported: boolean;
  isSoftwareRenderer: boolean;
  gpuRenderer: string | null;
  prefersReducedMotion: boolean;
  saveData: boolean;
  battery: BatteryStatusInfo;
  score: number;
  recommendedTier: PerformanceTier;
}

interface NavigatorExtended extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
  getBattery?: () => Promise<{
    level: number;
    charging: boolean;
    addEventListener?: (type: string, listener: () => void) => void;
    removeEventListener?: (type: string, listener: () => void) => void;
  }>;
}

export function detectTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  const hasTouch =
    "ontouchstart" in window ||
    (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0);
  const coarsePointer =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  return Boolean(hasTouch || coarsePointer);
}

export function detectReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function probeWebGLCapability(): {
  supported: boolean;
  isSoftwareRenderer: boolean;
  renderer: string | null;
} {
  if (typeof document === "undefined") {
    return { supported: false, isSoftwareRenderer: false, renderer: null };
  }
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null) ||
      (canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null) ||
      (canvas.getContext("experimental-webgl", { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null);

    if (!gl) {
      return { supported: false, isSoftwareRenderer: false, renderer: null };
    }

    let rendererName: string | null = null;
    try {
      const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
      if (debugInfo) {
        rendererName = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || "");
      }
    } catch {
      /* extension restricted */
    }

    const lower = (rendererName || "").toLowerCase();
    const isSoftware =
      lower.includes("swiftshader") ||
      lower.includes("llvmpipe") ||
      lower.includes("software") ||
      lower.includes("microsoft basic render");

    try {
      const loseCtx = gl.getExtension("WEBGL_lose_context");
      loseCtx?.loseContext();
    } catch {
      /* ignore cleanup error */
    }

    return {
      supported: true,
      isSoftwareRenderer: isSoftware,
      renderer: rendererName,
    };
  } catch {
    return { supported: false, isSoftwareRenderer: false, renderer: null };
  }
}

export function classifyDeviceCapabilities(
  batteryOverride?: BatteryStatusInfo
): DeviceCapabilities {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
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
  }

  const nav = navigator as NavigatorExtended;
  const cores = typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0
    ? nav.hardwareConcurrency
    : 4;
  const memory = typeof nav.deviceMemory === "number" && nav.deviceMemory > 0
    ? nav.deviceMemory
    : null;
  const dpr = typeof window.devicePixelRatio === "number" ? window.devicePixelRatio : 1;
  const screenWidth = window.screen?.width || window.innerWidth;
  const screenHeight = window.screen?.height || window.innerHeight;
  const viewportWidth = window.innerWidth;
  const isTouch = detectTouchDevice();
  const prefersReducedMotion = detectReducedMotion();
  const saveData = Boolean(nav.connection?.saveData);
  const webgl = probeWebGLCapability();
  const battery: BatteryStatusInfo = batteryOverride || {
    supported: typeof nav.getBattery === "function",
    level: null,
    charging: null,
  };

  if (prefersReducedMotion || !webgl.supported || webgl.isSoftwareRenderer) {
    return {
      hardwareConcurrency: cores,
      deviceMemoryGB: memory,
      devicePixelRatio: dpr,
      screenWidth,
      screenHeight,
      viewportWidth,
      isTouchDevice: isTouch,
      webglSupported: webgl.supported,
      isSoftwareRenderer: webgl.isSoftwareRenderer,
      gpuRenderer: webgl.renderer,
      prefersReducedMotion,
      saveData,
      battery,
      score: 15,
      recommendedTier: "low",
    };
  }

  let score = 50;

  // CPU cores weight
  if (cores >= PERFORMANCE_THRESHOLDS.highCoreCutoff) {
    score += 22;
  } else if (cores >= 6) {
    score += 12;
  } else if (cores <= PERFORMANCE_THRESHOLDS.lowCoreCutoff) {
    score -= 18;
  }

  // RAM weight — capped on touch/mobile so high-RAM budget phones (e.g. 8GB RAM + weak GPU/CPU)
  // don't automatically qualify as desktop-grade HIGH without strong CPU/GPU signals.
  if (memory !== null) {
    if (memory >= PERFORMANCE_THRESHOLDS.highMemoryCutoffGB) {
      score += isTouch ? 8 : 16;
    } else if (memory <= PERFORMANCE_THRESHOLDS.lowMemoryCutoffGB) {
      score -= 16;
    }
  }

  // Touch / mobile form factor & GPU fill-rate load
  const isSmallScreen = Math.min(screenWidth, screenHeight) <= 768 || viewportWidth <= 768;
  if (isTouch && isSmallScreen) {
    score -= 14;
  } else if (isTouch) {
    score -= 8;
  }

  // High DPR multiplies pixel fill cost
  if (dpr >= PERFORMANCE_THRESHOLDS.highDprCutoff && isTouch) {
    score -= 6;
  }

  // Known weak mobile GPU keywords (heuristic bonus/penalty only alongside cores/DPR/FPS)
  const gpuLower = (webgl.renderer || "").toLowerCase();
  if (gpuLower) {
    if (
      gpuLower.includes("powervr") ||
      gpuLower.includes("mali-g52") ||
      gpuLower.includes("mali-g57") ||
      gpuLower.includes("adreno (tm) 61") ||
      gpuLower.includes("adreno 61") ||
      gpuLower.includes("adreno 5")
    ) {
      score -= 18;
    } else if (
      gpuLower.includes("apple gpu") ||
      gpuLower.includes("rtx") ||
      gpuLower.includes("radeon") ||
      gpuLower.includes("adreno (tm) 7") ||
      gpuLower.includes("adreno 7")
    ) {
      score += 14;
    }
  }

  if (saveData) {
    score -= 20;
  }

  if (
    battery.supported &&
    battery.level !== null &&
    battery.charging === false &&
    battery.level < PERFORMANCE_THRESHOLDS.lowBatteryLevel
  ) {
    score -= 25;
  }

  score = Math.max(0, Math.min(100, score));

  let recommendedTier: PerformanceTier = "balanced";
  if (score >= PERFORMANCE_THRESHOLDS.highScoreMin) {
    recommendedTier = "high";
  } else if (score < PERFORMANCE_THRESHOLDS.balancedScoreMin) {
    recommendedTier = "low";
  }

  return {
    hardwareConcurrency: cores,
    deviceMemoryGB: memory,
    devicePixelRatio: dpr,
    screenWidth,
    screenHeight,
    viewportWidth,
    isTouchDevice: isTouch,
    webglSupported: webgl.supported,
    isSoftwareRenderer: webgl.isSoftwareRenderer,
    gpuRenderer: webgl.renderer,
    prefersReducedMotion,
    saveData,
    battery,
    score,
    recommendedTier,
  };
}
