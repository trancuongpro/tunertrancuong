/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { TuningPreset, PitchData } from "../types";
import { Zap, Target } from "lucide-react";

interface InstrumentSelectorProps {
  presets: TuningPreset[];
  selectedPreset: TuningPreset;
  onSelectPreset: (presetId: string) => void;
  selectedStringIndex: number; // -1 if in Auto Mode or Chromatic
  onSelectStringIndex: (idx: number) => void;
  isAutoMode: boolean;
  onToggleAutoMode: () => void;
  pitchData: PitchData;
  onPlayReferenceTone: (freq: number) => void;
  playingFrequency: number | null;
}

export const InstrumentSelector: React.FC<InstrumentSelectorProps> = ({
  presets,
  selectedPreset,
  onSelectPreset,
  selectedStringIndex,
  onSelectStringIndex,
  isAutoMode,
  onToggleAutoMode,
  pitchData,
  onPlayReferenceTone,
  playingFrequency,
}) => {
  const isChromatic = selectedPreset.id === "chromatic";

  return (
    <div id="instrument-selector-container" className="w-full max-w-lg mx-auto flex flex-col gap-4 select-none">
      {/* Instrument Preset Tabs */}
      <div className="flex flex-col gap-2">
        <label className="text-[10px] font-mono text-white/30 uppercase tracking-widest pl-1 font-semibold">
          Lựa chọn nhạc cụ
        </label>
        <div id="preset-tabs" className="grid grid-cols-5 gap-1.5 bg-white/5 p-1 rounded-xl border border-white/10">
          {presets.map((preset) => {
            const isSelected = selectedPreset.id === preset.id;
            return (
              <button
                key={preset.id}
                id={`tab-preset-${preset.id}`}
                onClick={() => onSelectPreset(preset.id)}
                className={`py-2 px-1 text-center rounded-lg transition-all duration-300 flex flex-col items-center gap-1 cursor-pointer ${
                  isSelected
                    ? "bg-white/10 text-white shadow-md border border-white/10"
                    : "text-white/40 hover:text-white/80"
                }`}
              >
                <span className="text-[10px] font-bold truncate w-full">
                  {preset.name.split(" ")[0]}
                </span>
                <span className="text-[8px] opacity-75 truncate max-w-full">
                  {preset.id === "chromatic" ? "Tự do" : preset.vietnameseName.split(" ")[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Manual / Auto Toggle - Hidden on Chromatic Mode */}
      {!isChromatic && (
        <div className="flex items-center justify-between bg-[#0F1117] p-3 rounded-xl border border-white/10">
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-white/95 flex items-center gap-1.5">
              {isAutoMode ? (
                <>
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  Chế độ Tự Động (Auto)
                </>
              ) : (
                <>
                  <Target className="w-3.5 h-3.5 text-blue-500" />
                  Chế độ Thủ Công (Manual)
                </>
              )}
            </span>
            <span className="text-[10px] text-white/40 font-mono">
              {isAutoMode
                ? "Tự khóa dây gần nhất dựa trên cao độ"
                : "Chọn thủ công dây nhạc cụ muốn so"}
            </span>
          </div>

          <button
            id="toggle-auto-mode-btn"
            onClick={onToggleAutoMode}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono tracking-wide transition-all duration-300 cursor-pointer ${
              isAutoMode
                ? "bg-green-500/10 text-green-500 border border-green-500/20 shadow-[0_0_15px_rgba(34,197,94,0.15)]"
                : "bg-white/5 text-white/40 border border-white/5 hover:bg-white/10"
            }`}
          >
            {isAutoMode ? "AUTO: ON" : "MANUAL"}
          </button>
        </div>
      )}

    </div>
  );
};
