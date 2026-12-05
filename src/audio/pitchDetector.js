/**
 * Pure JavaScript YIN-inspired autocorrelation pitch detector
 * tuned for acoustic guitar (E2 ~ 82.4 Hz) and ukulele (up to ~1000 Hz).
 */

import { NOTE_NAMES, midiToFreq } from '../data/musicData.js';

/**
 * Computes root-mean-square signal amplitude of a time-domain audio buffer.
 */
export function computeRms(samples) {
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / samples.length);
}

/**
 * Detects fundamental frequency in Hz from a Float32Array time-domain buffer.
 * Returns null if silence or unpitched noise.
 */
export function detectPitch(samples, sampleRate, minFreq = 55, maxFreq = 1100) {
  const n = samples.length;
  if (n < 512) return null;

  // 1. RMS energy gate to ignore silence / background hum (sensitive enough for mobile mics)
  const rms = computeRms(samples);
  if (rms < 0.0025) return null;

  // 2. YIN difference function d(tau)
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(Math.floor(n / 2), Math.ceil(sampleRate / minFreq));
  if (maxTau <= minTau) return null;

  const diff = new Float32Array(maxTau + 1);
  const windowSize = Math.floor(n / 2);

  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < windowSize; i++) {
      const delta = samples[i] - samples[i + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }

  // 3. Cumulative mean normalized difference function (CMNDF)
  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  // 4. Absolute threshold search for first local minimum below threshold
  const threshold = 0.15;
  let bestTau = -1;

  for (let tau = minTau; tau <= maxTau; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  // Fallback: global minimum in range only if clearly periodic (rejects room noise jumps)
  if (bestTau === -1) {
    let minVal = 0.24;
    for (let tau = minTau; tau <= maxTau; tau++) {
      if (cmndf[tau] < minVal) {
        minVal = cmndf[tau];
        bestTau = tau;
      }
    }
  }

  if (bestTau === -1) return null;

  // 5. Parabolic interpolation on diff[] around bestTau for sub-sample precision
  let refinedTau = bestTau;
  if (bestTau > 1 && bestTau < maxTau) {
    const s0 = diff[bestTau - 1];
    const s1 = diff[bestTau];
    const s2 = diff[bestTau + 1];
    const denom = 2 * (s0 + s2 - 2 * s1);
    if (Math.abs(denom) > 1e-10) {
      refinedTau = bestTau + (s0 - s2) / denom;
    }
  }

  const freq = sampleRate / refinedTau;
  if (!Number.isFinite(freq) || freq < minFreq || freq > maxFreq) return null;
  return freq;
}

/**
 * Converts a frequency in Hz to nearest musical note, octave, target Hz, and cents offset.
 */
export function freqToNoteInfo(freq) {
  const exactMidi = 69 + 12 * Math.log2(freq / 440);
  const nearestMidi = Math.round(exactMidi);
  const cents = Math.round((exactMidi - nearestMidi) * 100);
  const note = NOTE_NAMES[((nearestMidi % 12) + 12) % 12];
  const octave = Math.floor(nearestMidi / 12) - 1;
  const targetFreq = midiToFreq(nearestMidi);

  return {
    freq,
    midi: nearestMidi,
    note,
    octave,
    full: `${note}${octave}`,
    targetFreq,
    cents,
  };
}

/**
 * Finds the closest open string in the active instrument tuning.
 */
export function findClosestString(freq, tuning) {
  let closest = tuning[0];
  let bestAbsCents = Infinity;
  let signedCents = 0;

  for (const str of tuning) {
    const targetHz = midiToFreq(str.midi);
    const cents = 1200 * Math.log2(freq / targetHz);
    if (Math.abs(cents) < bestAbsCents) {
      bestAbsCents = Math.abs(cents);
      signedCents = Math.round(cents);
      closest = str;
    }
  }

  return {
    string: closest,
    targetFreq: midiToFreq(closest.midi),
    cents: signedCents,
  };
}
