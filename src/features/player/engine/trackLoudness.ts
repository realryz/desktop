const TARGET_LUFS = -14;
const PEAK_CEILING_DB = -1;
const MAX_BOOST_DB = 12;
const UNMEASURED_GAIN = dbToGain(-5);
const MEASURE_SAMPLE_RATE = 32000;
const MAX_MEASURED_DURATION_MS = 10 * 60 * 1000;
const ABSOLUTE_GATE_LUFS = -70;
const RELATIVE_GATE_LU = -10;
const STEPS_PER_BLOCK = 4;

const gains = new Map<string, number>();
const measuring = new Map<string, Promise<void>>();

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

function toLufs(power: number): number {
  return -0.691 + 10 * Math.log10(power);
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function integratedLoudness(
  channels: Float32Array[],
  sampleRate: number,
): number {
  const step = Math.round(sampleRate / 10);
  const steps: number[] = [];
  const length = channels[0]?.length ?? 0;
  for (let start = 0; start + step <= length; start += step) {
    let energy = 0;
    for (const samples of channels) {
      for (let i = start; i < start + step; i++) {
        const sample = samples[i] ?? 0;
        energy += sample * sample;
      }
    }
    steps.push(energy / step);
  }

  const blocks = steps
    .slice(STEPS_PER_BLOCK - 1)
    .map((_, i) => mean(steps.slice(i, i + STEPS_PER_BLOCK)))
    .filter((power) => toLufs(power) > ABSOLUTE_GATE_LUFS);
  if (blocks.length === 0) return -Infinity;
  const gate = toLufs(mean(blocks)) + RELATIVE_GATE_LU;
  return toLufs(mean(blocks.filter((power) => toLufs(power) > gate)));
}

export function loudnessGain(lufs: number, peak: number): number {
  if (!Number.isFinite(lufs) || peak <= 0) return 1;
  const headroomDb = PEAK_CEILING_DB - 20 * Math.log10(peak);
  const boostLimitDb = Math.max(0, Math.min(MAX_BOOST_DB, headroomDb));
  return dbToGain(Math.min(TARGET_LUFS - lufs, boostLimitDb));
}

function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
}

function peakOf(channels: Float32Array[]): number {
  let peak = 0;
  for (const samples of channels) {
    for (let i = 0; i < samples.length; i++) {
      const level = Math.abs(samples[i] ?? 0);
      if (level > peak) peak = level;
    }
  }
  return peak;
}

async function applyKWeighting(buffer: AudioBuffer): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(
    buffer.numberOfChannels,
    buffer.length,
    buffer.sampleRate,
  );
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const shelf = ctx.createBiquadFilter();
  shelf.type = "highshelf";
  shelf.frequency.value = 1682;
  shelf.gain.value = 4;
  const highpass = ctx.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 38;
  highpass.Q.value = -6;
  source.connect(shelf).connect(highpass).connect(ctx.destination);
  source.start();
  return ctx.startRendering();
}

async function measureGain(blob: Blob): Promise<number> {
  const decoder = new OfflineAudioContext(1, 1, MEASURE_SAMPLE_RATE);
  const buffer = await decoder.decodeAudioData(await blob.arrayBuffer());
  const peak = peakOf(channelsOf(buffer));
  const weighted = await applyKWeighting(buffer);
  return loudnessGain(
    integratedLoudness(channelsOf(weighted), weighted.sampleRate),
    peak,
  );
}

export function trackLoudnessGain(trackId: string | null): number {
  return (trackId && gains.get(trackId)) || UNMEASURED_GAIN;
}

export function measureTrackLoudness(
  track: { id: string; durationMs: number },
  loadAudio: () => Promise<Blob | undefined>,
): Promise<void> {
  if (gains.has(track.id) || track.durationMs > MAX_MEASURED_DURATION_MS)
    return Promise.resolve();
  const running = measuring.get(track.id);
  if (running) return running;
  const measurement = loadAudio()
    .then(async (blob) => {
      if (blob) gains.set(track.id, await measureGain(blob));
    })
    .catch(() => undefined)
    .finally(() => measuring.delete(track.id));
  measuring.set(track.id, measurement);
  return measurement;
}
