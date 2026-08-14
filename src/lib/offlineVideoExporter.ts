import { Muxer, ArrayBufferTarget, FileSystemWritableFileStreamTarget } from 'webm-muxer';
import JSZip from 'jszip';
import { audioBufferToWavBlob } from './audioEngine';

export interface RenderProgressCallback {
  (progressPercent: number, statusText: string): void;
}

export function isWebCodecsSupported(): boolean {
  return typeof window !== 'undefined' && 'VideoEncoder' in window && 'AudioEncoder' in window;
}

// Compute fast offline frequency spectrum (32 bars) from PCM audio data for a given time t
export function computeOfflineFrequencyData(
  channelData: Float32Array,
  sampleRate: number,
  timeSeconds: number,
  barCount: number = 32,
  sensitivity: number = 1.0
): Uint8Array {
  const result = new Uint8Array(barCount);
  const totalSamples = channelData.length;
  const centerSample = Math.floor(timeSeconds * sampleRate);
  const windowSize = 1024;
  const startSample = Math.max(0, centerSample - windowSize / 2);
  const endSample = Math.min(totalSamples, startSample + windowSize);

  let sumSquare = 0;
  for (let i = startSample; i < endSample; i++) {
    const val = channelData[i];
    sumSquare += val * val;
  }
  const rms = Math.sqrt(sumSquare / Math.max(1, endSample - startSample));

  // If silent (gap / buffer time), return flat silent bars (amplitude ~3)
  if (rms < 0.002) {
    for (let i = 0; i < barCount; i++) {
      result[i] = Math.min(255, Math.max(3, Math.round(3 * sensitivity)));
    }
    return result;
  }

  // Multi-band frequency energy estimation over 32 bands
  const bandSamples = Math.floor((endSample - startSample) / barCount);
  for (let b = 0; b < barCount; b++) {
    const bStart = startSample + b * bandSamples;
    const bEnd = Math.min(endSample, bStart + bandSamples);
    let bandSum = 0;
    for (let i = bStart; i < bEnd; i++) {
      bandSum += Math.abs(channelData[i]);
    }
    const avg = bandSum / Math.max(1, bEnd - bStart);
    const centerDist = 1 - Math.abs((b - barCount / 2) / (barCount / 2));
    const normalizedEnergy = Math.min(255, Math.max(15, avg * 2800 * sensitivity + centerDist * 15));
    result[b] = Math.round(normalizedEnergy);
  }

  return result;
}

