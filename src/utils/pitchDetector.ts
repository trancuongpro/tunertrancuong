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

export interface PitchDetectionOptions {
  minRms?: number;
  minClarity?: number;
  minFreq?: number;
  maxFreq?: number;
}

export interface PitchDetectionResult {
  frequency: number;
  rms: number;
  clarity: number;
}

/**
 * McLeod Pitch Method (NSDF - Normalized Square Difference Function) with DC removal
 * and parabolic interpolation. Strongly rejects non-tonal background noise via normalized
 * clarity scoring and prevents octave jumping via first-strong-peak selection.
 */
export function detectPitch(
  buffer: Float32Array,
  sampleRate: number,
  options: PitchDetectionOptions = {}
): PitchDetectionResult {
  const {
    minRms = 0.016,
    minClarity = 0.80,
    minFreq = 40,
    maxFreq = 1200,
  } = options;

  const size = buffer.length;
  if (size < 64) {
    return { frequency: -1, rms: 0, clarity: 0 };
  }

  // 1. Remove DC offset and compute RMS energy
  let mean = 0;
  for (let i = 0; i < size; i++) {
    mean += buffer[i];
  }
  mean /= size;

  const centered = new Float32Array(size);
  let sumSquare = 0;
  for (let i = 0; i < size; i++) {
    const val = buffer[i] - mean;
    centered[i] = val;
    sumSquare += val * val;
  }
  const rms = Math.sqrt(sumSquare / size);

  // Proximity / energy gate: reject distant or faint background sounds
  if (rms < minRms) {
    return { frequency: -1, rms, clarity: 0 };
  }

  // 2. Prefix sum of squares for O(1) NSDF denominator lookup per lag
  const prefixSq = new Float64Array(size + 1);
  for (let i = 0; i < size; i++) {
    const v = centered[i];
    prefixSq[i + 1] = prefixSq[i] + v * v;
  }
  const totalEnergy = prefixSq[size];
  if (totalEnergy <= 1e-9) {
    return { frequency: -1, rms, clarity: 0 };
  }

  // 3. Compute NSDF across valid lag range
  const maxPeriod = Math.min(size - 2, Math.floor(sampleRate / minFreq));
  const minPeriod = Math.max(4, Math.floor(sampleRate / maxFreq));
  const startLag = Math.max(2, Math.floor(minPeriod / 4));

  if (maxPeriod <= minPeriod + 2) {
    return { frequency: -1, rms, clarity: 0 };
  }

  const nsdf = new Float32Array(maxPeriod + 1);

  for (let lag = startLag; lag <= maxPeriod; lag++) {
    let acf = 0;
    const limit = size - lag;
    for (let i = 0; i < limit; i++) {
      acf += centered[i] * centered[i + lag];
    }
    const energySum = prefixSq[limit] + (totalEnergy - prefixSq[lag]);
    nsdf[lag] = energySum > 1e-9 ? (2 * acf) / energySum : 0;
  }

  // 4. Collect key maxima inside positive lobes AFTER the first negative/zero crossing
  let crossedZero = false;
  let inPositiveLobe = false;
  let lobeMaxLag = -1;
  let lobeMaxVal = -Infinity;

  const keyMaxima: Array<{ lag: number; val: number }> = [];

  for (let lag = startLag; lag <= maxPeriod; lag++) {
    const val = nsdf[lag];

    if (!crossedZero) {
      if (val <= 0) {
        crossedZero = true;
      }
      continue;
    }

    if (val > 0) {
      if (!inPositiveLobe) {
        inPositiveLobe = true;
        lobeMaxLag = lag;
        lobeMaxVal = val;
      } else if (val > lobeMaxVal) {
        lobeMaxVal = val;
        lobeMaxLag = lag;
      }
    } else if (inPositiveLobe) {
      if (lobeMaxLag >= minPeriod && lobeMaxLag < maxPeriod) {
        keyMaxima.push({ lag: lobeMaxLag, val: lobeMaxVal });
      }
      inPositiveLobe = false;
      lobeMaxLag = -1;
      lobeMaxVal = -Infinity;
    }
  }

  if (inPositiveLobe && lobeMaxLag >= minPeriod && lobeMaxLag < maxPeriod) {
    keyMaxima.push({ lag: lobeMaxLag, val: lobeMaxVal });
  }

  if (keyMaxima.length === 0) {
    return { frequency: -1, rms, clarity: 0 };
  }

  // Find global maximum clarity among positive lobes
  let maxPeakVal = -Infinity;
  for (let i = 0; i < keyMaxima.length; i++) {
    if (keyMaxima[i].val > maxPeakVal) {
      maxPeakVal = keyMaxima[i].val;
    }
  }

  // Reject non-periodic environmental noise (wind, chatter, clatter, static)
  if (maxPeakVal < minClarity) {
    return { frequency: -1, rms, clarity: Math.max(0, maxPeakVal) };
  }

  // Pick the FIRST key maximum >= 0.88 * global max to avoid sub-octave jumps
  const threshold = maxPeakVal * 0.88;
  let chosen = keyMaxima[0];
  for (let i = 0; i < keyMaxima.length; i++) {
    if (keyMaxima[i].val >= threshold) {
      chosen = keyMaxima[i];
      break;
    }
  }

  const bestLag = chosen.lag;
  const clarity = chosen.val;

  // 5. Parabolic interpolation around bestLag for sub-sample cent precision
  let exactLag = bestLag;
  if (bestLag > startLag && bestLag < maxPeriod) {
    const alpha = nsdf[bestLag - 1];
    const beta = nsdf[bestLag];
    const gamma = nsdf[bestLag + 1];

    const denominator = alpha - 2 * beta + gamma;
    if (Math.abs(denominator) > 1e-6) {
      const p = (0.5 * (alpha - gamma)) / denominator;
      if (Math.abs(p) <= 1) {
        exactLag = bestLag + p;
      }
    }
  }

  const frequency = sampleRate / exactLag;

  if (frequency >= minFreq && frequency <= maxFreq) {
    return { frequency, rms, clarity };
  }

  return { frequency: -1, rms, clarity: 0 };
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
