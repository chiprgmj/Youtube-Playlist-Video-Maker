import { Track } from '../types';

let audioCtx: AudioContext | null = null;
let analyserNode: AnalyserNode | null = null;
let currentSourceNode: AudioBufferSourceNode | null = null;
let isVideoExporting = false;

export function setVideoExportingState(exporting: boolean) {
  isVideoExporting = exporting;
}

export function getIsVideoExporting(): boolean {
  return isVideoExporting;
}

export function getAudioContext(): AudioContext {
  if (!audioCtx) {
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    audioCtx = new AudioCtxClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

export function getAnalyser(): AnalyserNode {
  const ctx = getAudioContext();
  if (!analyserNode) {
    analyserNode = ctx.createAnalyser();
    analyserNode.fftSize = 256;
    analyserNode.smoothingTimeConstant = 0.8;
  }
  return analyserNode;
}

// Generate a high quality synthesized chill lofi ambient beat buffer for demo / fallback audio
export function createSynthBeatBuffer(ctx: AudioContext, duration: number, trackId: string): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const numSamples = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(2, numSamples, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // Seeded variation based on trackId
  let seed = 0;
  for (let i = 0; i < trackId.length; i++) {
    seed += trackId.charCodeAt(i);
  }
  const baseFreq = 130 + (seed % 90); // Root chord frequency
  const chordOffset = (seed % 3 === 0) ? 1.5 : (seed % 3 === 1) ? 1.25 : 1.333; // Minor/Major third/fourth

  const tempo = 72 + (seed % 16); // BPM
  const beatInterval = 60 / tempo; // Seconds per beat

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Smooth chord swell
    const chord1 = Math.sin(2 * Math.PI * baseFreq * t) * 0.15;
    const chord2 = Math.sin(2 * Math.PI * baseFreq * chordOffset * t) * 0.12;
    const chord3 = Math.sin(2 * Math.PI * baseFreq * 2 * t) * 0.08;
    const pad = (chord1 + chord2 + chord3) * (0.8 + 0.2 * Math.sin(2 * Math.PI * 0.1 * t));

    // Warm Lofi Vinyl crackle & noise
    const vinylNoise = (Math.random() * 2 - 1) * 0.008 * (Math.random() > 0.98 ? 3 : 1);

    // Subtle Kick drum on beat 1 & 3
    const beatPhase = (t % beatInterval) / beatInterval;
    let kick = 0;
    if (beatPhase < 0.15 && (Math.floor(t / beatInterval) % 2 === 0)) {
      const kickEnv = Math.exp(-beatPhase * 25);
      kick = Math.sin(2 * Math.PI * (60 - beatPhase * 180) * t) * kickEnv * 0.35;
    }

    // Gentle snare / rimshot on beat 2 & 4
    let snare = 0;
    if (beatPhase < 0.12 && (Math.floor(t / beatInterval) % 2 === 1)) {
      const snareEnv = Math.exp(-beatPhase * 30);
      snare = (Math.random() * 2 - 1) * snareEnv * 0.12;
    }

    const signal = pad + kick + snare + vinylNoise;
    left[i] = Math.max(-1, Math.min(1, signal));
    right[i] = Math.max(-1, Math.min(1, signal * 0.95 + vinylNoise * 0.5));
  }

  return buffer;
}

// Convert AudioBuffer to WAV Blob for high quality download
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numOfChan = buffer.numberOfChannels;
  const length = buffer.length * numOfChan * 2 + 44;
  const out = new DataView(new ArrayBuffer(length));
  let channels: Float32Array[] = [];
  let sampleRate = buffer.sampleRate;
  let offset = 0;

  function writeString(str: string) {
    for (let i = 0; i < str.length; i++) {
      out.setUint8(offset++, str.charCodeAt(i));
    }
  }

  /* RIFF identifier */
  writeString('RIFF');
  /* RIFF chunk length */
  out.setUint32(offset, length - 8, true); offset += 4;
  /* RIFF type */
  writeString('WAVE');
  /* format chunk identifier */
  writeString('fmt ');
  /* format chunk length */
  out.setUint32(offset, 16, true); offset += 4;
  /* sample format (raw) */
  out.setUint16(offset, 1, true); offset += 2;
  /* channel count */
  out.setUint16(offset, numOfChan, true); offset += 2;
  /* sample rate */
  out.setUint32(offset, sampleRate, true); offset += 4;
  /* byte rate (sample rate * block align) */
  out.setUint32(offset, sampleRate * 2 * numOfChan, true); offset += 4;
  /* block align (channel count * bytes per sample) */
  out.setUint16(offset, numOfChan * 2, true); offset += 2;
  /* bits per sample */
  out.setUint16(offset, 16, true); offset += 2;
  /* data chunk identifier */
  writeString('data');
  /* data chunk length */
  out.setUint32(offset, length - offset - 4, true); offset += 4;

  for (let i = 0; i < buffer.numberOfChannels; i++) {
    channels.push(buffer.getChannelData(i));
  }

  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numOfChan; ch++) {
      let sample = Math.max(-1, Math.min(1, channels[ch][i]));
      sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767) | 0;
      out.setInt16(offset, sample, true);
      offset += 2;
    }
  }

  return new Blob([out], { type: 'audio/wav' });
}