export async function exportVideoOfflineFast(
  masterBuffer: AudioBuffer,
  canvas: HTMLCanvasElement,
  renderFrame: (timeSeconds: number, freqData: Uint8Array) => Promise<void> | void,
  onProgress: RenderProgressCallback,
  isCancelled: () => boolean,
  fps: number = 30,
  waveformBars: number = 32,
  waveformSensitivity: number = 1.0,
  audioBitrate: number = 320_000
): Promise<Blob> {
  if (!isWebCodecsSupported()) {
    throw new Error('이 브라우저는 WebCodecs 고속 렌더링을 지원하지 않습니다.');
  }

  const duration = masterBuffer.duration;
  const sampleRate = masterBuffer.sampleRate;
  const totalChannels = masterBuffer.numberOfChannels;
  const pcmLeft = masterBuffer.getChannelData(0);

  const canvasWidth = canvas.width || 1920;
  const canvasHeight = canvas.height || 1080;

  // Detect supported video codec: Prefer H.264 (AVC) for native Windows/QuickTime player compatibility, fallback to VP9
  let selectedVideoCodec = 'vp09.00.10.08';
  let selectedMuxerCodec: 'V_VP9' | 'V_VP8' | 'V_MPEG4/ISO/AVC' = 'V_VP9';

  if (typeof (window as any).VideoEncoder !== 'undefined') {
    try {
      const h264Check = await (window as any).VideoEncoder.isConfigSupported({
        codec: 'avc1.42E01E',
        width: canvasWidth,
        height: canvasHeight,
        bitrate: 8_000_000,
      });
      if (h264Check && h264Check.supported) {
        selectedVideoCodec = 'avc1.42E01E';
        selectedMuxerCodec = 'V_MPEG4/ISO/AVC';
      }
    } catch (e) {
      console.warn('H.264 WebCodecs support check failed, using VP9:', e);
    }
  }

  // Setup OPFS (Origin Private File System) Disk Stream Target to prevent RAM limit OOM
  let muxerTarget: any;
  let opfsFileHandle: any = null;
  let writableStream: any = null;
  const tempFileName = `temp_render_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.webm`;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.getDirectory === 'function') {
      const root = await navigator.storage.getDirectory();
      opfsFileHandle = await root.getFileHandle(tempFileName, { create: true });
      writableStream = await opfsFileHandle.createWritable();
      muxerTarget = new FileSystemWritableFileStreamTarget(writableStream, { chunkSize: 16 * 1024 * 1024 });
    } else {
      muxerTarget = new ArrayBufferTarget();
    }
  } catch (err) {
    console.warn('OPFS 디스크 스트리밍 초기화 실패, RAM 메모리 버퍼로 Fallback 합니다:', err);
    muxerTarget = new ArrayBufferTarget();
    opfsFileHandle = null;
    writableStream = null;
  }

  // Helper to cleanup OPFS temporary file on failure or cancel
  const cleanupOpfs = async () => {
    if (writableStream) {
      try {
        await writableStream.close();
      } catch (e) {
        // ignore
      }
    }
    if (opfsFileHandle) {
      try {
        const root = await navigator.storage.getDirectory();
        await root.removeEntry(tempFileName);
      } catch (e) {
        // ignore
      }
    }
  };

  // Initialize WebM Muxer with OPFS Disk Target
  const muxer = new Muxer({
    target: muxerTarget,
    video: {
      codec: selectedMuxerCodec,
      width: canvasWidth,
      height: canvasHeight,
      frameRate: fps,
    },
    audio: {
      codec: 'A_OPUS',
      numberOfChannels: totalChannels,
      sampleRate: sampleRate,
    },
    firstTimestampBehavior: 'strict',
  });

  // Configure VideoEncoder
  let videoEncoderError: Error | null = null;
  const videoEncoder = new (window as any).VideoEncoder({
    output: (chunk: any, meta: any) => muxer.addVideoChunk(chunk, meta),
    error: (e: any) => {
      console.error('VideoEncoder Error:', e);
      videoEncoderError = e;
    },
  });

  videoEncoder.configure({
    codec: selectedVideoCodec,
    width: canvasWidth,
    height: canvasHeight,
    bitrate: 8_000_000, // 8 Mbps high quality
  });

  // Configure AudioEncoder
  let audioEncoderError: Error | null = null;
  const audioEncoder = new (window as any).AudioEncoder({
    output: (chunk: any, meta: any) => muxer.addAudioChunk(chunk, meta),
    error: (e: any) => {
      console.error('AudioEncoder Error:', e);
      audioEncoderError = e;
    },
  });

  audioEncoder.configure({
    codec: 'opus',
    numberOfChannels: totalChannels,
    sampleRate: sampleRate,
    bitrate: audioBitrate,
  });

  try {
    // High-performance queue management using WebCodecs ondequeue
    const MAX_QUEUE_SIZE = 15;
    let resolveDequeue: (() => void) | null = null;

    videoEncoder.ondequeue = () => {
      if (videoEncoder.encodeQueueSize <= 5 && resolveDequeue) {
        const resolve = resolveDequeue;
        resolveDequeue = null;
        resolve();
      }
    };

    // 1. Encode Audio PCM into AudioEncoder
    onProgress(2, '오디오 데이터 트랙 초고속 압축 중...');
    const audioChunkFrames = Math.floor(sampleRate * 0.1); // 100ms per audio chunk
    const totalAudioSamples = masterBuffer.length;

    for (let offset = 0; offset < totalAudioSamples; offset += audioChunkFrames) {
      if (isCancelled()) throw new Error('CANCELLED');
      if (audioEncoderError) throw audioEncoderError;

      // Backpressure control: Wait if AudioEncoder queue is full
      while (audioEncoder.encodeQueueSize > 20) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        if (isCancelled()) throw new Error('CANCELLED');
        if (audioEncoderError) throw audioEncoderError;
      }

      const frames = Math.min(audioChunkFrames, totalAudioSamples - offset);
      const audioDataPlanar = new Float32Array(frames * totalChannels);

      for (let c = 0; c < totalChannels; c++) {
        const channelData = masterBuffer.getChannelData(c);
        const sub = channelData.subarray(offset, offset + frames);
        audioDataPlanar.set(sub, c * frames);
      }

      const timestampMicros = Math.round((offset / sampleRate) * 1_000_000);
      const audioData = new (window as any).AudioData({
        format: 'f32-planar',
        sampleRate: sampleRate,
        numberOfFrames: frames,
        numberOfChannels: totalChannels,
        timestamp: timestampMicros,
        data: audioDataPlanar,
      });

      audioEncoder.encode(audioData);
      audioData.close();
    }

    // 2. Encode Video Frames with OPFS Direct Disk Streaming
    const totalVideoFrames = Math.ceil(duration * fps);
    const frameInterval = 1 / fps;
    const startTimeMs = performance.now();

    for (let i = 0; i < totalVideoFrames; i++) {
      if (isCancelled()) throw new Error('CANCELLED');
      if (videoEncoderError) throw videoEncoderError;

      // Event-driven zero-delay backpressure control with fallback timer
      while (videoEncoder.encodeQueueSize > MAX_QUEUE_SIZE) {
        if (isCancelled()) throw new Error('CANCELLED');
        if (videoEncoderError) throw videoEncoderError;

        await new Promise<void>((resolve) => {
          resolveDequeue = resolve;
          setTimeout(resolve, 5); // Fallback timeout in case ondequeue is missed
        });
      }

      const currentTime = i * frameInterval;
      const freqData = computeOfflineFrequencyData(pcmLeft, sampleRate, currentTime, waveformBars, waveformSensitivity);

      // Synchronous frame render call on canvas
      renderFrame(currentTime, freqData);

      const timestampMicros = Math.round(currentTime * 1_000_000);
      const VideoFrameClass = (window as any).VideoFrame;
      const frame = new VideoFrameClass(canvas, { timestamp: timestampMicros });

      const isKeyFrame = i % (fps * 5) === 0; // Keyframe every 5 seconds
      videoEncoder.encode(frame, { keyFrame: isKeyFrame });
      frame.close();

      // Regular micro-yield to main thread every 5 frames to prevent memory/GC buildup and keep rendering speed constant
      if (i % 5 === 0 || i === totalVideoFrames - 1) {
        const elapsedSeconds = (performance.now() - startTimeMs) / 1000;
        const currentSpeedRatio = elapsedSeconds > 0 ? (currentTime / elapsedSeconds) : 1;
        const pct = Math.min(99, Math.round(5 + (i / totalVideoFrames) * 92));
        const speedFactorText = currentSpeedRatio.toFixed(1);
        
        onProgress(pct, `OPFS 디스크 스트리밍 GPU 렌더링 중... (${i}/${totalVideoFrames} 프레임, 약 ${speedFactorText}배속)`);
        // Yield to main thread for GC and GPU process sync
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    // 3. Flush Encoders & Finalize Muxer
    onProgress(98, '비디오 및 오디오 트랙 결합 마감 중...');
    await videoEncoder.flush();
    await audioEncoder.flush();

    muxer.finalize();

    let finalBlob: Blob;

    if (writableStream && opfsFileHandle) {
      await writableStream.close();
      const fileData = await opfsFileHandle.getFile();
      finalBlob = fileData;

      // Clean up OPFS temporary file asynchronously after export completion
      setTimeout(async () => {
        try {
          const root = await navigator.storage.getDirectory();
          await root.removeEntry(tempFileName);
        } catch (e) {
          // ignore cleanup error
        }
      }, 120000);
    } else {
      const buffer = (muxer.target as ArrayBufferTarget).buffer;
      finalBlob = new Blob([buffer], { type: 'video/webm' });
    }

    onProgress(100, '비디오 내보내기 완료!');
    return finalBlob;
  } catch (err) {
    await cleanupOpfs();
    throw err;
  }
}

