import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import CustomCursor from "@/components/CustomCursor";
import Navigation from "@/components/Navigation";
import Hero from "@/components/Hero";
import TechStackCarousel from "@/components/TechStackCarousel";
import About from "@/components/About";
import Services from "@/components/Services";
import Experience from "@/components/Experience";
import Education from "@/components/Education";
import Projects from "@/components/Projects";
import Skills from "@/components/Skills";
import Certifications from "@/components/Certifications";
import Contact from "@/components/Contact";
import Footer from "@/components/Footer";
import { usePortfolio } from "@/context/PortfolioContext";
import { useDevicePerformance } from "@/hooks/useDevicePerformance";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { getAssetUrl } from "@/lib/utils";
import { DEFAULT_PROFILE_DATA_URL } from "@/lib/defaultProfile";

const ThreeBackground = lazy(() => import("@/components/ThreeBackground"));

const Index: React.FC = () => {
  const { data, loading } = usePortfolio();
  const { prefersReducedMotion } = useDevicePerformance();
  const [isRevealed, setIsRevealed] = useState(false);
  const [transitionDone, setTransitionDone] = useState(false);
  const hasTriggeredRevealRef = useRef(false);

  // Prevent up/down scrolling while the one-time initial blur loading transition is active
  useBodyScrollLock(!isRevealed);

  useEffect(() => {
    const safetyTimer = window.setTimeout(() => {
      hasTriggeredRevealRef.current = true;
      setIsRevealed(true);
    }, prefersReducedMotion ? 500 : 1200);
    return () => window.clearTimeout(safetyTimer);
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (!isRevealed || transitionDone) return;
    const doneTimer = window.setTimeout(() => {
      setTransitionDone(true);
    }, prefersReducedMotion ? 160 : 350);
    return () => window.clearTimeout(doneTimer);
  }, [isRevealed, transitionDone, prefersReducedMotion]);

  useEffect(() => {
    if (hasTriggeredRevealRef.current || loading) return;

    let cancelled = false;
    let settled = false;
    let rafId = 0;

    const triggerReveal = () => {
      if (cancelled || hasTriggeredRevealRef.current) return;
      hasTriggeredRevealRef.current = true;
      setIsRevealed(true);
    };

    const finishOnNextFrame = () => {
      if (settled || cancelled) return;
      settled = true;
      rafId = window.requestAnimationFrame(triggerReveal);
    };

    const primaryProfile = data?.profileImages?.find((p) => p.isPrimary) || data?.profileImages?.[0];
    const profileSrc = primaryProfile?.fileData
      ? (primaryProfile.fileData.startsWith("data:") ? primaryProfile.fileData : getAssetUrl(primaryProfile.fileData))
      : DEFAULT_PROFILE_DATA_URL;

    if (profileSrc) {
      if (profileSrc.startsWith("data:")) {
        // Inline data URL is already in memory with CSV; decode briefly or reveal immediately
        const img = new Image();
        img.src = profileSrc;
        if (img.complete) {
          finishOnNextFrame();
        } else if (typeof img.decode === "function") {
          Promise.race([
            img.decode().catch(() => undefined),
            new Promise((resolve) => window.setTimeout(resolve, 100)),
          ]).finally(finishOnNextFrame);
        } else {
          img.onload = finishOnNextFrame;
          img.onerror = finishOnNextFrame;
        }
      } else {
        const img = new Image();
        img.onload = finishOnNextFrame;
        img.onerror = finishOnNextFrame;
        img.src = profileSrc;
        if (img.complete) {
          finishOnNextFrame();
        }
      }
    } else {
      finishOnNextFrame();
    }

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [loading, data?.profileImages]);

  const revealWrapperClass = transitionDone
    ? ""
    : prefersReducedMotion
      ? `transition-opacity duration-150 ${isRevealed ? "opacity-100" : "opacity-0 pointer-events-none"}`
      : `transition-[filter,opacity] duration-300 ease-out will-change-[filter,opacity] ${
          isRevealed
            ? "blur-0 opacity-100"
            : "blur-[18px] opacity-35 pointer-events-none select-none"
        }`;

  return (
    <div className="min-h-screen bg-[#050816] text-white relative selection:bg-blue-500/30 selection:text-blue-200">
      {/* 3D WebGL Three.js Background (lazy-loaded so it never delays Hero/image paint) */}
      <Suspense fallback={null}>
        <ThreeBackground />
      </Suspense>

      {/* Mouse Follower Glow */}
      <CustomCursor />

      <div className={revealWrapperClass}>
        {/* Sticky Navigation */}
        <Navigation />

        {/* Main Content Sections */}
        <main className="relative z-10">
          <Hero />
          <TechStackCarousel />
          <About />
          <Experience />
          <Services />
          <Education />
          <Projects />
          <Skills />
          <Certifications />
          <Contact />
        </main>

        {/* Footer */}
        <Footer />
      </div>
    </div>
  );
};

export default Index;
