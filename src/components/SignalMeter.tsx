/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { Mic, MicOff, Volume2 } from "lucide-react";

interface SignalMeterProps {
  rms: number;
  isActive: boolean;
  isPermissionGranted: boolean;
  onRequestMic: () => void;
}

export const SignalMeter: React.FC<SignalMeterProps> = ({
  rms,
  isActive,
  isPermissionGranted,
  onRequestMic,
}) => {
  // Convert rms (typically 0.0 to 1.0) into a percentage
  // We amplify it slightly because typical guitar/voice peaks are ~0.1 - 0.3 on standard mics.
  const normalizedLevel = Math.min(100, Math.round(rms * 450));
  const isTooQuiet = isActive && rms > 0 && rms < 0.007;
  const isHealthy = isActive && rms >= 0.007 && rms <= 0.15;
  const isVeryLoud = isActive && rms > 0.15;

  // Let's draw 12 discrete segments for the signal strength bar
  const totalSegments = 12;
  const activeSegmentsCount = !isActive ? 0 : Math.ceil((normalizedLevel / 100) * totalSegments);

  return (
    <div
      id="signal-meter-card"
      className="w-full max-w-lg mx-auto bg-[#0F1117] p-4 rounded-2xl border border-white/10 shadow-lg flex items-center justify-between gap-4 select-none"
    >
      {/* Mic Status Icon and Toggle Button */}
      <div className="flex items-center gap-3">
        <button
          id="mic-permission-btn"
          onClick={onRequestMic}
          className={`p-3 rounded-xl transition-all duration-300 cursor-pointer ${
            !isPermissionGranted
              ? "bg-white/5 border border-white/5 text-white/40 hover:bg-white/10"
              : !isActive
              ? "bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 border border-amber-500/20 shadow-[0_0_15px_rgba(245,158,11,0.15)]"
              : "bg-green-500/10 text-green-500 hover:bg-green-500/20 border border-green-500/20 shadow-[0_0_15px_rgba(34,197,94,0.15)]"
          }`}
          title={!isPermissionGranted ? "Cấp quyền Microphone" : isActive ? "Tắt micro" : "Bật micro"}
        >
          {!isPermissionGranted ? (
            <MicOff className="w-5 h-5 animate-pulse" />
          ) : isActive ? (
            <Mic className="w-5 h-5" />
          ) : (
            <MicOff className="w-5 h-5" />
          )}
        </button>

        <div className="flex flex-col">
          <span className="text-xs font-semibold text-white/90">
            {!isPermissionGranted
              ? "Yêu cầu Microphone"
              : isActive
              ? "Microphone đang bật"
              : "Microphone đang tắt"}
          </span>
          <span className="text-[10px] font-mono text-white/40">
            {!isPermissionGranted
              ? "Nhấn để cấp quyền ghi âm"
              : isActive
              ? isTooQuiet
                ? "Tín hiệu yếu (gảy dây mạnh hơn)"
                : isVeryLoud
                ? "Tín hiệu quá lớn"
                : "Đang nghe âm thanh..."
              : "Nhấn biểu tượng để bắt đầu"}
          </span>
        </div>
      </div>

      {/* LED Segment Volume Meter */}
      <div className="flex-1 max-w-[150px] flex flex-col gap-1 items-end">
        <div className="flex items-center gap-0.5 w-full h-4 justify-end">
          {Array.from({ length: totalSegments }).map((_, idx) => {
            const isActiveSegment = idx < activeSegmentsCount;
            // First 7 segments are green, next 3 are yellow, last 2 are red
            let colorClass = "bg-white/5";
            if (isActiveSegment) {
              if (idx < 7) {
                colorClass = "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.4)]";
              } else if (idx < 10) {
                colorClass = "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.4)]";
              } else {
                colorClass = "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.4)]";
              }
            }

            return (
              <div
                key={idx}
                className={`w-1.5 h-full rounded-sm transition-all duration-150 ${colorClass}`}
              />
            );
          })}
        </div>
        <div className="flex items-center gap-1 text-[9px] font-mono text-white/30 uppercase tracking-widest">
          <Volume2 className="w-3.5 h-3.5 text-white/30" />
          <span>Vol: {normalizedLevel}%</span>
        </div>
      </div>
    </div>
  );
};
