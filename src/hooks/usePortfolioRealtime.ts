import { useContext } from "react";
import { PortfolioRealtimeContext } from "@/context/PortfolioRealtimeProvider";

/**
 * Subscribes a component to live cross-device synchronization status, latency, and changed sections.
 */
export function usePortfolioRealtime() {
  const ctx = useContext(PortfolioRealtimeContext);
  if (!ctx) {
    throw new Error("usePortfolioRealtime must be used within a PortfolioRealtimeProvider");
  }
  return ctx;
}
