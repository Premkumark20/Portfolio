import { supabase } from "@/lib/supabaseClient";
import {
  clearCSVFromStorage,
  generateCSVFromData,
  getDefaultData,
  hasCSVField,
  parseCSVData,
  PortfolioData,
  saveCSVToServer,
  saveCSVToStorage,
} from "@/lib/csvData";
import {
  appendVersionParam,
  diffPortfolioSections,
  hashContent,
  invalidateSectionCache,
  PortfolioSectionKey,
  recordSectionCacheVersions,
} from "@/services/portfolioCacheService";

export type SyncStatus =
  | "connected"
  | "connecting"
  | "reconnecting"
  | "offline"
  | "error";

export interface SyncTelemetry {
  status: SyncStatus;
  lastSyncedAt: number | null;
  lastSyncLatencyMs: number | null;
  lastChangedSections: PortfolioSectionKey[];
  isOnline: boolean;
}

export interface SavePublishResult {
  ok: boolean;
  error?: string;
  latencyMs?: number;
  changedSections: PortfolioSectionKey[];
}

type RealtimeDataHandler = (
  incoming: PortfolioData,
  changedSections: PortfolioSectionKey[],
  rawCsv: string,
  latencyMs: number | null
) => void;

type ResetHandler = () => void;
type TelemetryListener = (telemetry: SyncTelemetry) => void;

const STORAGE_BUCKET = "portfolio-media";

class PortfolioSyncService {
  private channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
  private broadcastChannel: BroadcastChannel | null = null;
  private telemetryListeners = new Set<TelemetryListener>();
  private dataListeners = new Set<RealtimeDataHandler>();
  private resetListeners = new Set<ResetHandler>();
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private fallbackPollTimer: number | null = null;
  private isStarted = false;
  private lastKnownCsvHash = "";
  private getCurrentData: (() => PortfolioData | null) | null = null;

  private telemetry: SyncTelemetry = {
    status: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "connecting",
    lastSyncedAt: null,
    lastSyncLatencyMs: null,
    lastChangedSections: [],
    isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
  };

  private handleOnlineBound = () => {
    this.updateTelemetry({ isOnline: true, status: "reconnecting" });
    void this.reconcileFromCloud();
    this.ensureRealtimeSubscription();
  };

  private handleOfflineBound = () => {
    this.updateTelemetry({ isOnline: false, status: "offline" });
  };

  private handleVisibilityBound = () => {
    if (document.visibilityState === "visible") {
      void this.reconcileFromCloud();
      if (this.telemetry.status !== "connected") {
        this.ensureRealtimeSubscription();
      }
    }
  };

  private handleFocusBound = () => {
    void this.reconcileFromCloud();
    if (this.telemetry.status !== "connected") {
      this.ensureRealtimeSubscription();
    }
  };

  private handleStorageBound = (e: StorageEvent) => {
    if (e.key === "portfolio_custom_csv_data") {
      if (e.newValue) {
        this.processIncomingCsv(e.newValue, null);
      } else {
        this.emitReset();
      }
    }
  };

  private updateTelemetry(patch: Partial<SyncTelemetry>) {
    this.telemetry = { ...this.telemetry, ...patch };
    this.telemetryListeners.forEach((cb) => cb(this.telemetry));
  }

  public getTelemetry(): SyncTelemetry {
    return this.telemetry;
  }

  public subscribeTelemetry(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    listener(this.telemetry);
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }

  public setDataSourceAccessor(getter: () => PortfolioData | null, initialCsv?: string) {
    this.getCurrentData = getter;
    if (initialCsv) {
      this.lastKnownCsvHash = hashContent(initialCsv);
    }
  }

  public start(onData: RealtimeDataHandler, onReset: ResetHandler): () => void {
    this.dataListeners.add(onData);
    this.resetListeners.add(onReset);

    if (!this.isStarted && typeof window !== "undefined") {
      this.isStarted = true;
      window.addEventListener("online", this.handleOnlineBound);
      window.addEventListener("offline", this.handleOfflineBound);
      window.addEventListener("focus", this.handleFocusBound);
      window.addEventListener("storage", this.handleStorageBound);
      document.addEventListener("visibilitychange", this.handleVisibilityBound);

      this.initBroadcastChannel();
      this.ensureRealtimeSubscription();

      // Gentle backup reconciliation ONLY if Realtime isn't actively SUBSCRIBED (e.g. if PG publication disabled)
      this.fallbackPollTimer = window.setInterval(() => {
        if (document.visibilityState === "visible" && navigator.onLine) {
          void this.reconcileFromCloud();
        }
      }, 45000);
    }

    return () => {
      this.dataListeners.delete(onData);
      this.resetListeners.delete(onReset);
      if (this.dataListeners.size === 0 && this.resetListeners.size === 0) {
        this.stop();
      }
    };
  }

