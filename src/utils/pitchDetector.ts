/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PitchData, TuningPreset } from "../types";

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/**
 * Calculates MIDI note, note name, and cents deviation from frequency and reference A4.
 */
export function getPitchData(frequency: number, rms: number, referenceA4: number): PitchData {
  if (frequency <= 0 || isNaN(frequency)) {
    return {
      frequency: 0,
      cents: 0,
      noteName: "",
      octave: 0,
      standardFrequency: 0,
      midiNumber: 0,
      rms,
      isDetected: false,
    };
  }

  // Formula: midi = 12 * log2(f / A4) + 69
  const noteIndex = 12 * Math.log2(frequency / referenceA4) + 69;
  const midiNumber = Math.round(noteIndex);
  
  // Handle edge cases of negative MIDI indices gracefully
  const normalizedIndex = ((midiNumber % 12) + 12) % 12;
  const noteName = NOTE_NAMES[normalizedIndex];
  const octave = Math.floor(midiNumber / 12) - 1;
  
  // standard frequency: f = A4 * 2^((midi - 69) / 12)
  const standardFrequency = referenceA4 * Math.pow(2, (midiNumber - 69) / 12);
  
  // cents deviation = 1200 * log2(f / f_standard)
  const cents = Math.round(1200 * Math.log2(frequency / standardFrequency));

  return {
    frequency,
    cents,
    noteName,
    octave,
    standardFrequency,
    midiNumber,
    rms,
    isDetected: true,
  };
}

/**
 * Auto-correlation pitch detection algorithm with center clipping and parabolic interpolation.
 * It takes a buffer of float samples in range [-1.0, 1.0] and returns detected frequency (Hz) and rms volume.
 */
export function detectPitch(buffer: Float32Array, sampleRate: number): { frequency: number; rms: number } {
  const size = buffer.length;
  
  // 1. Calculate RMS (root-mean-square) volume
  let sumSquare = 0;
  for (let i = 0; i < size; i++) {
    const val = buffer[i];
    sumSquare += val * val;
  }
  const rms = Math.sqrt(sumSquare / size);

  // If the volume is too low, don't perform pitch detection (avoid background noise)
  if (rms < 0.007) {
    return { frequency: -1, rms };
  }

  // 2. Perform Center Clipping to clean up harmonics/overtones
  // This helps isolate the core fundamental pitch of a string.
  let maxVal = 0;
  for (let i = 0; i < size; i++) {
    const absVal = Math.abs(buffer[i]);
    if (absVal > maxVal) maxVal = absVal;
  }
  
  const clipThreshold = maxVal * 0.25; // Clip lower 25% amplitude
  const clippedBuffer = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const val = buffer[i];
    if (Math.abs(val) > clipThreshold) {
      clippedBuffer[i] = val > 0 ? val - clipThreshold : val + clipThreshold;
    } else {
      clippedBuffer[i] = 0;
    }
  }

  // 3. Compute Autocorrelation
  // Search for frequencies from 45 Hz up to 1200 Hz
  const minFreq = 45;
  const maxFreq = 1200;
  const maxPeriod = Math.min(size, Math.floor(sampleRate / minFreq));
  const minPeriod = Math.floor(sampleRate / maxFreq);
  
  const r = new Float32Array(maxPeriod);
  
  for (let lag = minPeriod; lag < maxPeriod; lag++) {
    let sum = 0;
    for (let i = 0; i < size - lag; i++) {
      sum += clippedBuffer[i] * clippedBuffer[i + lag];
    }
    r[lag] = sum;
  }

  // 4. Find the absolute peak in the search range after the initial correlation dip
  let bestLag = -1;
  let maxCorrelation = -1;
  
  // Locate local maxima in the correlation sequence
  for (let lag = minPeriod; lag < maxPeriod - 1; lag++) {
    if (r[lag] > r[lag - 1] && r[lag] > r[lag + 1]) {
      if (r[lag] > maxCorrelation) {
        maxCorrelation = r[lag];
        bestLag = lag;
      }
    }
  }

  if (bestLag === -1 || maxCorrelation <= 0) {
    return { frequency: -1, rms };
  }

  // 5. Parabolic Interpolation for sub-sample accuracy (essential for high-precision cents)
  let exactLag = bestLag;
  if (bestLag > minPeriod && bestLag < maxPeriod - 1) {
    const alpha = r[bestLag - 1];
    const beta = r[bestLag];
    const gamma = r[bestLag + 1];
    
    const denominator = alpha - 2 * beta + gamma;
    if (Math.abs(denominator) > 1e-5) {
      const p = 0.5 * (alpha - gamma) / denominator;
      exactLag = bestLag + p;
    }
  }

  const frequency = sampleRate / exactLag;
  
  // Frequency boundaries check
  if (frequency >= minFreq && frequency <= maxFreq) {
    return { frequency, rms };
  }

  return { frequency: -1, rms };
}

/**
 * Generate standard instrument presets based on the custom A4 calibration
 */
export function getTuningPresets(referenceA4: number): TuningPreset[] {
  const getFreq = (midi: number) => referenceA4 * Math.pow(2, (midi - 69) / 12);

  return [
    {
      id: "chromatic",
      name: "Chromatic",
      vietnameseName: "Bán âm (Tự do)",
      icon: "Activity",
      strings: [],
    },
    {
      id: "guitar",
      name: "Guitar (Standard)",
      vietnameseName: "Guitar Standard",
      icon: "Music",
      strings: [
        { label: "6E", noteName: "E", octave: 2, frequency: getFreq(40) },
        { label: "5A", noteName: "A", octave: 2, frequency: getFreq(45) },
        { label: "4D", noteName: "D", octave: 3, frequency: getFreq(50) },
        { label: "3G", noteName: "G", octave: 3, frequency: getFreq(55) },
        { label: "2B", noteName: "B", octave: 3, frequency: getFreq(59) },
        { label: "1E", noteName: "E", octave: 4, frequency: getFreq(64) },
      ],
    },
    {
      id: "ukulele",
      name: "Ukulele (Standard)",
      vietnameseName: "Ukulele Standard",
      icon: "Flame",
      strings: [
        { label: "4G", noteName: "G", octave: 4, frequency: getFreq(67) },
        { label: "3C", noteName: "C", octave: 4, frequency: getFreq(60) },
        { label: "2E", noteName: "E", octave: 4, frequency: getFreq(64) },
        { label: "1A", noteName: "A", octave: 4, frequency: getFreq(69) },
      ],
    },
    {
      id: "violin",
      name: "Violin (Standard)",
      vietnameseName: "Vĩ cầm (Violin)",
      icon: "Sparkles",
      strings: [
        { label: "4G", noteName: "G", octave: 3, frequency: getFreq(55) },
        { label: "3D", noteName: "D", octave: 4, frequency: getFreq(62) },
        { label: "2A", noteName: "A", octave: 4, frequency: getFreq(69) },
        { label: "1E", noteName: "E", octave: 5, frequency: getFreq(76) },
      ],
    },
    {
      id: "bass",
      name: "Bass Guitar (4-String)",
      vietnameseName: "Guitar Bass",
      icon: "Volume2",
      strings: [
        { label: "4E", noteName: "E", octave: 1, frequency: getFreq(28) },
        { label: "3A", noteName: "A", octave: 1, frequency: getFreq(33) },
        { label: "2D", noteName: "D", octave: 2, frequency: getFreq(38) },
        { label: "1G", noteName: "G", octave: 2, frequency: getFreq(43) },
      ],
    },
  ];
}