export interface ConcatenateResult {
  masterBuffer: AudioBuffer;
  trackStartTimes: number[];
  trackDurations: number[];
  totalDuration: number;
}

// Concatenate multiple tracks into a single master AudioBuffer with optional gap buffer
export async function concatenateTrackBuffers(tracks: Track[], gapSeconds: number = 0): Promise<ConcatenateResult> {
  const ctx = getAudioContext();
  const sampleRate = ctx.sampleRate;
  const gapSamples = Math.floor(sampleRate * Math.max(0, gapSeconds));

  // Fetch and decode all track buffers concurrently in parallel for maximum speed
  const loadedBuffers: AudioBuffer[] = await Promise.all(
    tracks.map(async (track) => {
      if (track.file) {
        try {
          const arrayBuffer = await track.file.arrayBuffer();
          return await ctx.decodeAudioData(arrayBuffer);
        } catch (err) {
          console.error(`Failed to decode file for track ${track.id}:`, err);
        }
      } else if (track.audioUrl) {
        try {
          const res = await fetch(track.audioUrl);
          const arrayBuffer = await res.arrayBuffer();
          return await ctx.decodeAudioData(arrayBuffer);
        } catch (err) {
          console.error(`Failed to load audioUrl for track ${track.id}:`, err);
        }
      }
      
      // Fallback: Create a silent buffer matching track.duration if audio is missing or failed
      const silentSamples = Math.floor(sampleRate * Math.max(1, track.duration));
      return ctx.createBuffer(2, silentSamples, sampleRate);
    })
  );

  const trackStartTimes: number[] = [];
  const trackDurations: number[] = [];

  let totalLength = 0;
  for (let i = 0; i < loadedBuffers.length; i++) {
    const buf = loadedBuffers[i];
    trackStartTimes.push(totalLength / sampleRate);
    trackDurations.push(buf.length / sampleRate);

    totalLength += buf.length;
    if (i < loadedBuffers.length - 1) {
      totalLength += gapSamples;
    }
  }

  const totalDuration = totalLength / sampleRate;
  const masterBuffer = ctx.createBuffer(2, totalLength || sampleRate * 10, sampleRate);
  let currentOffset = 0;

  for (let i = 0; i < loadedBuffers.length; i++) {
    const buf = loadedBuffers[i];
    for (let channel = 0; channel < 2; channel++) {
      const masterChannelData = masterBuffer.getChannelData(channel);
      const bufChannelData = buf.getChannelData(Math.min(channel, buf.numberOfChannels - 1));
      masterChannelData.set(bufChannelData, currentOffset);
    }
    currentOffset += buf.length;

    // Insert silent buffer gap if not the last track
    if (i < loadedBuffers.length - 1) {
      currentOffset += gapSamples;
    }
  }

  return {
    masterBuffer,
    trackStartTimes,
    trackDurations,
    totalDuration,
  };
}

// Format seconds into "MM:SS" or "HH:MM:SS"
export function formatTimeSeconds(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) {
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// Estimate Audio Bitrate for uploaded files
export async function estimateAudioFileBitrate(file: File): Promise<{ duration: number; bitrateKbps: number }> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const objectUrl = URL.createObjectURL(file);
    audio.src = objectUrl;

    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      URL.revokeObjectURL(objectUrl);
      if (!duration || isNaN(duration)) {
        resolve({ duration: 180, bitrateKbps: 320 });
        return;
      }
      // Bitrate = (File Size in Bits) / (Duration in seconds) / 1000
      const fileSizeBits = file.size * 8;
      const bitrateKbps = Math.round(fileSizeBits / duration / 1000);
      resolve({ duration: Math.round(duration), bitrateKbps: Math.max(128, bitrateKbps) });
    };

    audio.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ duration: 180, bitrateKbps: 320 });
    };
  });
}
