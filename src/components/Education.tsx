import React from "react";
import { motion } from "framer-motion";
import { GraduationCap, School, Calendar } from "lucide-react";
import { TiltCard } from "@/components/ui/TiltCard";
import { usePortfolio } from "@/context/PortfolioContext";
import { useAdaptiveMotion } from "@/hooks/useDevicePerformance";
import { capitalizeWords } from "@/lib/utils";

interface EducationItem {
  type: string;
  institution: string;
  location: string;
  degree: string;
  specialization: string;
  period: string;
  score: string;
  statusBadge: string;
  isPrimary: boolean;
}

const MONTH_INDEX: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

/**
 * Evaluates education status live from its period string against the current date
 * (e.g. "2022 - 2023" automatically resolves to "Completed" when past current date).
 */
function evaluateEducationStatus(
  period: string,
  fallbackStatus: string,
  now: Date
): { label: string; isCompleted: boolean } {
  const cleanPeriod = (period || "").trim();
  const cleanFallback = (fallbackStatus || "").trim();

  if (/\b(present|ongoing|current|now|pursuing)\b/i.test(cleanPeriod)) {
    return { label: "Currently Enrolled", isCompleted: false };
  }

  const parts = cleanPeriod.split(/\s*(?:[-–—]|\bto\b)\s*/i).map((p) => p.trim()).filter(Boolean);
  const endSegment = parts.length > 0 ? parts[parts.length - 1] : cleanPeriod;
  const yearMatches = endSegment.match(/\b(19|20)\d{2}\b/g);

  if (yearMatches && yearMatches.length > 0) {
    const endYear = parseInt(yearMatches[yearMatches.length - 1], 10);
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    const monthMatch = endSegment.match(
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i
    );
    const endMonth = monthMatch ? MONTH_INDEX[monthMatch[1].toLowerCase()] : undefined;

    if (endYear < currentYear) {
      return { label: "Completed", isCompleted: true };
    }
    if (endYear > currentYear) {
      return { label: "Currently Enrolled", isCompleted: false };
    }
    // Same year: compare month if available, otherwise respect explicit completed label or mark active
    if (typeof endMonth === "number") {
      return endMonth < currentMonth
        ? { label: "Completed", isCompleted: true }
        : { label: "Currently Enrolled", isCompleted: false };
    }
  }

  const isCompletedFallback = /completed|graduated|passed/i.test(cleanFallback);
  return {
    label: cleanFallback || "Completed",
    isCompleted: isCompletedFallback,
  };
}

const Education: React.FC = () => {
  const { data } = usePortfolio();
  const { viewport, sectionInitial, sectionAnimate, sectionTransition } = useAdaptiveMotion();
  const educationList = data?.educationList || [];
  const now = new Date();

  return (
    <section id="education" className="py-12 sm:py-24 relative z-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <motion.div
          initial={sectionInitial}
          whileInView={sectionAnimate}
          viewport={viewport}
          transition={sectionTransition}
          className="text-center space-y-3 sm:space-y-4 mb-8 sm:mb-16"
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-xs font-semibold uppercase tracking-wider">
            Academic History
          </div>
          <h2 className="text-2xl sm:text-5xl font-extrabold text-white">
            Education & <span className="text-gradient">Qualifications</span>
          </h2>
          <p className="text-gray-400 max-w-2xl mx-auto text-xs sm:text-base">
            Academic path and academic achievements.
          </p>
        </motion.div>

        {/* Timeline Layout */}
        <div className="max-w-4xl mx-auto relative">
          
          {/* Vertical Connecting Line */}
          <div className="absolute left-4 sm:left-1/2 top-4 bottom-4 w-0.5 bg-gradient-to-b from-blue-500 via-purple-500 to-cyan-500 -translate-x-1/2 block" />

          <div className="space-y-8 sm:space-y-10">
            {educationList.map((item, index) => {
              const isEven = index % 2 === 0;
              const liveStatus = evaluateEducationStatus(item.period, item.statusBadge, now);
              return (
                <div
                  key={index}
                  className={`relative flex flex-col sm:flex-row items-start sm:items-center pl-10 sm:pl-0 w-full ${
                    isEven ? "sm:flex-row-reverse" : ""
                  }`}
                >
                  {/* Timeline Center Node Dot */}
                  <div className="absolute left-4 sm:left-1/2 top-6 -translate-x-1/2 z-20 flex items-center justify-center w-7 h-7 sm:w-10 sm:h-10 rounded-full bg-[#050816] border-2 border-blue-500 shadow-lg shadow-blue-500/50">
                    {item.isPrimary ? (
                      <GraduationCap className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-cyan-400" />
                    ) : (
                      <School className="w-3 h-3 sm:w-4 sm:h-4 text-purple-400" />
                    )}
                  </div>

                  {/* Card Container with 3D Tilt */}
                  <div className="w-full sm:w-[calc(50%-2.5rem)]">
                    <TiltCard
                      index={index}
                      flipDirection={isEven ? "right" : "left"}
                      interactiveTag="Timeline 3D Asset"
                    >
                      <div
                        className={`glass-card glass-card-hover rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-white/10 relative overflow-hidden h-full ${
                          item.isPrimary
                            ? "border-blue-500/40 shadow-xl shadow-blue-500/10 bg-gradient-to-br from-[#111827]/90 via-[#111827]/70 to-blue-950/20"
                            : ""
                        }`}
                      >
                        {/* Top Badges */}
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/30">
                            <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                            {capitalizeWords(item.period)}
                          </span>

                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold border ${
                              !liveStatus.isCompleted
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm"
                                : "bg-white/5 text-gray-300 border-white/10"
                            }`}
                          >
                            {capitalizeWords(liveStatus.label)}
                          </span>
                        </div>

                        {/* Institution Title */}
                        <h3 className="text-base sm:text-xl font-bold text-white mb-1 leading-snug">
                          {capitalizeWords(item.institution)}
                        </h3>
                        <div className="text-xs sm:text-sm font-semibold text-gradient-purple mb-2">
                          {capitalizeWords(item.degree)}
                        </div>

                        {/* Specialization & Score */}
                        <div className="flex items-center justify-between text-[11px] sm:text-xs text-gray-400 pt-2 border-t border-white/10">
                          <span>{capitalizeWords(item.specialization)}</span>
                          <span className="font-mono text-cyan-300 font-bold bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
                            {item.score}
                          </span>
                        </div>

                      </div>
                    </TiltCard>
                  </div>

                </div>
              );
            })}
          </div>

        </div>

      </div>
    </section>
  );
};

export default Education;