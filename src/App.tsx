import { lazy, Suspense, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { PortfolioProvider } from "@/context/PortfolioContext";
import { PortfolioRealtimeProvider } from "@/context/PortfolioRealtimeProvider";
import { PerformanceProvider } from "@/components/PerformanceProvider";
import { SeoHead } from "@/components/SeoHead";
import { pingSupabaseKeepAlive } from "@/lib/supabaseClient";
import { registerMainServiceWorker } from "@/lib/adminNotifications";
import Index from "./pages/Index";

const AdminPage = lazy(() => import("./pages/AdminPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

// Get basename for GitHub Pages deployment
const basename = import.meta.env.PROD && window.location.hostname.includes('github.io') 
  ? '/Portfolio' 
  : '';

const App = () => {
  useEffect(() => {
    void registerMainServiceWorker();
    // Defer keep-alive so initial portfolio_data & image fetch gets full network priority
    const timer = window.setTimeout(() => {
      void pingSupabaseKeepAlive();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <PerformanceProvider>
        <PortfolioProvider>
          <PortfolioRealtimeProvider>
            <TooltipProvider>
              <Toaster />
              <Sonner />
              <BrowserRouter
                basename={basename}
                future={{
                  v7_startTransition: true,
                  v7_relativeSplatPath: true,
                }}
              >
                <SeoHead />
                <Suspense fallback={<div className="min-h-screen bg-[#050816]" />}>
                  <Routes>
                    <Route path="/" element={<Index />} />
                    <Route path="/admin" element={<AdminPage />} />
                    {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
              </BrowserRouter>
            </TooltipProvider>
          </PortfolioRealtimeProvider>
        </PortfolioProvider>
      </PerformanceProvider>
    </QueryClientProvider>
  );
};

export default App;
