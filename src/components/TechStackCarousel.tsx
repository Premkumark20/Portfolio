import React, { useEffect, useRef, useState } from "react";
import { Code } from "lucide-react";
import { useDevicePerformance } from "@/hooks/useDevicePerformance";

const techList = [
  "Python",
  "React",
  "FastAPI",
  "Flask",
  "Docker",
  "Git",
  "GitHub",
  "JavaScript",
  "HTML",
  "CSS",
  "Bootstrap",
  "Redis",
  "PostgreSQL",
  "MySQL",
  "SQLite",
  "Google Cloud",
  "Ethereum",
];

const TechStackCarousel: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(true);
  const { config, prefersReducedMotion } = useDevicePerformance();

  const shouldAnimate = config.enableContinuousAnimations && !prefersReducedMotion && inView;

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={sectionRef} className="py-8 relative z-10 border-y border-white/10 bg-[#050816]/80 backdrop-blur-md overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 mb-4 text-center">
        <span className="text-[11px] font-mono text-gray-400 uppercase tracking-widest font-semibold">
          Core Technologies & Ecosystem
        </span>
      </div>

      {config.enableContinuousAnimations && !prefersReducedMotion ? (
        <div className="relative flex overflow-x-hidden">
          <div className="absolute left-0 top-0 bottom-0 w-20 bg-gradient-to-r from-[#050816] to-transparent z-20 pointer-events-none" />
          <div className="absolute right-0 top-0 bottom-0 w-20 bg-gradient-to-l from-[#050816] to-transparent z-20 pointer-events-none" />

          <div
            className="animate-marquee flex items-center gap-4"
            style={{ animationPlayState: shouldAnimate ? "running" : "paused" }}
          >
            {[...techList, ...techList].map((tech, index) => (
              <div
                key={index}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 hover:bg-blue-600/20 border border-white/10 hover:border-blue-400/30 transition-all duration-200 shrink-0 group cursor-default"
              >
                <Code className="w-3.5 h-3.5 text-blue-400 group-hover:text-cyan-300" />
                <span className="text-xs font-semibold font-mono text-gray-200 group-hover:text-white">
                  {tech}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="max-w-7xl mx-auto px-4 flex flex-wrap items-center justify-center gap-2.5">
          {techList.map((tech) => (
            <div
              key={tech}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/10 shrink-0"
            >
              <Code className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-xs font-semibold font-mono text-gray-200">{tech}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default TechStackCarousel;
