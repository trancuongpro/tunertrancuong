/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from "react";
import { motion } from "motion/react";
import { PitchData } from "../types";

interface TunerGaugeProps {
  pitchData: PitchData;
  referenceA4: number;
}

export const TunerGauge: React.FC<TunerGaugeProps> = ({ pitchData, referenceA4 }) => {
  const { frequency, cents, noteName, octave, standardFrequency, isDetected } = pitchData;

  // Determine tuning status
  // <= 3 cents is considered professionally in-tune
  const isInTune = isDetected && Math.abs(cents) <= 3;
  const isFlat = isDetected && cents < -3;
  const isSharp = isDetected && cents > 3;

  // Set visual status colors
  const statusColor = useMemo(() => {
    if (!isDetected) return "neutral";
    return isInTune ? "green" : "red";
  }, [isDetected, isInTune]);

  // Color tailwind classes mapping
  const colorMap = {
    neutral: {
      text: "text-white/40",
      bg: "bg-white/10",
      border: "border-white/10",
      accent: "text-white/40",
      glow: "shadow-none",
      bgLight: "bg-[#0F1117]",
      fill: "fill-white/20",
    },
    green: {
      text: "text-green-500",
      bg: "bg-green-500",
      border: "border-green-500/40",
      accent: "text-green-500",
      glow: "shadow-[0_0_40px_rgba(34,197,94,0.25)]",
      bgLight: "bg-[#0F1117]",
      fill: "fill-green-500",
    },
    red: {
      text: "text-red-500",
      bg: "bg-red-500",
      border: "border-red-500/40",
      accent: "text-red-500",
      glow: "shadow-[0_0_40px_rgba(239,68,68,0.25)]",
      bgLight: "bg-[#0F1117]",
      fill: "fill-red-500",
    },
  };

  const activeColors = colorMap[statusColor];

  // Calculate needle angle. Clamp cents between -50 and +50
  const clampedCents = Math.max(-50, Math.min(50, isDetected ? cents : 0));
  // Map -50..50 cents to -70deg..70deg
  const needleAngle = (clampedCents / 50) * 70;

  // Standard frequency representation
  const targetFrequencyFormatted = isDetected ? `${standardFrequency.toFixed(2)} Hz` : "--";
  const currentFrequencyFormatted = isDetected ? `${frequency.toFixed(2)} Hz` : "--";

  // Dynamic visual helper for cents
  const centsDisplay = isDetected
    ? cents > 0
      ? `+${cents} cents (Cao)`
      : cents < 0
      ? `${cents} cents (Thấp)`
      : "Chuẩn ±0.0 cents"
    : "--";

  // Generate tick marks for the gauge (every 10 cents from -50 to 50)
  const ticks = useMemo(() => {
    const list = [];
    for (let i = -50; i <= 50; i += 10) {
      list.push(i);
    }
    return list;
  }, []);

  return (
    <div id="tuner-gauge-container" className="flex flex-col items-center w-full max-w-lg mx-auto select-none">
      {/* Visual Tuner Arch Panel */}
      <div
        id="gauge-panel"
        className={`relative w-full aspect-[4/3] rounded-2xl border ${activeColors.border} ${activeColors.bgLight} ${activeColors.glow} p-6 flex flex-col items-center justify-between transition-all duration-300 shadow-2xl overflow-hidden`}
      >
        {/* Subtle radial background decorative glow */}
        <div
          className={`absolute -bottom-1/2 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full blur-3xl transition-all duration-500 opacity-15 ${activeColors.bg}`}
        />

        {/* Cents Header Tag */}
        <div className="z-10 flex items-center justify-between w-full">
          <span className="text-[10px] font-mono text-white/40 uppercase tracking-widest font-semibold">
            A4 = {referenceA4}Hz Standard
          </span>
          <span
            className={`text-[10px] font-mono font-semibold px-2.5 py-1 rounded-md tracking-wider ${
              isDetected
                ? isInTune
                  ? "bg-green-500/10 text-green-500 border border-green-500/20"
                  : "bg-red-500/10 text-red-500 border border-red-500/20"
                : "bg-white/5 text-white/40 border border-white/5"
            }`}
          >
            {!isDetected ? "ĐANG CHỜ ÂM THANH" : isInTune ? "CHUẨN (IN TUNE)" : cents < 0 ? "THẤP (FLAT)" : "CAO (SHARP)"}
          </span>
        </div>

        {/* Semi-circular Dial Visualization */}
        <div id="dial-visualizer" className="relative w-full h-44 mt-2 flex items-center justify-center">
          <svg className="w-full h-full max-w-[340px]" viewBox="0 0 200 120" fill="none">
            {/* Outer Arc track */}
            <path
              d="M 20,110 A 80,80 0 0,1 180,110"
              stroke="currentColor"
              strokeWidth="2"
              className="text-white/10"
              strokeLinecap="round"
            />

            {/* Inner guideline arc */}
            <path
              d="M 35,110 A 65,65 0 0,1 165,110"
              stroke="currentColor"
              strokeWidth="0.5"
              className="text-white/5"
              strokeDasharray="2,2"
            />

            {/* In-tune Center Safe Zone Indicator */}
            <path
              d="M 96,30 A 80,80 0 0,1 104,30"
              stroke="currentColor"
              strokeWidth="3"
              className="text-green-500/40"
            />

            {/* Scale Tick Marks */}
            {ticks.map((tick) => {
              const percent = (tick + 50) / 100;
              const angleDeg = 180 - percent * 180;
              const angleRad = (angleDeg * Math.PI) / 180;

              const isMajor = tick % 20 === 0 || tick === 0;
              const tickLength = isMajor ? 8 : 4;
              const rOuter = 80;
              const rInner = rOuter - tickLength;

              const x1 = 100 + rOuter * Math.cos(angleRad);
              const y1 = 110 - rOuter * Math.sin(angleRad);
              const x2 = 100 + rInner * Math.cos(angleRad);
              const y2 = 110 - rInner * Math.sin(angleRad);

              const isTickActive = isDetected && Math.abs(cents - tick) < 5;

              return (
                <g key={tick}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="currentColor"
                    strokeWidth={isMajor ? 1.5 : 0.8}
                    className={`transition-colors duration-200 ${
                      isTickActive
                        ? isInTune
                          ? "text-green-500"
                          : "text-red-500"
                        : tick === 0
                        ? "text-white/30"
                        : "text-white/10"
                    }`}
                  />
                  {isMajor && (
                    <text
                      x={100 + (rOuter - 14) * Math.cos(angleRad)}
                      y={110 - (rOuter - 14) * Math.sin(angleRad)}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize="6"
                      className={`font-mono transition-colors duration-200 ${
                        isTickActive
                          ? isInTune
                            ? "text-green-500 font-bold"
                            : "text-red-500 font-bold"
                          : "text-white/20"
                      }`}
                    >
                      {tick === 0 ? "0" : tick > 0 ? `+${tick}` : tick}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Center Pivot Point representation */}
            <circle cx="100" cy="110" r="4" className="fill-white/10" />
            <circle cx="100" cy="110" r="1.5" className={`transition-colors duration-300 ${activeColors.fill}`} />

            {/* Precise Pointer Needle */}
            <g
              transform={`rotate(${needleAngle}, 100, 110)`}
              className="transition-transform duration-150 ease-out"
            >
              {/* Outer shadow/glow needle line */}
              <line
                x1="100"
                y1="110"
                x2="100"
                y2="24"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className={`opacity-40 blur-[1px] transition-colors duration-300 ${activeColors.text}`}
              />
              {/* Core solid needle line */}
              <line
                x1="100"
                y1="110"
                x2="100"
                y2="25"
                stroke="currentColor"
                strokeWidth="1"
                strokeLinecap="round"
                className={`transition-colors duration-300 ${activeColors.text}`}
              />
            </g>
          </svg>

          {/* Large Dynamic Note Readout Display */}
          <div className="absolute bottom-1 flex flex-col items-center">
            <div className="flex items-baseline justify-center">
              <span
                id="detected-note-name"
                className={`text-7xl font-bold leading-none tracking-tighter transition-all duration-300 ${
                  isDetected ? activeColors.text : "text-white/10"
                } ${isDetected && isInTune ? "drop-shadow-[0_0_20px_rgba(34,197,94,0.3)]" : isDetected ? "drop-shadow-[0_0_20px_rgba(239,68,68,0.3)]" : ""}`}
              >
                {isDetected ? noteName : "--"}
              </span>
              {isDetected && (
                <span
                  id="detected-note-octave"
                  className="text-2xl font-semibold ml-1 text-white/40"
                >
                  {octave}
                </span>
              )}
            </div>
            <div className="h-6 mt-1 flex items-center justify-center">
              <span
                className={`text-[11px] font-mono uppercase tracking-widest transition-colors duration-300 ${
                  isDetected
                    ? isInTune
                      ? "text-green-500 font-bold"
                      : "text-red-500 font-bold"
                    : "text-white/20"
                }`}
              >
                {centsDisplay}
              </span>
            </div>
          </div>
        </div>

        {/* Real-time Indicator Horizontal Slider Scale */}
        <div className="w-full mt-2 z-10">
          <div className="flex justify-between text-[9px] font-mono text-white/30 px-1 mb-1.5 uppercase tracking-wider">
            <span>FLAT (-50c)</span>
            <span className={isInTune ? "text-green-500 font-bold" : ""}>Perfect</span>
            <span>SHARP (+50c)</span>
          </div>
          <div className="relative w-full h-2.5 bg-white/5 rounded-full overflow-hidden border border-white/5 flex items-center">
            {/* Center target tick */}
            <div className="absolute left-1/2 top-0 bottom-0 w-[2px] bg-white/20 -translate-x-1/2 z-10" />

            {/* Target zone green boundary highlighting */}
            <div className="absolute left-[47%] right-[47%] top-0 bottom-0 bg-green-500/10 border-l border-r border-green-500/20 z-0" />

            {/* Sliding cursor point */}
            {isDetected && (
              <motion.div
                id="slider-cursor"
                initial={false}
                animate={{ x: `${50 + clampedCents}%` }}
                transition={{ type: "spring", stiffness: 180, damping: 15 }}
                className="absolute left-0 -ml-1.5 w-3 h-3 rounded-full flex items-center justify-center z-20"
              >
                <div
                  className={`w-2 h-2 rounded-full shadow-lg ${
                    isInTune ? "bg-green-500 ring-2 ring-green-500/20 shadow-[0_0_8px_rgba(34,197,94,0.6)]" : "bg-red-500 ring-2 ring-red-500/20 shadow-[0_0_8px_rgba(239,68,68,0.6)]"
                  }`}
                />
              </motion.div>
            )}
          </div>
        </div>
      </div>

      {/* Numeric and Standard Frequencies Sub-Panel */}
      <div
        id="stats-panel"
        className="w-full grid grid-cols-2 gap-4 mt-5 bg-[#0F1117] p-5 rounded-2xl border border-white/10 shadow-lg z-10"
      >
        <div className="flex flex-col items-center py-1 border-r border-white/10">
          <span className="text-[10px] font-mono text-white/30 uppercase tracking-widest font-semibold mb-1">
            Tần số hiện tại
          </span>
          <span
            id="tuner-current-hz"
            className={`text-xl font-mono font-bold ${
              isDetected ? "text-white" : "text-white/20"
            }`}
          >
            {currentFrequencyFormatted}
          </span>
        </div>
        <div className="flex flex-col items-center py-1">
          <span className="text-[10px] font-mono text-white/30 uppercase tracking-widest font-semibold mb-1">
            Tần số tiêu chuẩn
          </span>
          <span
            id="tuner-target-hz"
            className={`text-xl font-mono font-bold ${
              isDetected ? "text-white" : "text-white/20"
            }`}
          >
            {targetFrequencyFormatted}
          </span>
        </div>
      </div>
    </div>
  );
};
