import { usePortfolio } from "@/context/PortfolioContext";
import { usePortfolioRealtime } from "@/hooks/usePortfolioRealtime";

/**
 * Unified hook combining live Portfolio data/actions with cross-device Realtime sync status.
 */
export function usePortfolioSync() {
  const portfolio = usePortfolio();
  const realtime = usePortfolioRealtime();
  return {
    ...portfolio,
    realtime,
  };
}
