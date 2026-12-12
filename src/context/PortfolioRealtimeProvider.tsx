import React, { createContext, useCallback, useEffect, useState } from "react";
import { portfolioSyncService, SyncTelemetry } from "@/services/portfolioSyncService";

export interface PortfolioRealtimeContextValue extends SyncTelemetry {
  syncNow: () => Promise<boolean>;
}

export const PortfolioRealtimeContext = createContext<PortfolioRealtimeContextValue | undefined>(
  undefined
);

/**
 * Lightweight companion provider exposing live Supabase Realtime telemetry & manual reconciliation
 * without duplicating PortfolioContext state or creating extra WebSocket subscriptions.
 */
export const PortfolioRealtimeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [telemetry, setTelemetry] = useState<SyncTelemetry>(() => portfolioSyncService.getTelemetry());

  useEffect(() => {
    return portfolioSyncService.subscribeTelemetry(setTelemetry);
  }, []);

  const syncNow = useCallback(async () => {
    return portfolioSyncService.reconcileFromCloud();
  }, []);

  return (
    <PortfolioRealtimeContext.Provider value={{ ...telemetry, syncNow }}>
      {children}
    </PortfolioRealtimeContext.Provider>
  );
};
