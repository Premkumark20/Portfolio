import React, { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { useDevicePerformance } from "@/hooks/useDevicePerformance";

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  index?: number;
  flipDirection?: "left" | "right" | "up" | "down";
  interactiveTag?: string;
}

export const TiltCard: React.FC<TiltCardProps> = ({
  children,
  className = "",
  onClick,
  index = 0,
  flipDirection = "up",
}) => {
  const { tier, config, isTouchDevice, prefersReducedMotion } = useDevicePerformance();
  const cardRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);

  const allowTilt = config.enableTilt && !isTouchDevice && !prefersReducedMotion;
  const isMinimal = prefersReducedMotion || tier === "low";
  const isMedium = tier === "balanced" || isTouchDevice;

  useEffect(() => {
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!allowTilt) return;
    const el = cardRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    const maxTilt = tier === "balanced" ? 6 : 10;
    const rotateX = -(y / (rect.height / 2)) * maxTilt;
    const rotateY = (x / (rect.width / 2)) * maxTilt;

    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      if (cardRef.current) {
        cardRef.current.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateZ(10px) scale(1.015)`;
      }
    });
  };

  const handleMouseLeave = () => {
    if (!allowTilt) return;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (cardRef.current) {
      cardRef.current.style.transform = "perspective(1000px) rotateX(0deg) rotateY(0deg) translateZ(0px) scale(1)";
    }
  };

  const getInitialState = () => {
    if (isMinimal) {
      return { opacity: 1, y: 0 };
    }
    if (isMedium || !config.enable3D) {
      return { opacity: 0, y: 20 };
    }
    switch (flipDirection) {
      case "left":
        return { opacity: 0, y: 40, rotateY: -18, rotateX: 8, transformPerspective: 1000 };
      case "right":
        return { opacity: 0, y: 40, rotateY: 18, rotateX: 8, transformPerspective: 1000 };
      case "down":
        return { opacity: 0, y: -40, rotateX: -18, transformPerspective: 1000 };
      case "up":
      default:
        return { opacity: 0, y: 45, rotateX: 14, transformPerspective: 1000 };
    }
  };

  return (
    <motion.div
      initial={getInitialState()}
      whileInView={{ opacity: 1, y: 0, rotateX: 0, rotateY: 0 }}
      viewport={{ once: tier !== "high" || isTouchDevice, amount: isMinimal ? 0.05 : 0.12 }}
      transition={{
        duration: isMinimal ? 0 : isMedium ? 0.32 : 0.6,
        delay: isMinimal ? 0 : Math.min(index, 4) * (isMedium ? 0.03 : 0.06),
        ease: [0.16, 1, 0.3, 1],
      }}
      className="w-full"
    >
      <div
        ref={cardRef}
        onMouseMove={allowTilt ? handleMouseMove : undefined}
        onMouseLeave={allowTilt ? handleMouseLeave : undefined}
        onClick={onClick}
        className={`transition-transform duration-200 ease-out relative group ${className}`}
        style={
          allowTilt
            ? { transformStyle: "preserve-3d" }
            : undefined
        }
      >
        {children}
      </div>
    </motion.div>
  );
};
