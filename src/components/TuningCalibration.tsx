/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { Info, HelpCircle, Sliders } from "lucide-react";

interface TuningCalibrationProps {
  referenceA4: number;
  onReferenceA4Change: (hz: number) => void;
}

export const TuningCalibration: React.FC<TuningCalibrationProps> = ({
  referenceA4,
  onReferenceA4Change,
}) => {
  return (
    <div
      id="tuning-calibration-card"
      className="w-full max-w-lg mx-auto bg-[#0F1117] p-5 rounded-2xl border border-white/10 shadow-lg flex flex-col gap-4 select-none"
    >
      {/* Reference Pitch Adjuster (A4) */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-white/90 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-green-500" />
            Tần số tham chiếu A4
          </span>
          <span id="reference-hz-display" className="text-xs font-mono font-bold bg-white/5 text-white px-2.5 py-0.5 rounded-md border border-white/10">
            {referenceA4} Hz
          </span>
        </div>
        <div className="flex items-center gap-4">
          <input
            id="reference-pitch-slider"
            type="range"
            min="432"
            max="446"
            value={referenceA4}
            onChange={(e) => onReferenceA4Change(parseInt(e.target.value, 10))}
            className="w-full h-1.5 bg-white/5 rounded-lg appearance-none cursor-pointer accent-green-500 border border-white/5"
          />
        </div>
        <div className="flex justify-between text-[9px] font-mono text-white/35 uppercase tracking-wider">
          <span>432 Hz (Cổ điển)</span>
          <span className="text-white/60">440 Hz (Chuẩn Quốc Tế)</span>
          <span>446 Hz</span>
        </div>
      </div>

      {/* Elegant User Guide */}
      <div className="border-t border-white/10 pt-3 flex flex-col gap-2">
        <span className="text-xs font-semibold text-white/90 flex items-center gap-1.5">
          <HelpCircle className="w-3.5 h-3.5 text-white/40" />
          Hướng dẫn so dây nhanh:
        </span>
        <ul className="text-[11px] leading-relaxed text-white/50 space-y-1.5 pl-1">
          <li className="flex items-start gap-2">
            <span className="w-4 h-4 rounded bg-white/5 text-[10px] font-bold flex items-center justify-center text-white/40 shrink-0 mt-0.5">1</span>
            <span>Cấp quyền truy cập <strong>Microphone</strong> và gảy một dây đàn đơn âm trên nhạc cụ của bạn.</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="w-4 h-4 rounded bg-white/5 text-[10px] font-bold flex items-center justify-center text-white/40 shrink-0 mt-0.5">2</span>
            <span>Quan sát <strong>Dây Đàn</strong> được phát hiện tự động, hoặc chọn thủ công để tập trung so nốt đó.</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="w-4 h-4 rounded bg-white/5 text-[10px] font-bold flex items-center justify-center text-white/40 shrink-0 mt-0.5">3</span>
            <span>Nhìn kim chỉ: Lệch trái là <strong>Thấp (Flat - đỏ)</strong>, lệch phải là <strong>Cao (Sharp - đỏ)</strong>. Kim chỉ chính giữa và hiện <strong>Xanh Lá</strong> là dây đã chuẩn.</span>
          </li>
        </ul>
      </div>
    </div>
  );
};
