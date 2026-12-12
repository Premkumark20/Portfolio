import type { TempCredential } from "@/lib/csvData";

export const ADMIN_NOTIFY_PREF_KEY = "portfolio_admin_expiry_notify_enabled";
export const ADMIN_NOTIFIED_PASS_KEY = "portfolio_admin_notified_pass_id";
const ADMIN_SW_SCOPE = "/admin";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const navStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return window.matchMedia("(display-mode: standalone)").matches || navStandalone;
}

export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export function getSavedAdminNotifyEnabled(): boolean {
  try {
    return localStorage.getItem(ADMIN_NOTIFY_PREF_KEY) === "true";
  } catch {
    return false;
  }
}

export function setSavedAdminNotifyEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ADMIN_NOTIFY_PREF_KEY, enabled ? "true" : "false");
  } catch {
    /* ignore storage errors */
  }
}

export async function registerMainServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  if (window.location.pathname.startsWith("/admin")) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

export async function registerAdminServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  if (!window.location.pathname.startsWith("/admin")) return null;
  try {
    const reg = await navigator.serviceWorker.register("/admin-sw.js", { scope: ADMIN_SW_SCOPE });
    const periodicReg = reg as ServiceWorkerRegistration & {
      periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> };
    };
    if (periodicReg.periodicSync && getSavedAdminNotifyEnabled()) {
      try {
        await periodicReg.periodicSync.register("admin-temp-pass-check", {
          minInterval: 15 * 60 * 1000,
        });
      } catch {
        /* periodicSync optional / requires installed PWA + permission */
      }
    }
    return reg;
  } catch {
    return null;
  }
}

function getTargetWorker(reg: ServiceWorkerRegistration | null): ServiceWorker | null {
  if (!reg) return null;
  return reg.active || reg.waiting || reg.installing || null;
}

export async function syncAdminExpiryMonitor(options: {
  enabled: boolean;
  pass: TempCredential | null | undefined;
}): Promise<void> {
  const reg = await registerAdminServiceWorker();
  const worker = getTargetWorker(reg);
  if (!worker) return;

  let notifiedPassId: string | null = null;
  try {
    notifiedPassId = localStorage.getItem(ADMIN_NOTIFIED_PASS_KEY);
  } catch {
    /* ignore */
  }

  worker.postMessage({
    type: "SYNC_EXPIRY_CONFIG",
    payload: {
      enabled: options.enabled,
      passId: options.pass?.id || null,
      username: options.pass?.plainUsername || "Guest",
      expiresAt: options.pass?.expiresAt || null,
      notifiedPassId,
      supabaseUrl: (import.meta.env.VITE_SUPABASE_URL || "").trim(),
      supabaseKey: (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim(),
    },
  });
}

export async function triggerAdminExpiryNotification(pass: TempCredential): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;
  if (!getSavedAdminNotifyEnabled()) return false;

  try {
    if (localStorage.getItem(ADMIN_NOTIFIED_PASS_KEY) === pass.id) {
      return false;
    }
    localStorage.setItem(ADMIN_NOTIFIED_PASS_KEY, pass.id);
  } catch {
    /* ignore storage error */
  }

  const title = "Temporary Access Expired";
  const body = `Pass "${pass.plainUsername || "Guest"}" has expired.`;

  try {
    const reg = await registerAdminServiceWorker();
    if (reg && "showNotification" in reg) {
      await reg.showNotification(title, {
        body,
        icon: "/icon-any.svg",
        badge: "/badge-icon.svg",
        tag: `temp-pass-expired-${pass.id}`,
        requireInteraction: true,
        data: { url: "/admin#security" },
      } as NotificationOptions);
      return true;
    }
  } catch {
    /* fallback below */
  }

  try {
    const n = new Notification(title, {
      body,
      icon: "/icon-any.svg",
      badge: "/badge-icon.svg",
      tag: `temp-pass-expired-${pass.id}`,
    });
    n.onclick = () => {
      window.focus();
      window.location.hash = "#security";
    };
    return true;
  } catch {
    return false;
  }
}

export async function sendTestAdminNotification(): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  try {
    const reg = await registerAdminServiceWorker();
    const worker = getTargetWorker(reg);
    if (worker) {
      worker.postMessage({
        type: "SHOW_TEST_NOTIFICATION",
        payload: { passId: `test-${Date.now()}` },
      });
      return true;
    }
    if (reg && "showNotification" in reg) {
      await reg.showNotification("Temporary Access Alerts Active", {
        body: "Pass expiry alerts enabled on this device.",
        icon: "/icon-any.svg",
        badge: "/badge-icon.svg",
        tag: "admin-notify-test",
      });
      return true;
    }
  } catch {
    /* fallback below */
  }

  try {
    new Notification("Temporary Access Alerts Active", {
      body: "Pass expiry alerts enabled on this device.",
      icon: "/icon-any.svg",
      badge: "/badge-icon.svg",
    });
    return true;
  } catch {
    return false;
  }
}
