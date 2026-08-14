import React, { useState, useRef } from 'react';
import { X, Video, Download, FileText, Check, Loader2, Play, Disc, Sparkles, Zap, Clock, Info } from 'lucide-react';
import { PlaylistProject } from '../types';
import { concatenateTrackBuffers, audioBufferToWavBlob, formatTimeSeconds, getAudioContext, getAnalyser, setVideoExportingState } from '../lib/audioEngine';
import { exportVideoOfflineFast, exportFFmpegZipPackage, isWebCodecsSupported } from '../lib/offlineVideoExporter';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: PlaylistProject;
}

export const ExportModal: React.FC<ExportModalProps> = ({ isOpen, onClose, project }) => {
  const [activeExportTab, setActiveExportTab] = useState<'video' | 'audio' | 'text'>('video');
  const [exportMode, setExportMode] = useState<'fast' | 'ffmpeg'>('fast');
  const [isExportingVideo, setIsExportingVideo] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportStatusText, setExportStatusText] = useState<string>('');
  const [downloadVideoUrl, setDownloadVideoUrl] = useState<string | null>(null);
  const [copiedFFmpegCmd, setCopiedFFmpegCmd] = useState<boolean>(false);
  const [ffmpegFps, setFfmpegFps] = useState<number>(30);
  const [useSmartKeyframes, setUseSmartKeyframes] = useState<boolean>(true);
  const [audioBitrate, setAudioBitrate] = useState<number>(320000);

  const [isExportingAudio, setIsExportingAudio] = useState<boolean>(false);
  const [copiedTimestamps, setCopiedTimestamps] = useState<boolean>(false);

  // Active rendering refs for cancellation
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const srcNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const progressIntervalRef = useRef<any>(null);
  const isCancelledRef = useRef<boolean>(false);

  if (!isOpen) return null;

  // Cancel Video Export
  const handleCancelVideoExport = () => {
    isCancelledRef.current = true;
    setVideoExportingState(false);
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    if (srcNodeRef.current) {
      try {
        srcNodeRef.current.stop();
      } catch (e) {}
      srcNodeRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch (e) {}
      mediaRecorderRef.current = null;
    }
    setIsExportingVideo(false);
    setExportProgress(0);
    setExportStatusText('');
  };

  const handleCloseModal = () => {
    if (isExportingVideo) {
      if (confirm('렌더링 중입니다. 렌더링을 취소하고 창을 닫으시겠습니까?')) {
        handleCancelVideoExport();
        onClose();
      }
    } else {
      onClose();
    }
  };

  // High Speed Offline Video Export (WebCodecs)
  const handleExportVideoFast = async () => {
    isCancelledRef.current = false;
    setVideoExportingState(true);
    setIsExportingVideo(true);
    setExportProgress(0);
    setExportStatusText('고속 인코딩 준비 중...');
    setDownloadVideoUrl(null);

    try {
      const canvas = document.querySelector('canvas') as HTMLCanvasElement;
      if (!canvas) throw new Error('캔버스 요소를 찾을 수 없습니다.');

      const { masterBuffer: masterBuf } = await concatenateTrackBuffers(project.tracks, project.trackGap || 0);

      // Preload resources (background images, cover art) prior to rendering loop
      if (typeof (window as any).__preparePlaylistCanvasResources === 'function') {
        await (window as any).__preparePlaylistCanvasResources();
      }

      // Synchronous render callback targeting CanvasStudio offline frame drawer
      const renderFrame = (time: number, freqData: Uint8Array) => {
        if (typeof (window as any).__renderPlaylistCanvasFrame === 'function') {
          (window as any).__renderPlaylistCanvasFrame(time, freqData, true);
        }
      };

      const videoBlob = await exportVideoOfflineFast(
        masterBuf,
        canvas,
        renderFrame,
        (pct, text) => {
          setExportProgress(pct);
          setExportStatusText(text);
        },
        () => isCancelledRef.current,
        30,
        project.waveform.barCount || 32,
        project.waveform.sensitivity || 1.0,
        audioBitrate
      );

      const videoUrl = URL.createObjectURL(videoBlob);
      setDownloadVideoUrl(videoUrl);
      setIsExportingVideo(false);
      setVideoExportingState(false);

      // Auto trigger download
      const cleanTitle = project.title.replace(/[^\w\s가-힣]/gi, '_') || 'playlist_video';
      const a = document.createElement('a');
      a.href = videoUrl;
      a.download = `${cleanTitle}.webm`;
      a.click();
    } catch (err: any) {
      setVideoExportingState(false);
      if (err.message === 'CANCELLED') {
        setIsExportingVideo(false);
        setExportProgress(0);
        return;
      }
      console.warn('Fast export error:', err);
      alert('고속 GPU 인코딩 도중 오류가 발생했습니다: ' + (err.message || err));
      setIsExportingVideo(false);
    }
  };

  // Real-time Canvas Video Export via MediaRecorder (Fallback)
  const handleExportVideoRealtime = async () => {
    isCancelledRef.current = false;
    setVideoExportingState(true);
    setIsExportingVideo(true);
    setExportProgress(0);
    setExportStatusText('실시간 비디오 녹화 중...');
    setDownloadVideoUrl(null);

    try {
      const canvas = document.querySelector('canvas') as HTMLCanvasElement;
      if (!canvas) throw new Error('캔버스 요소를 찾을 수 없습니다.');

      const canvasStream = canvas.captureStream(30);

      const audioCtx = getAudioContext();
      const analyser = getAnalyser();

      try {
        analyser.disconnect();
      } catch (e) {}

      const { masterBuffer: masterBuf } = await concatenateTrackBuffers(project.tracks, project.trackGap || 0);

      const destNode = audioCtx.createMediaStreamDestination();
      const srcNode = audioCtx.createBufferSource();
      srcNode.buffer = masterBuf;
      srcNodeRef.current = srcNode;

      srcNode.connect(destNode);
      srcNode.connect(analyser);

      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...destNode.stream.getAudioTracks(),
      ]);

      const preferredCodecs = [
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=h264,opus',
        'video/webm',
      ];
      const mimeType = preferredCodecs.find((t) => MediaRecorder.isTypeSupported(t)) || 'video/webm';
      const isMp4 = mimeType.includes('mp4');
      const fileExt = isMp4 ? 'mp4' : 'webm';

      const mediaRecorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 8000000,
        audioBitsPerSecond: audioBitrate,
      });
      mediaRecorderRef.current = mediaRecorder;
      const chunks: Blob[] = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      mediaRecorder.onstop = () => {
        setVideoExportingState(false);
        if (isCancelledRef.current) {
          setIsExportingVideo(false);
          setExportProgress(0);
          return;
        }

        const videoBlob = new Blob(chunks, { type: mimeType });
        const videoUrl = URL.createObjectURL(videoBlob);
        setDownloadVideoUrl(videoUrl);
        setIsExportingVideo(false);

        const cleanTitle = project.title.replace(/[^\w\s가-힣]/gi, '_') || 'playlist_video';
        const a = document.createElement('a');
        a.href = videoUrl;
        a.download = `${cleanTitle}.${fileExt}`;
        a.click();
      };

      srcNode.start(0);
      mediaRecorder.start(1000);

      const duration = masterBuf.duration;
      const startTime = Date.now();

      const progressInterval = setInterval(() => {
        if (isCancelledRef.current) {
          clearInterval(progressInterval);
          return;
        }

        const elapsed = (Date.now() - startTime) / 1000;
        const pct = Math.min(100, Math.round((elapsed / duration) * 100));
        setExportProgress(pct);
        setExportStatusText(`실시간 캡처 녹화 중... (${formatTimeSeconds(elapsed)} / ${formatTimeSeconds(duration)})`);

        if (elapsed >= duration) {
          clearInterval(progressInterval);
          if (mediaRecorder.state !== 'inactive') mediaRecorder.stop();
          try {
            srcNode.stop();
          } catch (e) {}
        }
      }, 500);

      progressIntervalRef.current = progressInterval;
    } catch (err: any) {
      console.error('Export error:', err);
      alert('비디오 내보내기 중 오류가 발생했습니다: ' + err.message);
      setIsExportingVideo(false);
    }
  };

  const handleStartExportVideo = () => {
    if (exportMode === 'ffmpeg') {
      handleExportFFmpegZip();
    } else {
      handleExportVideoFast();
    }
  };

  const getSafeTitle = () => {
    return project.title.replace(/[^\w\s가-힣]/gi, '_').replace(/\s+/g, '_').trim() || 'playlist';
  };

  const safeTitle = getSafeTitle();
  const ffmpegCmd = `ffmpeg -framerate ${ffmpegFps} -i frames\\frame_%05d.jpg -i audio.wav -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 320k -shortest output.mp4`;

  // Local FFmpeg High-Speed Rendering Package Export (ZIP with JPG frames + audio.wav + scripts)
  const handleExportFFmpegZip = async () => {
    isCancelledRef.current = false;
    setVideoExportingState(true);
    setIsExportingVideo(true);
    setExportProgress(0);
    setExportStatusText('FFmpeg ZIP 패키지 생성 준비 중...');
    setDownloadVideoUrl(null);

    try {
      const canvas = document.querySelector('canvas') as HTMLCanvasElement;
      if (!canvas) throw new Error('캔버스 요소를 찾을 수 없습니다.');

      const { masterBuffer: masterBuf, trackStartTimes } = await concatenateTrackBuffers(project.tracks, project.trackGap || 0);

      // Preload resources (background images, cover art)
      if (typeof (window as any).__preparePlaylistCanvasResources === 'function') {
        await (window as any).__preparePlaylistCanvasResources();
      }

      // Synchronous render callback for CanvasStudio
      const renderFrame = (time: number, freqData: Uint8Array) => {
        if (typeof (window as any).__renderPlaylistCanvasFrame === 'function') {
          (window as any).__renderPlaylistCanvasFrame(time, freqData, true);
        }
      };

      // Compute track keyframe timestamps for smart extraction mode using exact decoded PCM start times
      let smartKeyframeTimes: number[] | undefined = undefined;
      if (useSmartKeyframes) {
        smartKeyframeTimes = trackStartTimes;
      }

      const zipBlob = await exportFFmpegZipPackage(
        masterBuf,
        canvas,
        renderFrame,
        (pct, text) => {
          setExportProgress(pct);
          setExportStatusText(text);
        },
        () => isCancelledRef.current,
        ffmpegFps,
        0.85,
        smartKeyframeTimes
      );

      const zipUrl = URL.createObjectURL(zipBlob);
      setDownloadVideoUrl(zipUrl);
      setIsExportingVideo(false);
      setVideoExportingState(false);

      // Auto trigger download
      const cleanTitle = project.title.replace(/[^\w\s가-힣]/gi, '_') || 'playlist';
      const a = document.createElement('a');
      a.href = zipUrl;
      a.download = `${cleanTitle}_ffmpeg_package.zip`;
      a.click();
    } catch (err: any) {
      setVideoExportingState(false);
      if (err.message === 'CANCELLED') {
        setIsExportingVideo(false);
        setExportProgress(0);
        return;
      }
      console.error('FFmpeg ZIP Export Error:', err);
      alert('FFmpeg 패키지 생성 중 오류가 발생했습니다: ' + (err.message || err));
      setIsExportingVideo(false);
    }
  };

  const handleExportFFmpegAssets = async () => {
    setIsExportingAudio(true);
    try {
      // 1. Export Unique Audio WAV File
      const { masterBuffer: masterBuf } = await concatenateTrackBuffers(project.tracks, project.trackGap || 0);
      const wavBlob = audioBufferToWavBlob(masterBuf);
      const audioUrl = URL.createObjectURL(wavBlob);

      const aAudio = document.createElement('a');
      aAudio.href = audioUrl;
      aAudio.download = `${safeTitle}_audio.wav`;
      aAudio.click();

      // 2. Export Unique Cover Image File
      setTimeout(async () => {
        let coverBlob: Blob | null = null;
        if (project.coverImageUrl) {
          try {
            const resp = await fetch(project.coverImageUrl);
            coverBlob = await resp.blob();
          } catch (e) {
            console.warn('Cover image fetch failed, capturing canvas snapshot', e);
          }
        }

        if (!coverBlob) {
          const canvas = document.querySelector('canvas') as HTMLCanvasElement;
          if (canvas) {
            coverBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
          }
        }

        if (coverBlob) {
          const coverUrl = URL.createObjectURL(coverBlob);
          const aCover = document.createElement('a');
          aCover.href = coverUrl;
          aCover.download = `${safeTitle}_cover.jpg`;
          aCover.click();
        }

        // Copy matching FFmpeg command
        navigator.clipboard.writeText(ffmpegCmd);
        setCopiedFFmpegCmd(true);
        setTimeout(() => setCopiedFFmpegCmd(false), 3000);
      }, 500);

    } catch (err: any) {
      alert('FFmpeg 에셋 내보내기 오류: ' + err.message);
    } finally {
      setIsExportingAudio(false);
    }
  };

  // Export Concatenated Audio (.wav) for Audio Tab
  const handleExportAudioOnly = async () => {
    setIsExportingAudio(true);
    try {
      const { masterBuffer: masterBuf } = await concatenateTrackBuffers(project.tracks, project.trackGap || 0);
      const wavBlob = audioBufferToWavBlob(masterBuf);
      const audioUrl = URL.createObjectURL(wavBlob);

      const a = document.createElement('a');
      a.href = audioUrl;
      a.download = `${safeTitle}_master.wav`;
      a.click();
    } catch (err: any) {
      alert('오디오 내보내기 오류: ' + err.message);
    } finally {
      setIsExportingAudio(false);
    }
  };

  const generateYouTubeDescription = () => {
    const gap = project.trackGap || 0;
    const tracksSum = project.tracks.reduce((acc, t) => acc + t.duration, 0);
    const totalDuration = tracksSum + Math.max(0, project.tracks.length - 1) * gap;
    const timestamps = project.tracks.map((t) => `${t.formattedStartTime} ${t.title} - ${t.artist}`).join('\n');

    return `${project.title}
${project.description}

⏱️ Track Timestamps (트랙 챕터 타임스탬프)
${timestamps}

🎧 Total Playtime: ${formatTimeSeconds(totalDuration)}
✨ Created with YouTube Playlist Video Automator`;
  };

  const handleCopyDescription = () => {
    navigator.clipboard.writeText(generateYouTubeDescription());
    setCopiedTimestamps(true);
    setTimeout(() => setCopiedTimestamps(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-bold text-white">영상 & 오디오 결과물 내보내기</h3>
          </div>
          <button onClick={handleCloseModal} className="p-1 text-zinc-400 hover:text-white rounded-lg transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="flex border-b border-zinc-800 bg-zinc-950/50">
          <button
            onClick={() => setActiveExportTab('video')}
            className={`flex-1 py-3 text-xs font-semibold flex items-center justify-center gap-2 transition border-b-2 ${
              activeExportTab === 'video'
                ? 'border-indigo-500 text-indigo-400 bg-indigo-500/10'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <Video className="w-4 h-4" />
            <span>1080p MP4/WebM 비디오 파일</span>
          </button>

          <button
            onClick={() => setActiveExportTab('audio')}
            className={`flex-1 py-3 text-xs font-semibold flex items-center justify-center gap-2 transition border-b-2 ${
              activeExportTab === 'audio'
                ? 'border-indigo-500 text-indigo-400 bg-indigo-500/10'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <Disc className="w-4 h-4" />
            <span>고음질 음원 통합 (WAV)</span>
          </button>

          <button
            onClick={() => setActiveExportTab('text')}
            className={`flex-1 py-3 text-xs font-semibold flex items-center justify-center gap-2 transition border-b-2 ${
              activeExportTab === 'text'
                ? 'border-indigo-500 text-indigo-400 bg-indigo-500/10'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>유튜브 영상 설명란 복사</span>
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 flex flex-col gap-5">
          {activeExportTab === 'video' && (
            <div className="flex flex-col gap-4 text-center items-center py-2">
              <div className="p-3 bg-indigo-500/10 text-indigo-400 rounded-full">
                <Video className="w-7 h-7" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white mt-1">1080p 플레이리스트 비디오 렌더링</h4>
              </div>

              {/* Rendering Engine Mode Selector */}
              <div className="w-full max-w-lg bg-zinc-950 p-2.5 rounded-2xl border border-zinc-800 flex flex-col gap-2 text-left">
                <span className="text-[11px] font-bold text-zinc-400 px-1 pt-0.5">⚡ 렌더링 방식 선택</span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setExportMode('fast');
                      setDownloadVideoUrl(null);
                    }}
                    disabled={isExportingVideo}
                    className={`p-3 rounded-xl border transition text-left flex flex-col gap-1 cursor-pointer ${
                      exportMode === 'fast'
                        ? 'bg-indigo-950/80 border-indigo-500/80 text-white shadow-lg ring-1 ring-indigo-500/30'
                        : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs text-indigo-300">
                      <Zap className="w-4 h-4 text-amber-400 fill-amber-400/20 shrink-0" />
                      <span className="truncate">웹 (초고속 GPU)</span>
                    </div>
                    <p className="text-[10px] text-zinc-400 leading-tight">
                      GPU 가속 오프라인 인코딩 (브라우저 직접 렌더링)
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setExportMode('ffmpeg');
                      setDownloadVideoUrl(null);
                    }}
                    disabled={isExportingVideo}
                    className={`p-3 rounded-xl border transition text-left flex flex-col gap-1 cursor-pointer ${
                      exportMode === 'ffmpeg'
                        ? 'bg-indigo-950/80 border-indigo-500/80 text-white shadow-lg ring-1 ring-indigo-500/30'
                        : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs text-amber-300">
                      <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="truncate">FFmpeg (설치/고화질)</span>
                    </div>
                    <p className="text-[10px] text-zinc-400 leading-tight">
                      로컬 FFmpeg CLI 커맨드 패키지
                    </p>
                  </button>
                </div>
              </div>

              {/* Audio Bitrate Selector */}
              {exportMode === 'fast' && (
                <div className="w-full max-w-lg bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                    <Disc className="w-3.5 h-3.5 text-indigo-400" />
                    오디오 음질:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAudioBitrate(192000)}
                      disabled={isExportingVideo}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        audioBitrate === 192000
                          ? 'bg-indigo-600 text-white shadow'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                      }`}
                    >
                      192 kbps
                    </button>
                    <button
                      type="button"
                      onClick={() => setAudioBitrate(320000)}
                      disabled={isExportingVideo}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        audioBitrate === 320000
                          ? 'bg-indigo-600 text-white shadow'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                      }`}
                    >
                      320 kbps
                    </button>
                  </div>
                </div>
              )}

              {exportMode === 'ffmpeg' ? (
                <div className="w-full max-w-lg bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-left flex flex-col gap-3">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      로컬 FFmpeg 패키지 (시각효과 프레임 + audio.wav + 스크립트)
                    </span>
                    <span className="text-[10px] bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded-full font-mono">
                      프로젝트: {safeTitle}
                    </span>
                  </div>

                  <p className="text-[11px] text-zinc-300 leading-relaxed">
                    미리보기에 보이는 <strong className="text-amber-300 font-semibold">오디오 반응 파형, 텍스트, 배경 효과</strong>가 모두 담긴 이미지 프레임(JPG)과 <strong className="text-amber-300 font-semibold">통합 오디오(audio.wav)</strong>, 원클릭 실행 스크립트(<code className="text-indigo-300 font-mono">render.bat / render.sh</code>)가 묶인 ZIP 파일이 생성됩니다.
                  </p>

                  {/* Smart Keyframe Extraction Option */}
                  <div className="flex items-center justify-between bg-zinc-900 border border-amber-500/20 rounded-lg p-2.5">
                    <div className="flex flex-col gap-0.5 pr-2">
                      <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        ⚡ 곡/가사 전환 키프레임만 추출 (3초 초고속)
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        곡명/가사 전환 시점만 이미지로 캡처하여 FFmpeg concat 방식으로 수초 만에 영상을 만듭니다.
                      </span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={useSmartKeyframes}
                        onChange={(e) => setUseSmartKeyframes(e.target.checked)}
                        disabled={isExportingVideo}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
                    </label>
                  </div>

                  {/* FPS Options */}
                  <div className={`flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-lg p-2 transition ${useSmartKeyframes ? 'opacity-40 pointer-events-none' : ''}`}>
                    <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-indigo-400" />
                      프레임 레이트 (FPS) 선택:
                      {useSmartKeyframes && (
                        <span className="text-[10px] text-amber-400 font-normal ml-1">
                          (키프레임 모드 사용 중 - FPS 불필요)
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFfmpegFps(30)}
                        disabled={isExportingVideo || useSmartKeyframes}
                        className={`px-3 py-1 rounded text-xs font-bold transition ${
                          ffmpegFps === 30
                            ? 'bg-amber-500 text-black shadow'
                            : 'bg-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        30 FPS (추천)
                      </button>
                      <button
                        type="button"
                        onClick={() => setFfmpegFps(60)}
                        disabled={isExportingVideo || useSmartKeyframes}
                        className={`px-3 py-1 rounded text-xs font-bold transition ${
                          ffmpegFps === 60
                            ? 'bg-amber-500 text-black shadow'
                            : 'bg-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        60 FPS (고부드러움)
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1 mt-1">
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] font-bold text-zinc-400">동봉될 FFmpeg 인코딩 명령어:</span>
                      {copiedFFmpegCmd && <span className="text-[10px] text-emerald-400 font-bold">✨ 명령어 복사 완료!</span>}
                    </div>
                    <div className="bg-black/80 border border-zinc-800 rounded-lg p-2.5 font-mono text-[10.5px] text-indigo-300 flex justify-between items-center overflow-x-auto">
                      <code className="select-all break-all pr-2">
                        {ffmpegCmd}
                      </code>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(ffmpegCmd);
                          setCopiedFFmpegCmd(true);
                          setTimeout(() => setCopiedFFmpegCmd(false), 2000);
                        }}
                        className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-sans font-medium rounded shrink-0 cursor-pointer"
                      >
                        {copiedFFmpegCmd ? '복사됨!' : '명령어 복사'}
                      </button>
                    </div>
                  </div>

                  <div className="bg-indigo-950/40 border border-indigo-500/20 rounded-lg p-2.5 text-[10.5px] text-zinc-300 leading-normal flex flex-col gap-1">
                    <span className="font-bold text-indigo-300">💡 간단 실행 안내:</span>
                    <span>1. ZIP 압축 해제 후 <strong>render.bat</strong>(Windows) 또는 <strong>render.sh</strong>(Mac/Linux) 실행!</span>
                    <span>2. 컴퓨터에 설치된 FFmpeg가 고화질 MP4(output.mp4) 영상을 순식간에 인코딩해냅니다.</span>
                  </div>
                </div>
              ) : (
                /* Chrome Background Throttle Notice Box */
                <div className="w-full max-w-lg bg-amber-500/10 border border-amber-500/25 rounded-xl p-3 text-left flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-[11px] text-zinc-300 leading-relaxed">
                    <span className="text-amber-300 font-bold block mb-0.5">💡 속도 저하 방지 팁 (독립된 크롬 창 사용 권장)</span>
                    웹 브라우저(Chrome) 특성상 렌더링 중 다른 탭으로 이동하거나 창을 최소화하면 스레드가 우선순위에서 밀려 렌더링 속도가 감소합니다. <br />
                    <span className="text-amber-200 font-semibold">최고 속도로 빠르게 완료하려면 현재 탭을 마우스로 끌어 '독립된 새 크롬 창'으로 분리</span>해 주시거나 화면을 전면에 켜두세요!
                  </div>
                </div>
              )}

              {isExportingVideo ? (
                <div className="flex flex-col items-center gap-3 w-full max-w-md mt-2">
                  <div className="flex justify-between w-full text-xs text-zinc-300">
                    <span className="flex items-center gap-1.5 font-semibold text-indigo-300">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                      {exportStatusText || '비디오 렌더링 인코딩 중...'}
                    </span>
                    <span className="font-mono text-indigo-400 font-bold">{exportProgress}%</span>
                  </div>
                  <div className="w-full h-3 bg-zinc-800 rounded-full overflow-hidden border border-zinc-700/50">
                    <div className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-amber-400 transition-all duration-300" style={{ width: `${exportProgress}%` }} />
                  </div>
                  <button
                    onClick={handleCancelVideoExport}
                    className="mt-1 px-4 py-2 bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 font-semibold text-xs rounded-xl border border-rose-500/40 transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>렌더링 취소</span>
                  </button>
                </div>
              ) : downloadVideoUrl ? (
                <div className="flex flex-col items-center gap-2.5">
                  <a
                    href={downloadVideoUrl}
                    download={
                      exportMode === 'ffmpeg'
                        ? `${project.title.replace(/[^\w\s가-힣]/gi, '_')}_ffmpeg_package.zip`
                        : `${project.title.replace(/[^\w\s가-힣]/gi, '_')}.webm`
                    }
                    className="px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-sm flex items-center gap-2 shadow-lg transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {exportMode === 'ffmpeg'
                        ? '완성된 FFmpeg 패키지 다운로드 (.zip)'
                        : '완성된 비디오 파일 다운로드 (.webm)'}
                    </span>
                  </a>
                  <button
                    onClick={() => setDownloadVideoUrl(null)}
                    className="text-xs text-indigo-400 hover:text-indigo-300 underline font-medium cursor-pointer"
                  >
                    🔄 다른 방식 선택 후 다시 렌더링하기
                  </button>
                </div>
              ) : (
                <button
                  onClick={handleStartExportVideo}
                  className={`px-7 py-3 text-white font-semibold rounded-xl text-sm flex items-center gap-2 shadow-lg transition cursor-pointer ${
                    exportMode === 'ffmpeg'
                      ? 'bg-gradient-to-r from-amber-600 to-indigo-600 hover:from-amber-500 hover:to-indigo-500'
                      : 'bg-indigo-600 hover:bg-indigo-500'
                  }`}
                >
                  {exportMode === 'fast' ? (
                    <Zap className="w-4 h-4 text-amber-300 fill-amber-300" />
                  ) : exportMode === 'ffmpeg' ? (
                    <Download className="w-4 h-4 text-amber-300" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                  <span>
                    {exportMode === 'fast'
                      ? '⚡ 초고속 비디오 렌더링 시작'
                      : exportMode === 'ffmpeg'
                      ? '📦 FFmpeg 패키지 생성 시작 (.zip)'
                      : '🎥 실시간 비디오 녹화 시작'}
                  </span>
                </button>
              )}
            </div>
          )}

          {activeExportTab === 'audio' && (
            <div className="flex flex-col gap-4 text-center items-center py-4">
              <div className="p-4 bg-indigo-500/10 text-indigo-400 rounded-full">
                <Disc className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">전체 트랙 오디오 이어 붙이기 다운로드</h4>
                <p className="text-xs text-zinc-400 mt-1 max-w-md">
                  플레이리스트의 모든 곡을 순서대로 끊김 없이 이어 붙인 고음질 WAV 마스터 오디오 파일입니다.
                </p>
              </div>

              <button
                onClick={handleExportAudioOnly}
                disabled={isExportingAudio}
                className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-sm flex items-center gap-2 shadow-lg transition"
              >
                {isExportingAudio ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>{isExportingAudio ? '오디오 스티칭 중...' : '통합 오디오 파일 다운로드 (.wav)'}</span>
              </button>
            </div>
          )}

          {activeExportTab === 'text' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-200">유튜브 게시용 템플릿 정보 및 타임스탬프</span>
                <button
                  onClick={handleCopyDescription}
                  className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
                >
                  {copiedTimestamps ? <Check className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                  <span>{copiedTimestamps ? '복사 완료!' : '전체 설명란 복사'}</span>
                </button>
              </div>

              <textarea
                readOnly
                rows={10}
                value={generateYouTubeDescription()}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-zinc-300 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
