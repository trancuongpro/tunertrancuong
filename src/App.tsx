/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useMemo } from "react";
import { TuningPreset, PitchData } from "./types";
import { getTuningPresets, getPitchData, detectPitch } from "./utils/pitchDetector";
import { TunerGauge } from "./components/TunerGauge";
import { SignalMeter } from "./components/SignalMeter";
import { InstrumentSelector } from "./components/InstrumentSelector";
import { TuningCalibration } from "./components/TuningCalibration";
import { Radio, ToggleLeft, ToggleRight, Info } from "lucide-react";

export default function App() {
  // State for reference frequency (Standard A4 = 440 Hz)
  const [referenceA4, setReferenceA4] = useState<number>(440);

  // Load Tuning presets based on A4 reference frequency
  const presets = useMemo(() => getTuningPresets(referenceA4), [referenceA4]);

  // Selected Instrument Preset (default is Chromatic)
  const [selectedPreset, setSelectedPreset] = useState<TuningPreset>(() => {
    return presets.find((p) => p.id === "chromatic") || presets[0];
  });

  // Sync selectedPreset when referenceA4 changes to update frequencies
  useEffect(() => {
    setSelectedPreset((curr) => {
      const updated = presets.find((p) => p.id === curr.id);
      return updated || presets[0];
    });
  }, [presets]);

  // Selected string index for Manual tuning mode (default -1 means Auto Mode)
  const [selectedStringIndex, setSelectedStringIndex] = useState<number>(-1);
  const [isAutoMode, setIsAutoMode] = useState<boolean>(true);

  // Audio system state
  const [isPermissionGranted, setIsPermissionGranted] = useState<boolean>(false);
  const [isActive, setIsActive] = useState<boolean>(false);
  const [rms, setRms] = useState<number>(0);
  const [pitchData, setPitchData] = useState<PitchData>({
    frequency: 0,
    cents: 0,
    noteName: "",
    octave: 0,
    standardFrequency: 0,
    midiNumber: 0,
    rms: 0,
    isDetected: false,
  });

  // Reference tone playing state
  const [playingFrequency, setPlayingFrequency] = useState<number | null>(null);

  // Audio Web API references
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);

  // Refs for tracking animation frame and states inside the requestAnimationFrame loop
  const animationFrameIdRef = useRef<number | null>(null);
  const isActiveRef = useRef<boolean>(false);
  const referenceA4Ref = useRef<number>(440);
  const frequencyHistoryRef = useRef<number[]>([]);
  const noSignalCountRef = useRef<number>(0);

  // Keep refs in sync with state
  referenceA4Ref.current = referenceA4;
  isActiveRef.current = isActive;

  // Handles moving average filtering to smoothen out visual needle vibrations
  const filterFrequency = (newFreq: number): number => {
    if (newFreq <= 0) {
      frequencyHistoryRef.current = [];
      return -1;
    }
    frequencyHistoryRef.current.push(newFreq);
    if (frequencyHistoryRef.current.length > 3) {
      frequencyHistoryRef.current.shift();
    }
    const sum = frequencyHistoryRef.current.reduce((a, b) => a + b, 0);
    return sum / frequencyHistoryRef.current.length;
  };

  // Handles stopping the tuner microphone audio stream safely
  const stopTuning = () => {
    setIsActive(false);
    isActiveRef.current = false;

    if (animationFrameIdRef.current) {
      cancelAnimationFrame(animationFrameIdRef.current);
      animationFrameIdRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (sourceRef.current) {
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }

    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.suspend();
      } catch (e) {}
    }

    setRms(0);
    setPitchData({
      frequency: 0,
      cents: 0,
      noteName: "",
      octave: 0,
      standardFrequency: 0,
      midiNumber: 0,
      rms: 0,
      isDetected: false,
    });
  };

  // Handles initializing the audio stream and pitch tracking loop
  const startTuning = async () => {
    // If we're playing a reference tone, turn it off
    if (playingFrequency !== null && oscRef.current) {
      try {
        oscRef.current.stop();
      } catch (e) {}
      oscRef.current = null;
      setPlayingFrequency(null);
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setIsPermissionGranted(true);
      setIsActive(true);
      isActiveRef.current = true;

      // Initialize browser AudioContext lazily
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      sourceRef.current = ctx.createMediaStreamSource(stream);
      analyserRef.current = ctx.createAnalyser();
      analyserRef.current.fftSize = 2048; // Excellent tradeoff between resolution and latency

      sourceRef.current.connect(analyserRef.current);

      const bufferLength = analyserRef.current.fftSize;
      const dataArray = new Float32Array(bufferLength);

      // Pitch tracking frame processor
      const updatePitch = () => {
        if (!analyserRef.current || !isActiveRef.current) return;

        analyserRef.current.getFloatTimeDomainData(dataArray);

        // Perform time-domain autocorrelation pitch detection
        const { frequency: rawFreq, rms: currentRms } = detectPitch(dataArray, ctx.sampleRate);

        setRms(currentRms);

        if (rawFreq > 0) {
          noSignalCountRef.current = 0;
          // Apply low-pass frequency averaging for silky-smooth dial animations
          const smoothedFreq = filterFrequency(rawFreq);

          // Get pitch parameters (Note name, cents, octave, standard frequency)
          let finalPitchInfo = getPitchData(smoothedFreq, currentRms, referenceA4Ref.current);

          // If in MANUAL mode, override the closest note parsing to map exclusively to the selected string
          if (selectedPreset.id !== "chromatic" && !isAutoMode && selectedStringIndex >= 0) {
            const targetString = selectedPreset.strings[selectedStringIndex];
            
            // Map cents calculation relative to the manually selected target string
            const manualCents = Math.round(1200 * Math.log2(smoothedFreq / targetString.frequency));
            
            finalPitchInfo = {
              frequency: smoothedFreq,
              cents: manualCents,
              noteName: targetString.noteName,
              octave: targetString.octave,
              standardFrequency: targetString.frequency,
              midiNumber: targetString.octave * 12 + 12 + getNoteOffset(targetString.noteName),
              rms: currentRms,
              isDetected: true,
            };
          }

          setPitchData(finalPitchInfo);
        } else {
          // Add standard decay hangover so brief string plucks don't cause visual screen flicker
          if (noSignalCountRef.current > 12) {
            filterFrequency(-1); // Clear historical buffer
            setPitchData({
              frequency: 0,
              cents: 0,
              noteName: "",
              octave: 0,
              standardFrequency: 0,
              midiNumber: 0,
              rms: currentRms,
              isDetected: false,
            });
          } else {
            noSignalCountRef.current++;
          }
        }

        animationFrameIdRef.current = requestAnimationFrame(updatePitch);
      };

      noSignalCountRef.current = 0;
      animationFrameIdRef.current = requestAnimationFrame(updatePitch);
    } catch (err) {
      console.error("Failed to access audio microphone: ", err);
      setIsPermissionGranted(false);
      setIsActive(false);
      isActiveRef.current = false;
    }
  };

  // Helper to map note name back to semitone offset (used for manual pitch override index)
  const getNoteOffset = (name: string): number => {
    const list = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    return list.indexOf(name);
  };

  // Triggers/Stops standard plucking synth reference tone generator
  const playReferenceTone = (frequency: number) => {
    // If microphone is running, stop it first to prevent feedback screeching
    if (isActive) {
      stopTuning();
    }

    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") {
      ctx.resume();
    }

    // Toggle off if clicking the same note playing currently
    if (oscRef.current && playingFrequency === frequency) {
      try {
        oscRef.current.stop();
      } catch (e) {}
      oscRef.current = null;
      setPlayingFrequency(null);
      return;
    }

    // Stop active oscillators
    if (oscRef.current) {
      try {
        oscRef.current.stop();
      } catch (e) {}
      oscRef.current = null;
    }

    setPlayingFrequency(frequency);

    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    // Use a clean and resonant triangle wave (excellent physical-string plucking simulation)
    osc.type = "triangle";
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);

    // Warm pluck envelope
    gainNode.gain.setValueAtTime(0, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.04); // quick anti-pop attack
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.8); // elegant fade decay over 1.8s

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 1.8);

    oscRef.current = osc;

    // Reset playing trigger state upon finish
    setTimeout(() => {
      setPlayingFrequency((curr) => (curr === frequency ? null : curr));
    }, 1800);
  };

  // Toggles mic input
  const handleToggleMic = () => {
    if (isActive) {
      stopTuning();
    } else {
      startTuning();
    }
  };

  // Handles changing target presets (Guitar, Chromatic, Violin, etc)
  const handleSelectPreset = (presetId: string) => {
    const preset = presets.find((p) => p.id === presetId);
    if (preset) {
      setSelectedPreset(preset);
      setSelectedStringIndex(-1); // Reset manual index to automatic mode by default
      setIsAutoMode(true);
    }
  };

  // Handles clicking a string target directly
  const handleSelectStringIndex = (idx: number) => {
    setSelectedStringIndex(idx);
    setIsAutoMode(false); // Direct click forces Manual lock-in
  };

  // Handles toggling Auto/Manual mode
  const handleToggleAutoMode = () => {
    if (isAutoMode) {
      // Switch to manual mode, default select the first string of the preset
      setIsAutoMode(false);
      setSelectedStringIndex(0);
    } else {
      setIsAutoMode(true);
      setSelectedStringIndex(-1);
    }
  };

  // Cleanup effect on unmount
  useEffect(() => {
    return () => {
      if (animationFrameIdRef.current) {
        cancelAnimationFrame(animationFrameIdRef.current);
      }
      if (oscRef.current) {
        try {
          oscRef.current.stop();
        } catch (e) {}
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#E0E0E0] flex flex-col items-center py-8 px-4 font-sans antialiased overflow-y-auto relative">
      {/* Decorative ambient background glows */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-green-500/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-10 right-1/4 w-96 h-96 bg-green-500/5 rounded-full blur-[120px] pointer-events-none" />

      {/* Main Core Container */}
      <div className="w-full max-w-lg flex flex-col gap-5 z-10">
        {/* Header Branding */}
        <header id="app-header" className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <div className="bg-green-500/10 p-2.5 rounded-xl border border-green-500/20 shadow-[0_0_15px_rgba(34,197,94,0.15)]">
              <Radio className="w-5.5 h-5.5 text-green-500 animate-pulse" />
            </div>
            <div className="flex flex-col">
              <h1 className="text-xl font-bold tracking-tight text-white">
                Trần Cường Tuner
              </h1>
              <p className="text-[10px] font-mono text-white/40 uppercase tracking-widest font-semibold">
                Chuẩn quốc tế • Pitch Perfect
              </p>
            </div>
          </div>

          <div className="text-[11px] bg-white/5 border border-white/10 rounded-md px-3 py-1.5 font-mono text-white/50 flex items-center gap-1.5 shadow-md">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-500"></span>
            </span>
            <span>A4 = {referenceA4} Hz</span>
          </div>
        </header>

        {/* Real-time Tuner Gauge Needle Display */}
        <TunerGauge pitchData={pitchData} referenceA4={referenceA4} />

        {/* Real-time Microphone Signal Level Indicator */}
        <SignalMeter
          rms={rms}
          isActive={isActive}
          isPermissionGranted={isPermissionGranted}
          onRequestMic={handleToggleMic}
        />

        {/* Instrument Tuning Presets Board */}
        <InstrumentSelector
          presets={presets}
          selectedPreset={selectedPreset}
          onSelectPreset={handleSelectPreset}
          selectedStringIndex={selectedStringIndex}
          onSelectStringIndex={handleSelectStringIndex}
          isAutoMode={isAutoMode}
          onToggleAutoMode={handleToggleAutoMode}
          pitchData={pitchData}
          onPlayReferenceTone={playReferenceTone}
          playingFrequency={playingFrequency}
        />

        {/* Reference Frequency Calibration Settings & Help Guide */}
        <TuningCalibration
          referenceA4={referenceA4}
          onReferenceA4Change={setReferenceA4}
        />

        {/* Footer Credit */}
        <footer className="text-center py-4 flex flex-col gap-1 items-center justify-center opacity-60">
          <div className="flex items-center gap-1.5 text-[10px] font-mono text-white/30">
            <Info className="w-3.5 h-3.5" />
            <span>Phát hiện tần số chuẩn xác thời gian thực</span>
          </div>
          <p className="text-[9px] font-mono text-white/20 uppercase tracking-wider">
            Thiết Kế Bởi Trần Cường - Zalo 0907860662
          </p>
        </footer>
      </div>
    </div>
  );
}
