import { afterEach, describe, expect, it, vi } from "vitest";
import {
  integratedLoudness,
  loudnessGain,
  measureTrackLoudness,
  trackLoudnessGain,
} from "./trackLoudness";

const RATE = 8000;

function tone(amplitude: number, seconds: number): Float32Array {
  return Float32Array.from(
    { length: RATE * seconds },
    (_, i) => amplitude * Math.sin((2 * Math.PI * 1000 * i) / RATE + 0.1),
  );
}

function toDb(gain: number): number {
  return 20 * Math.log10(gain);
}

describe("integratedLoudness", () => {
  it("reads the same tone 20 dB lower when it is ten times quieter", () => {
    const loud = integratedLoudness([tone(1, 3)], RATE);
    const quiet = integratedLoudness([tone(0.1, 3)], RATE);
    expect(loud).toBeCloseTo(-3.7, 1);
    expect(loud - quiet).toBeCloseTo(20, 3);
  });

  it("ignores silence and very quiet passages", () => {
    const music = tone(0.5, 10);
    const padded = new Float32Array(RATE * 40);
    padded.set(music);
    padded.set(tone(0.001, 10), RATE * 10);
    const difference =
      integratedLoudness([padded], RATE) - integratedLoudness([music], RATE);
    expect(Math.abs(difference)).toBeLessThan(0.2);
  });

  it("reports silence as endlessly quiet", () => {
    expect(integratedLoudness([new Float32Array(RATE)], RATE)).toBe(-Infinity);
    expect(integratedLoudness([], RATE)).toBe(-Infinity);
  });
});

describe("loudnessGain", () => {
  it("turns loud songs down to the target", () => {
    expect(toDb(loudnessGain(-8, 1))).toBeCloseTo(-6);
  });

  it("turns quiet songs up only as far as the peaks allow", () => {
    expect(toDb(loudnessGain(-20, 0.1))).toBeCloseTo(6);
    expect(toDb(loudnessGain(-20, 0.5))).toBeCloseTo(5.02, 1);
    expect(loudnessGain(-20, 1)).toBe(1);
  });

  it("limits the boost and leaves silence alone", () => {
    expect(toDb(loudnessGain(-60, 0.001))).toBeCloseTo(12);
    expect(loudnessGain(-Infinity, 0)).toBe(1);
  });
});

describe("measureTrackLoudness", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a careful default when a song can't be measured", async () => {
    await measureTrackLoudness({ id: "broken", durationMs: 1000 }, () =>
      Promise.reject(new Error("offline")),
    );
    expect(toDb(trackLoudnessGain("broken"))).toBeCloseTo(-5);
  });

  it("does not load very long songs", async () => {
    const load = vi.fn();
    await measureTrackLoudness({ id: "mix", durationMs: 3_600_000 }, load);
    expect(load).not.toHaveBeenCalled();
  });

  it("measures a song once and remembers it", async () => {
    const samples = tone(1, 3);
    const buffer = {
      numberOfChannels: 1,
      length: samples.length,
      sampleRate: RATE,
      getChannelData: () => samples,
    };
    const node = () => ({
      frequency: {},
      gain: {},
      Q: {},
      start: vi.fn(),
      connect: (target: unknown) => target,
    });
    vi.stubGlobal(
      "OfflineAudioContext",
      class {
        decodeAudioData = () => Promise.resolve(buffer);
        startRendering = () => Promise.resolve(buffer);
        createBufferSource = node;
        createBiquadFilter = node;
      },
    );
    const load = vi.fn(() => Promise.resolve(new Blob(["song"])));
    const song = { id: "song", durationMs: 3000 };
    await Promise.all([
      measureTrackLoudness(song, load),
      measureTrackLoudness(song, load),
    ]);
    await measureTrackLoudness(song, load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(toDb(trackLoudnessGain("song"))).toBeCloseTo(-10.3, 1);
  });
});