export async function exportFFmpegZipPackage(
  masterBuffer: AudioBuffer,
  canvas: HTMLCanvasElement,
  renderFrame: (timeSeconds: number, freqData: Uint8Array) => Promise<void> | void,
  onProgress: RenderProgressCallback,
  isCancelled: () => boolean,
  fps: number = 30,
  jpegQuality: number = 0.85,
  smartKeyframeTimes?: number[]
): Promise<Blob> {
  const duration = masterBuffer.duration;
  const sampleRate = masterBuffer.sampleRate;
  const pcmLeft = masterBuffer.getChannelData(0);

  // Setup OPFS temporary file target for zero-RAM overhead ZIP streaming
  let useOpfs = false;
  let opfsRoot: FileSystemDirectoryHandle | null = null;
  let opfsZipFileHandle: FileSystemFileHandle | null = null;
  let opfsZipWritable: FileSystemWritableFileStream | null = null;
  const zipTempFileName = `ffmpeg_pkg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.zip`;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.getDirectory === 'function') {
      opfsRoot = await navigator.storage.getDirectory();
      opfsZipFileHandle = await opfsRoot.getFileHandle(zipTempFileName, { create: true });
      opfsZipWritable = await opfsZipFileHandle.createWritable();
      useOpfs = true;
    }
  } catch (err) {
    console.warn('FFmpeg 패키지용 OPFS 파일 스트림 생성 실패, 메모리 인메모리 ZIP으로 Fallback 합니다:', err);
    useOpfs = false;
  }

  const cleanupOpfsZip = async () => {
    if (opfsZipWritable) {
      try {
        await opfsZipWritable.close();
      } catch (e) {
        // ignore
      }
    }
    if (opfsRoot && zipTempFileName) {
      try {
        await opfsRoot.removeEntry(zipTempFileName);
      } catch (e) {
        // ignore
      }
    }
  };

  try {
    const zip = new JSZip();
    const framesFolder = zip.folder('frames');

    // 1. Pack Master Audio WAV File
    onProgress(2, '통합 오디오(audio.wav) 패키징 중...');
    const wavBlob = audioBufferToWavBlob(masterBuffer);
    zip.file('audio.wav', wavBlob);

    const isSmartMode = Array.isArray(smartKeyframeTimes) && smartKeyframeTimes.length > 0;
    let batContent = '';
    let shContent = '';

    if (isSmartMode) {
      // === SMART KEYFRAME EXPORT MODE (Ultra Fast: Only Capture Changed Layout/Track Frames) ===
      onProgress(5, '스마트 키프레임 구간 계산 중...');
      
      const rawTimes = [0, ...smartKeyframeTimes, duration];
      const uniqueSortedTimes = Array.from(new Set(rawTimes.map((t) => Math.max(0, Math.min(duration, t))))).sort(
        (a, b) => a - b
      );

      const slides: { index: number; time: number; duration: number; filename: string }[] = [];
      for (let k = 0; k < uniqueSortedTimes.length - 1; k++) {
        const curT = uniqueSortedTimes[k];
        const nextT = uniqueSortedTimes[k + 1];
        const dur = nextT - curT;
        if (dur > 0.05) {
          slides.push({
            index: slides.length + 1,
            time: curT + 0.4, // 0.4s safety buffer after track start timestamp
            duration: dur,
            filename: `slide_${String(slides.length + 1).padStart(5, '0')}.jpg`,
          });
        }
      }

      if (slides.length === 0) {
        slides.push({
          index: 1,
          time: 0,
          duration: duration,
          filename: 'slide_00001.jpg',
        });
      }

      let concatTxtContent = '# FFmpeg Concat Demuxer Slide List\n';
      for (let i = 0; i < slides.length; i++) {
        if (isCancelled()) throw new Error('CANCELLED');

        const slide = slides[i];
        const freqData = computeOfflineFrequencyData(pcmLeft, sampleRate, slide.time, 32, 1.0);
        renderFrame(slide.time, freqData);

        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', jpegQuality);
        });

        if (blob && framesFolder) {
          framesFolder.file(slide.filename, blob);
        }

        concatTxtContent += `file 'frames/${slide.filename}'\nduration ${slide.duration.toFixed(3)}\n`;

        const pct = Math.min(85, Math.round(10 + ((i + 1) / slides.length) * 75));
        onProgress(pct, `스마트 키프레임 이미지 추출 중... (${i + 1}/${slides.length} 장)`);
        await new Promise((r) => setTimeout(r, 0));
      }

      if (slides.length > 0) {
        concatTxtContent += `file 'frames/${slides[slides.length - 1].filename}'\n`;
      }

      zip.file('concat.txt', concatTxtContent);

      batContent = `@echo off
echo ========================================================
echo   FFmpeg Ultra-Fast Smart Concat Video Rendering...
echo ========================================================
ffmpeg -f concat -safe 0 -i concat.txt -i audio.wav -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 320k -shortest output.mp4
echo ========================================================
echo   Rendering Finished! output.mp4 created in this folder.
echo ========================================================
pause
`;

      shContent = `#!/bin/bash
echo "========================================================"
echo "  FFmpeg Ultra-Fast Smart Concat Video Rendering..."
echo "========================================================"
ffmpeg -f concat -safe 0 -i concat.txt -i audio.wav -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 320k -shortest output.mp4
echo "========================================================"
echo "  Rendering Finished! output.mp4 created in this folder."
echo "========================================================"
`;
    } else {
      // === FULL FRAME-BY-FRAME EXPORT MODE (For continuous particle/wave effects) ===
      const totalFrames = Math.ceil(duration * fps);
      const frameInterval = 1 / fps;
      const startTimeMs = performance.now();

      for (let i = 0; i < totalFrames; i++) {
        if (isCancelled()) throw new Error('CANCELLED');

        const currentTime = i * frameInterval;
        const freqData = computeOfflineFrequencyData(pcmLeft, sampleRate, currentTime, 32, 1.0);

        renderFrame(currentTime, freqData);

        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', jpegQuality);
        });

        if (blob && framesFolder) {
          const frameNum = String(i + 1).padStart(5, '0');
          framesFolder.file(`frame_${frameNum}.jpg`, blob);
        }

        if (i % 15 === 0 || i === totalFrames - 1) {
          const elapsedSeconds = (performance.now() - startTimeMs) / 1000;
          const currentSpeed = elapsedSeconds > 0 ? currentTime / elapsedSeconds : 1;
          const pct = Math.min(85, Math.round(5 + (i / totalFrames) * 80));
          onProgress(
            pct,
            `시각 효과 포함 프레임 이미지 추출 중... (${i + 1}/${totalFrames} 프레임, 약 ${currentSpeed.toFixed(1)}배속)`
          );
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      batContent = `@echo off
echo ========================================================
echo   FFmpeg Local High-Speed Video Rendering...
echo ========================================================
ffmpeg -framerate ${fps} -i frames\\frame_%%05d.jpg -i audio.wav -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 320k -shortest output.mp4
echo ========================================================
echo   Rendering Finished! output.mp4 created in this folder.
echo ========================================================
pause
`;

      shContent = `#!/bin/bash
echo "========================================================"
echo "  FFmpeg Local High-Speed Video Rendering..."
echo "========================================================"
ffmpeg -framerate ${fps} -i frames/frame_%05d.jpg -i audio.wav -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 320k -shortest output.mp4
echo "========================================================"
echo "  Rendering Finished! output.mp4 created in this folder."
echo "========================================================"
`;
    }

    const readmeContent = `[ 로컬 FFmpeg 고화질 비디오 렌더링 패키지 사용 가이드 ]

본 압축 파일에는 플레이리스트의 모든 시각 효과(파형/텍스트/배경)가 담긴 JPG 이미지 프레임과 
완벽히 연결된 통합 오디오(audio.wav)가 포함되어 있습니다.

■ 사용 방법 (Windows)
1. 다운로드한 ZIP 파일의 압축을 모두 풉니다.
2. 압축을 푼 폴더 안의 'render.bat' 파일을 마우스로 더블 클릭합니다.
3. FFmpeg가 실행되며 동일한 폴더에 'output.mp4' 고화질 영상이 생성됩니다!

■ 사용 방법 (Mac / Linux)
1. 다운로드한 ZIP 파일의 압축을 풉니다.
2. 터미널(Terminal)을 열고 해당 폴더로 이동합니다.
3. 다음 명령어를 실행합니다:
   chmod +x render.sh && ./render.sh
   (또는 직접 아래 FFmpeg 명령어를 터미널에 입력):
   ffmpeg -framerate ${fps} -i frames/frame_%05d.jpg -i audio.wav -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 320k -shortest output.mp4

※ 필수 조건: 사용자 컴퓨터에 FFmpeg가 설치되어 있어야 합니다. (Command Line Tool)
`;

    zip.file('render.bat', batContent);
    zip.file('render.sh', shContent);
    zip.file('README.txt', readmeContent);

    onProgress(88, 'FFmpeg 패키지 압축파일(ZIP) 생성 중...');

    let finalZipBlob: Blob;

    if (useOpfs && opfsZipWritable && opfsZipFileHandle) {
      await new Promise<void>((resolve, reject) => {
        zip
          .generateInternalStream({ type: 'uint8array', compression: 'STORE' })
          .on('data', (chunk, metadata) => {
            if (isCancelled()) {
              reject(new Error('CANCELLED'));
              return;
            }
            opfsZipWritable?.write(chunk).catch(reject);
            if (metadata.percent) {
              const zipPct = Math.min(99, Math.round(88 + (metadata.percent / 100) * 11));
              onProgress(zipPct, `OPFS 디스크 ZIP 스트림 기록 중... (${zipPct}%)`);
            }
          })
          .on('end', () => {
            resolve();
          })
          .on('error', (err) => {
            reject(err);
          })
          .resume();
      });

      await opfsZipWritable.close();
      opfsZipWritable = null;

      finalZipBlob = await opfsZipFileHandle.getFile();

      setTimeout(async () => {
        await cleanupOpfsZip();
      }, 120000);
    } else {
      finalZipBlob = await zip.generateAsync(
        { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
        (metadata) => {
          const pct = Math.min(99, Math.round(88 + (metadata.percent / 100) * 7));
          onProgress(pct, `ZIP 패키지 압축 파일 작성 중... (${metadata.percent.toFixed(0)}%)`);
        }
      );
    }

    onProgress(100, 'FFmpeg 패키지 생성 완료!');
    return finalZipBlob;
  } catch (err) {
    await cleanupOpfsZip();
    throw err;
  }
}