  private stop() {
    if (!this.isStarted || typeof window === "undefined") return;
    this.isStarted = false;
    window.removeEventListener("online", this.handleOnlineBound);
    window.removeEventListener("offline", this.handleOfflineBound);
    window.removeEventListener("focus", this.handleFocusBound);
    window.removeEventListener("storage", this.handleStorageBound);
    document.removeEventListener("visibilitychange", this.handleVisibilityBound);

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.fallbackPollTimer !== null) {
      window.clearInterval(this.fallbackPollTimer);
      this.fallbackPollTimer = null;
    }
    if (this.broadcastChannel) {
      this.broadcastChannel.close();
      this.broadcastChannel = null;
    }
    if (this.channel && supabase) {
      void supabase.removeChannel(this.channel);
      this.channel = null;
    }
  }

  private initBroadcastChannel() {
    if (typeof BroadcastChannel === "undefined" || this.broadcastChannel) return;
    try {
      this.broadcastChannel = new BroadcastChannel("portfolio_sync_channel");
      this.broadcastChannel.onmessage = (msg) => {
        if (msg.data?.type === "SYNC_DATA" && typeof msg.data.csv === "string") {
          this.processIncomingCsv(msg.data.csv, null);
        } else if (msg.data?.type === "RESET_DATA") {
          this.emitReset();
        } else if (msg.data === "RELOAD_DATA") {
          const customCsv = localStorage.getItem("portfolio_custom_csv_data");
          if (customCsv) this.processIncomingCsv(customCsv, null);
          else this.emitReset();
        }
      };
    } catch {
      /* BroadcastChannel unavailable */
    }
  }

  private ensureRealtimeSubscription() {
    if (!supabase) {
      this.updateTelemetry({ status: "error" });
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.updateTelemetry({ status: "offline", isOnline: false });
      return;
    }

    // Guarantee zero duplicate subscriptions
    if (this.channel) {
      void supabase.removeChannel(this.channel);
      this.channel = null;
    }

    this.updateTelemetry({ status: this.reconnectAttempts > 0 ? "reconnecting" : "connecting" });

    this.channel = supabase
      .channel("portfolio_sync_realtime_v1", {
        config: {
          broadcast: { self: false },
        },
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "portfolio_data", filter: "id=eq.main" },
        (payload: { new?: { content?: string }; eventType?: string }) => {
          if (payload?.eventType === "DELETE") {
            clearCSVFromStorage();
            this.emitReset();
            return;
          }
          const newContent = payload?.new?.content;
          if (typeof newContent === "string" && newContent.trim()) {
            this.processIncomingCsv(newContent, null);
          } else {
            void this.reconcileFromCloud();
          }
        }
      )
      .on(
        "broadcast",
        { event: "portfolio_sync" },
        (msg: { payload?: { sentAt?: number; changedSections?: PortfolioSectionKey[]; csvHash?: string } }) => {
          const sentAt = typeof msg?.payload?.sentAt === "number" ? msg.payload.sentAt : null;
          const latencyMs = sentAt ? Math.max(1, Date.now() - sentAt) : null;
          const changed = msg?.payload?.changedSections;
          if (Array.isArray(changed) && changed.length > 0) {
            invalidateSectionCache(changed);
          }
          void this.reconcileFromCloud(latencyMs);
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          this.reconnectAttempts = 0;
          this.updateTelemetry({
            status: "connected",
            lastSyncedAt: Date.now(),
          });
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          if (this.isStarted) {
            this.scheduleReconnect(status === "CLOSED" ? "reconnecting" : "error");
          }
        }
      });
  }

  private scheduleReconnect(nextStatus: SyncStatus) {
    if (typeof window === "undefined" || !this.isStarted) return;
    if (!navigator.onLine) {
      this.updateTelemetry({ status: "offline", isOnline: false });
      return;
    }
    this.updateTelemetry({ status: nextStatus });
    if (this.reconnectTimer !== null) return;

    const delayMs = Math.min(30000, 2000 * Math.pow(2, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.isStarted && navigator.onLine) {
        this.ensureRealtimeSubscription();
        void this.reconcileFromCloud();
      }
    }, delayMs);
  }

  public async reconcileFromCloud(broadcastLatencyMs: number | null = null): Promise<boolean> {
    if (!supabase) return false;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.updateTelemetry({ status: "offline", isOnline: false });
      return false;
    }
    const startMs = performance.now();
    try {
      const { data: row, error } = await supabase
        .from("portfolio_data")
        .select("content, updated_at")
        .eq("id", "main")
        .maybeSingle();

      if (error) {
        return false;
      }
      if (!row?.content || typeof row.content !== "string" || !row.content.trim()) {
        return false;
      }

      const incomingHash = hashContent(row.content);
      const measuredLatency = broadcastLatencyMs ?? Math.round(performance.now() - startMs);
      this.updateTelemetry({
        lastSyncedAt: Date.now(),
        ...(incomingHash !== this.lastKnownCsvHash ? { lastSyncLatencyMs: measuredLatency } : {}),
      });

      if (incomingHash !== this.lastKnownCsvHash) {
        this.processIncomingCsv(row.content, measuredLatency);
      }
      return true;
    } catch {
      return false;
    }
  }

  private processIncomingCsv(csvText: string, latencyMs: number | null) {
    try {
      if (!csvText || !csvText.trim()) return;
      const incomingHash = hashContent(csvText);
      if (incomingHash === this.lastKnownCsvHash) return;

      const fresh = parseCSVData(csvText);
      if (!fresh || !fresh.name) return;
      if (!hasCSVField(csvText, "about")) {
        fresh.about = getDefaultData().about;
      }

      this.lastKnownCsvHash = incomingHash;
      saveCSVToStorage(csvText);
      const current = this.getCurrentData ? this.getCurrentData() : null;
      const changedSections = diffPortfolioSections(current, fresh);
      invalidateSectionCache(changedSections);
      recordSectionCacheVersions(fresh);

      this.updateTelemetry({
        lastSyncedAt: Date.now(),
        lastSyncLatencyMs: latencyMs ?? this.telemetry.lastSyncLatencyMs,
        lastChangedSections: changedSections,
      });

      this.dataListeners.forEach((cb) => cb(fresh, changedSections, csvText, latencyMs));
    } catch {
      /* ignore malformed incoming csv */
    }
  }

  private emitReset() {
    this.lastKnownCsvHash = "";
    this.resetListeners.forEach((cb) => cb());
  }

  /**
   * Attempts uploading image/resume assets to Supabase Storage bucket (`portfolio-media`)
   * with a versioned cache-busting query string, falling back cleanly if the bucket isn't provisioned yet.
   */
  public async uploadMediaAsset(options: {
    folder: "profile" | "resumes" | "certificates";
    fileName: string;
    fileData: string;
    versionTag: string;
  }): Promise<string> {
    const { folder, fileName, fileData, versionTag } = options;
    if (!supabase || !fileData || !fileData.startsWith("data:")) {
      return appendVersionParam(fileData, versionTag);
    }

    try {
      const response = await fetch(fileData);
      const blob = await response.blob();
      const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${folder}/${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, blob, {
          upsert: true,
          cacheControl: "31536000",
          contentType: blob.type || undefined,
        });

      if (uploadError) {
        return fileData;
      }

      const { data: publicUrlData } = supabase.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(storagePath);

      if (publicUrlData?.publicUrl) {
        return appendVersionParam(publicUrlData.publicUrl, versionTag);
      }
      return fileData;
    } catch {
      return fileData;
    }
  }

  /**
   * Transactional Admin save: persists to Supabase DB first, confirms success, invalidates changed caches,
   * updates local storage/dev file, and broadcasts realtime change event to all connected devices & tabs.
   */
  public async saveAndPublish(
    previousData: PortfolioData | null,
    nextData: PortfolioData
  ): Promise<SavePublishResult> {
    const startMs = performance.now();
    const changedSections = diffPortfolioSections(previousData, nextData);
    const csvText = generateCSVFromData(nextData);
    const csvHash = hashContent(csvText);

    if (supabase) {
      const { error } = await supabase
        .from("portfolio_data")
        .upsert(
          {
            id: "main",
            content: csvText,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );

      if (error) {
        return {
          ok: false,
          error: error.message || "Failed to save portfolio changes to Supabase.",
          changedSections,
        };
      }
    }

    const latencyMs = Math.round(performance.now() - startMs);
    this.lastKnownCsvHash = csvHash;
    saveCSVToStorage(csvText);
    void saveCSVToServer(csvText);
    invalidateSectionCache(changedSections);
    recordSectionCacheVersions(nextData);

    this.updateTelemetry({
      lastSyncedAt: Date.now(),
      lastSyncLatencyMs: latencyMs,
      lastChangedSections: changedSections,
    });

    // Notify remote connected devices immediately via Supabase Realtime Broadcast
    if (this.channel && this.telemetry.status === "connected") {
      try {
        await this.channel.send({
          type: "broadcast",
          event: "portfolio_sync",
          payload: {
            sentAt: Date.now(),
            csvHash,
            changedSections,
          },
        });
      } catch {
        /* postgres_changes handles backup notification */
      }
    }

    // Notify same-origin browser tabs instantaneously
    if (typeof BroadcastChannel !== "undefined") {
      try {
        const bc = new BroadcastChannel("portfolio_sync_channel");
        bc.postMessage({ type: "SYNC_DATA", csv: csvText, changedSections });
        bc.close();
      } catch {
        /* ignore BroadcastChannel errors */
      }
    }

    return {
      ok: true,
      latencyMs,
      changedSections,
    };
  }
}

export const portfolioSyncService = new PortfolioSyncService();
