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
import { Radio } from "lucide-react";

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
  const hpf1Ref = useRef<BiquadFilterNode | null>(null);
  const hpf2Ref = useRef<BiquadFilterNode | null>(null);
  const lpf1Ref = useRef<BiquadFilterNode | null>(null);
  const lpf2Ref = useRef<BiquadFilterNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);

  // Refs for tracking animation frame and states inside the requestAnimationFrame loop
  const animationFrameIdRef = useRef<number | null>(null);
  const isActiveRef = useRef<boolean>(false);
  const referenceA4Ref = useRef<number>(440);
  const selectedPresetRef = useRef<TuningPreset>(selectedPreset);
  const isAutoModeRef = useRef<boolean>(isAutoMode);
  const selectedStringIndexRef = useRef<number>(selectedStringIndex);

  // Hidden noise-reduction & anti-jitter tracking refs
  const frequencyHistoryRef = useRef<number[]>([]);
  const smoothedFreqRef = useRef<number | null>(null);
  const isLockedRef = useRef<boolean>(false);
  const ambientRmsRef = useRef<number>(0.004);
  const candidateFreqsRef = useRef<number[]>([]);
  const lastAnalyzeTimeRef = useRef<number>(0);
  const lastValidTimeRef = useRef<number>(0);
  const lastUiUpdateTimeRef = useRef<number>(0);

  // Keep refs in sync with state
  referenceA4Ref.current = referenceA4;
  isActiveRef.current = isActive;
  selectedPresetRef.current = selectedPreset;
  isAutoModeRef.current = isAutoMode;
  selectedStringIndexRef.current = selectedStringIndex;

  // Determine optimal acoustic bandpass frequencies for the active instrument preset
  const getPresetBandpassConfig = (presetId: string) => {
    switch (presetId) {
      case "bass":
        return { hpf: 36, lpf: 500, minFreq: 35, maxFreq: 450 };
      case "guitar":
        return { hpf: 65, lpf: 1000, minFreq: 62, maxFreq: 900 };
      case "ukulele":
        return { hpf: 150, lpf: 1200, minFreq: 140, maxFreq: 1000 };
      case "violin":
        return { hpf: 150, lpf: 1400, minFreq: 140, maxFreq: 1350 };
      case "chromatic":
      default:
        return { hpf: 40, lpf: 1250, minFreq: 38, maxFreq: 1200 };
    }
  };

  // Update active BiquadFilter cutoffs dynamically when preset changes
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const { hpf, lpf } = getPresetBandpassConfig(selectedPreset.id);
    if (hpf1Ref.current) hpf1Ref.current.frequency.setValueAtTime(hpf, ctx.currentTime);
    if (hpf2Ref.current) hpf2Ref.current.frequency.setValueAtTime(hpf, ctx.currentTime);
    if (lpf1Ref.current) lpf1Ref.current.frequency.setValueAtTime(lpf, ctx.currentTime);
    if (lpf2Ref.current) lpf2Ref.current.frequency.setValueAtTime(lpf, ctx.currentTime);
  }, [selectedPreset]);

  // Compute median of an array of numbers (rejects single-frame outlier spikes)
  const getMedian = (values: number[]): number => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  const resetTrackingState = () => {
    frequencyHistoryRef.current = [];
    smoothedFreqRef.current = null;
    isLockedRef.current = false;
    candidateFreqsRef.current = [];
    lastValidTimeRef.current = 0;
  };

  // Handles stopping the tuner microphone audio stream safely
  const stopTuning = () => {
    setIsActive(false);
    isActiveRef.current = false;
    resetTrackingState();

    if (animationFrameIdRef.current) {
      cancelAnimationFrame(animationFrameIdRef.current);
      animationFrameIdRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    [sourceRef, hpf1Ref, hpf2Ref, lpf1Ref, lpf2Ref].forEach((nodeRef) => {
      if (nodeRef.current) {
        try {
          nodeRef.current.disconnect();
        } catch (e) {}
        nodeRef.current = null;
      }
    });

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
      // Disable browser autoGainControl so distant room noise stays quieter than 20-40cm instrument sound
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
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

      const { hpf, lpf } = getPresetBandpassConfig(selectedPresetRef.current.id);

      sourceRef.current = ctx.createMediaStreamSource(stream);

      // 24 dB/octave cascaded bandpass filter to isolate instrument fundamentals and block room noise
      hpf1Ref.current = ctx.createBiquadFilter();
      hpf1Ref.current.type = "highpass";
      hpf1Ref.current.frequency.value = hpf;
      hpf1Ref.current.Q.value = 0.707;

      hpf2Ref.current = ctx.createBiquadFilter();
      hpf2Ref.current.type = "highpass";
      hpf2Ref.current.frequency.value = hpf;
      hpf2Ref.current.Q.value = 0.707;

      lpf1Ref.current = ctx.createBiquadFilter();
      lpf1Ref.current.type = "lowpass";
      lpf1Ref.current.frequency.value = lpf;
      lpf1Ref.current.Q.value = 0.707;

      lpf2Ref.current = ctx.createBiquadFilter();
      lpf2Ref.current.type = "lowpass";
      lpf2Ref.current.frequency.value = lpf;
      lpf2Ref.current.Q.value = 0.707;

      analyserRef.current = ctx.createAnalyser();
      analyserRef.current.fftSize = 4096; // High low-end resolution & steady time window

      sourceRef.current.connect(hpf1Ref.current);
      hpf1Ref.current.connect(hpf2Ref.current);
      hpf2Ref.current.connect(lpf1Ref.current);
      lpf1Ref.current.connect(lpf2Ref.current);
      lpf2Ref.current.connect(analyserRef.current);

      const bufferLength = analyserRef.current.fftSize;
      const dataArray = new Float32Array(bufferLength);

      resetTrackingState();
      ambientRmsRef.current = 0.004;
      lastAnalyzeTimeRef.current = 0;
      lastUiUpdateTimeRef.current = 0;

      // Pitch tracking frame processor (~22 Hz analysis cadence, ~13 Hz calmed needle updates)
      const updatePitch = (now: number) => {
        if (!analyserRef.current || !isActiveRef.current) return;

        // Throttle DSP analysis to every ~45ms for consistent, low-jitter measurements
        if (now - lastAnalyzeTimeRef.current < 45) {
          animationFrameIdRef.current = requestAnimationFrame(updatePitch);
          return;
        }
        lastAnalyzeTimeRef.current = now;

        analyserRef.current.getFloatTimeDomainData(dataArray);

        const { minFreq, maxFreq } = getPresetBandpassConfig(selectedPresetRef.current.id);
        const locked = isLockedRef.current;

        // Proximity gate with hysteresis + adaptive room noise floor (optimized for 20-40cm mic distance)
        const minRms = locked
          ? Math.max(0.008, Math.min(0.03, ambientRmsRef.current * 1.45))
          : Math.max(0.016, Math.min(0.055, ambientRmsRef.current * 2.6));
        const minClarity = locked ? 0.74 : 0.83;

        const { frequency: rawFreq, rms: currentRms } = detectPitch(dataArray, ctx.sampleRate, {
          minRms,
          minClarity,
          minFreq,
          maxFreq,
        });

        let shouldUpdateUi = now - lastUiUpdateTimeRef.current >= 75;

        if (rawFreq > 0) {
          let acceptedFreq: number | null = null;

          if (!locked || smoothedFreqRef.current === null) {
            // Require 2 consecutive consistent readings before locking from idle (rejects room knocks/clicks)
            const candidates = candidateFreqsRef.current;
            if (
              candidates.length === 0 ||
              Math.abs(1200 * Math.log2(rawFreq / candidates[0])) <= 60
            ) {
              candidates.push(rawFreq);
            } else {
              candidateFreqsRef.current = [rawFreq];
            }

            if (candidateFreqsRef.current.length >= 2) {
              const initFreq = getMedian(candidateFreqsRef.current);
              isLockedRef.current = true;
              frequencyHistoryRef.current = [initFreq];
              smoothedFreqRef.current = initFreq;
              candidateFreqsRef.current = [];
              acceptedFreq = initFreq;
              shouldUpdateUi = true;
            }
          } else {
            const centsJump = Math.abs(1200 * Math.log2(rawFreq / smoothedFreqRef.current));

            if (centsJump > 80) {
              // Large pitch change (> 0.8 semitone): require 3 consecutive consistent frames to switch notes
              const candidates = candidateFreqsRef.current;
              if (
                candidates.length === 0 ||
                Math.abs(1200 * Math.log2(rawFreq / candidates[0])) <= 55
              ) {
                candidates.push(rawFreq);
              } else {
                candidateFreqsRef.current = [rawFreq];
              }

              if (candidateFreqsRef.current.length >= 3) {
                const nextFreq = getMedian(candidateFreqsRef.current);
                frequencyHistoryRef.current = [nextFreq];
                smoothedFreqRef.current = nextFreq;
                candidateFreqsRef.current = [];
                acceptedFreq = nextFreq;
                shouldUpdateUi = true;
              }
            } else {
              // Normal fine tuning within the same note: median outlier filter + damped EMA
              candidateFreqsRef.current = [];
              const history = frequencyHistoryRef.current;
              history.push(rawFreq);
              if (history.length > 7) {
                history.shift();
              }
              const medianFreq = getMedian(history);
              smoothedFreqRef.current = smoothedFreqRef.current * 0.82 + medianFreq * 0.18;
              acceptedFreq = smoothedFreqRef.current;
            }
          }

          if (acceptedFreq !== null) {
            lastValidTimeRef.current = now;

            if (shouldUpdateUi) {
              lastUiUpdateTimeRef.current = now;
              setRms(currentRms);

              let finalPitchInfo = getPitchData(acceptedFreq, currentRms, referenceA4Ref.current);

              const activePreset = selectedPresetRef.current;
              const autoMode = isAutoModeRef.current;
              const strIndex = selectedStringIndexRef.current;

              // If in MANUAL mode, override the closest note parsing to map exclusively to the selected string
              if (activePreset.id !== "chromatic" && !autoMode && strIndex >= 0) {
                const targetString = activePreset.strings[strIndex];
                if (targetString) {
                  const manualCents = Math.round(1200 * Math.log2(acceptedFreq / targetString.frequency));
                  finalPitchInfo = {
                    frequency: acceptedFreq,
                    cents: manualCents,
                    noteName: targetString.noteName,
                    octave: targetString.octave,
                    standardFrequency: targetString.frequency,
                    midiNumber: targetString.octave * 12 + 12 + getNoteOffset(targetString.noteName),
                    rms: currentRms,
                    isDetected: true,
                  };
                }
              }

              setPitchData(finalPitchInfo);
            }
          } else if (shouldUpdateUi) {
            lastUiUpdateTimeRef.current = now;
            setRms(currentRms);
          }
        } else {
          // Track ambient noise floor slowly while idle
          if (!locked) {
            candidateFreqsRef.current = [];
            ambientRmsRef.current =
              ambientRmsRef.current * 0.94 + Math.min(currentRms, 0.04) * 0.06;
          }

          if (shouldUpdateUi) {
            lastUiUpdateTimeRef.current = now;
            setRms(currentRms);
          }

          // Time-based decay hangover (650ms) so natural string fade doesn't flicker
          if (locked && now - lastValidTimeRef.current > 650) {
            resetTrackingState();
            lastUiUpdateTimeRef.current = now;
            setRms(currentRms);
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
          }
        }

        animationFrameIdRef.current = requestAnimationFrame(updatePitch);
      };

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

          <div className="flex flex-col items-end gap-1">
            <div className="text-[11px] bg-white/5 border border-white/10 rounded-md px-3 py-1.5 font-mono text-white/50 flex items-center gap-1.5 shadow-md">
              <span className="relative flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-500"></span>
              </span>
              <span>A4 = {referenceA4} Hz</span>
            </div>
            <span className="text-[10px] font-mono font-bold tracking-wider px-1 animate-neon-flash select-none">
              Trần Cường DEV
            </span>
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
      </div>
    </div>
  );
}
