/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface NoteInfo {
  name: string;
  octave: number;
  frequency: number;
  midiNumber: number;
}

export interface PitchData {
  frequency: number;
  cents: number;
  noteName: string;
  octave: number;
  standardFrequency: number;
  midiNumber: number;
  rms: number; // Volume signal level
  isDetected: boolean;
}

export interface StringTarget {
  label: string; // e.g. "6E", "1A"
  noteName: string; // e.g. "E", "A"
  octave: number;
  frequency: number;
}

export interface TuningPreset {
  id: string;
  name: string;
  vietnameseName: string;
  icon: string; // Lucide icon name or emoji representation
  strings: StringTarget[];
}
