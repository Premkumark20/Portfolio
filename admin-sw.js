// Admin Dashboard Service Worker (scope: /admin)
// Handles OS-level notifications outside the browser when Temporary Access expires.

const CONFIG_CACHE = "pk-admin-notify-v1";
const CONFIG_KEY = new Request("/admin/__expiry_config__");
let scheduledTimer = null;

async function readConfig() {
  try {
    const cache = await caches.open(CONFIG_CACHE);
    const res = await cache.match(CONFIG_KEY);
    if (!res) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function writeConfig(cfg) {
  try {
    const cache = await caches.open(CONFIG_CACHE);
    await cache.put(
      CONFIG_KEY,
      new Response(JSON.stringify(cfg), {
        headers: { "Content-Type": "application/json" },
      })
    );
  } catch {
    /* ignore cache write failure */
  }
}

async function showExpiryNotification(cfg, customBody) {
  const title = "Temporary Access Expired";
  const body =
    customBody ||
    `Pass "${cfg?.username || "Guest"}" has expired.`;

  await self.registration.showNotification(title, {
    body,
    icon: "/icon-any.svg",
    badge: "/badge-icon.svg",
    tag: `temp-pass-expired-${cfg?.passId || "default"}`,
    renotify: true,
    requireInteraction: true,
    data: { url: "/admin#security" },
  });
}

async function evaluateExpiryAndNotify() {
  const cfg = await readConfig();
  if (!cfg || !cfg.enabled) return;

  // Optionally reconcile latest cloud pass state if Supabase credentials were provided
  if (cfg.supabaseUrl && cfg.supabaseKey && (!cfg.expiresAt || Date.now() >= cfg.expiresAt)) {
    try {
      const res = await fetch(
        `${cfg.supabaseUrl.replace(/\/+$/, "")}/rest/v1/portfolio_data?id=eq.main&select=content`,
        {
          headers: {
            apikey: cfg.supabaseKey,
            Authorization: `Bearer ${cfg.supabaseKey}`,
          },
        }
      );
      if (res.ok) {
        const rows = await res.json();
        const csv = rows?.[0]?.content || "";
        const matchExp = csv.match(/(?:^|\n)temp_cred_expires_at,(\d+)/);
        const matchUser = csv.match(/(?:^|\n)temp_cred_plain_username,([^\n]+)/);
        const matchCreated = csv.match(/(?:^|\n)temp_cred_created_at,(\d+)/);
        if (!matchExp) {
          // Pass was deleted cleanly in cloud; no expiry alert needed
          return;
        }
        cfg.expiresAt = Number(matchExp[1]);
        if (matchCreated) cfg.passId = `temp-${matchCreated[1]}`;
        if (matchUser) cfg.username = matchUser[1].replace(/^"|"$/g, "").trim();
      }
    } catch {
      /* offline - rely on cached expiresAt */
    }
  }

  if (!cfg.passId || !cfg.expiresAt) return;
  if (cfg.notifiedPassId === cfg.passId) return;

  if (Date.now() >= Number(cfg.expiresAt)) {
    cfg.notifiedPassId = cfg.passId;
    await writeConfig(cfg);
    await showExpiryNotification(cfg);
  } else {
    scheduleCheck(cfg);
  }
}

function scheduleCheck(cfg) {
  if (scheduledTimer) {
    clearTimeout(scheduledTimer);
    scheduledTimer = null;
  }
  if (!cfg || !cfg.enabled || !cfg.expiresAt || cfg.notifiedPassId === cfg.passId) {
    return;
  }
  const delay = Math.max(0, Number(cfg.expiresAt) - Date.now());
  // Cap single timer at 24h to avoid 32-bit overflow while keeping active SW responsive
  const boundedDelay = Math.min(delay, 24 * 60 * 60 * 1000);
  scheduledTimer = setTimeout(() => {
    void evaluateExpiryAndNotify();
  }, boundedDelay);
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    self.clients.claim().then(() => evaluateExpiryAndNotify())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SYNC_EXPIRY_CONFIG") {
    event.waitUntil(
      (async () => {
        const existing = (await readConfig()) || {};
        const merged = {
          ...existing,
          ...data.payload,
          notifiedPassId:
            data.payload?.passId && data.payload.passId === existing.notifiedPassId
              ? existing.notifiedPassId
              : data.payload?.notifiedPassId || existing.notifiedPassId || null,
        };
        await writeConfig(merged);
        scheduleCheck(merged);
        if (merged.enabled && merged.expiresAt && Date.now() >= Number(merged.expiresAt)) {
          await evaluateExpiryAndNotify();
        }
      })()
    );
  } else if (data.type === "CHECK_EXPIRY_NOW") {
    event.waitUntil(evaluateExpiryAndNotify());
  } else if (data.type === "SHOW_TEST_NOTIFICATION") {
    event.waitUntil(
      showExpiryNotification(
        data.payload,
        "Pass expiry alerts are active on this device."
      )
    );
  }
});

self.addEventListener("periodicsync", (event) => {
  if (event.tag === "admin-temp-pass-check") {
    event.waitUntil(evaluateExpiryAndNotify());
  }
});

self.addEventListener("sync", (event) => {
  if (event.tag === "admin-temp-pass-check") {
    event.waitUntil(evaluateExpiryAndNotify());
  }
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : undefined };
  }
  event.waitUntil(
    showExpiryNotification(
      { username: payload.username || "Guest", passId: payload.passId || "push" },
      payload.body
    )
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/admin#security";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes("/admin") && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
