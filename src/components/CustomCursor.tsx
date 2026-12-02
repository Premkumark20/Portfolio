import React, { useEffect, useRef } from "react";
import { useDevicePerformance } from "@/hooks/useDevicePerformance";

const CustomCursor: React.FC = () => {
  const { config, isTouchDevice, prefersReducedMotion } = useDevicePerformance();
  const cursorRef = useRef<HTMLDivElement>(null);

  const enabled = config.enableCustomCursor && !isTouchDevice && !prefersReducedMotion;

  useEffect(() => {
    if (!enabled) return;

    let mouseX = -300;
    let mouseY = -300;
    let isHovered = false;
    let rafId = 0;
    let dirty = false;

    const updateDOM = () => {
      rafId = 0;
      const el = cursorRef.current;
      if (!el || !dirty) return;
      dirty = false;
      const size = isHovered ? 350 : 250;
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;
      el.style.background = isHovered
        ? "radial-gradient(circle, rgba(59, 130, 246, 0.15) 0%, rgba(139, 92, 246, 0.08) 45%, transparent 70%)"
        : "radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, rgba(6, 182, 212, 0.05) 50%, transparent 70%)";
    };

    const scheduleUpdate = () => {
      dirty = true;
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateDOM);
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      scheduleUpdate();
    };

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const nextHovered = Boolean(
        target.tagName === "BUTTON" ||
          target.tagName === "A" ||
          target.closest("button") ||
          target.closest("a") ||
          target.getAttribute("role") === "button"
      );
      if (nextHovered !== isHovered) {
        isHovered = nextHovered;
        scheduleUpdate();
      }
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("mouseover", handleMouseOver, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseover", handleMouseOver);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      ref={cursorRef}
      className="fixed top-0 left-0 pointer-events-none z-50 rounded-full hidden md:block"
      style={{
        width: "250px",
        height: "250px",
        transform: "translate3d(-300px, -300px, 0) translate(-50%, -50%)",
        background:
          "radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, rgba(6, 182, 212, 0.05) 50%, transparent 70%)",
      }}
    />
  );
};

export default CustomCursor;
