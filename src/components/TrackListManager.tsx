import React, { useState, useRef } from 'react';
import { Plus, Trash2, GripVertical, Link as LinkIcon, Music, Upload, Copy, Check, Sparkles, Loader2, Clock, ShieldCheck, RotateCcw, X, RefreshCw, Key, HelpCircle, Info, ExternalLink, Download, Play, Pause, Volume2, Cpu } from 'lucide-react';
import { PlaylistProject, Track } from '../types';
import { estimateAudioFileBitrate, formatTimeSeconds } from '../lib/audioEngine';
import { INITIAL_PLAYLIST_PROJECT } from '../lib/presetData';
import { LocalSetupModal } from './LocalSetupModal';

interface TrackListManagerProps {
  project: PlaylistProject;
  onUpdateProject: (updated: PlaylistProject) => void;
  activeTrackIndex: number;
  setActiveTrackIndex: (idx: number) => void;
  onOpenLocalSetup?: () => void;
  onOpenCookieModal?: () => void;
}

export const TrackListManager: React.FC<TrackListManagerProps> = ({
  project,
  onUpdateProject,
  activeTrackIndex,
  setActiveTrackIndex,
  onOpenLocalSetup,
  onOpenCookieModal,
}) => {
  const [playlistUrl, setPlaylistUrl] = useState<string>('');
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseSuccessInfo, setParseSuccessInfo] = useState<{ method: string; warning?: string } | null>(null);
  const [copiedTimestamps, setCopiedTimestamps] = useState<boolean>(false);
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [showApiKeyHelp, setShowApiKeyHelp] = useState<boolean>(false);
  const [showLocalSetupModal, setShowLocalSetupModal] = useState<boolean>(false);

  // YouTube Cookie Management
  const [showCookieModal, setShowCookieModal] = useState<boolean>(false);
  const [cookieStatus, setCookieStatus] = useState<{ hasCookies: boolean; path?: string; size?: number; updatedAt?: string } | null>(null);
  const [cookieInput, setCookieInput] = useState<string>('');
  const [isSavingCookies, setIsSavingCookies] = useState<boolean>(false);
  const [cookieAlert, setCookieAlert] = useState<string | null>(null);

  // Custom Video / YouTube Link Match Modal
  const [linkEditTrack, setLinkEditTrack] = useState<Track | null>(null);
  const [customVideoUrl, setCustomVideoUrl] = useState<string>('');

  const fetchCookieStatus = async () => {
    try {
      const res = await fetch('/api/youtube/cookies');
      const data = await res.json();
      setCookieStatus(data);
    } catch (e) {
      console.warn('Cookie status check failed:', e);
    }
  };

  React.useEffect(() => {
    fetchCookieStatus();
  }, []);

  const handleSaveCookies = async () => {
    if (!cookieInput.trim()) {
      alert('cookies.txt 내용 또는 Netscape 형식 텍스트를 입력해주세요.');
      return;
    }
    setIsSavingCookies(true);
    setCookieAlert(null);
    try {
      const res = await fetch('/api/youtube/cookies', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: cookieInput,
      });
      const data = await res.json();
      if (res.ok) {
        setCookieAlert('✅ 쿠키가 성공적으로 저장되었습니다! 이제 yt-dlp가 유튜브 차단을 우회하여 안정적으로 음원을 추출합니다.');
        setCookieInput('');
        fetchCookieStatus();
      } else {
        setCookieAlert(`❌ 저장 실패: ${data.error}`);
      }
    } catch (err: any) {
      setCookieAlert(`❌ 저장 실패: ${err.message}`);
    } finally {
      setIsSavingCookies(false);
    }
  };

  const handleDeleteCookies = async () => {
    if (!confirm('저장된 YouTube 쿠키를 삭제하시겠습니까?')) return;
    try {
      await fetch('/api/youtube/cookies', { method: 'DELETE' });
      fetchCookieStatus();
      setCookieAlert('쿠키가 삭제되었습니다.');
    } catch (e) {
      console.error(e);
    }
  };

  const handleCookieFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setCookieInput(content);
      }
    };
    reader.readAsText(file);
  };

  // Helper: Recalculate track start times including track gap (buffer)
  const recalculateTrackStartTimes = (tracks: Track[], gapSec: number): Track[] => {
    let currentTime = 0;
    const numericGap = Math.max(0, Number(gapSec) || 0);
    return tracks.map((t, idx) => {
      const startTime = currentTime;
      const formattedStartTime = formatTimeSeconds(startTime);
      const dur = Math.max(1, Number(t.duration) || 0);
      currentTime += dur + numericGap;
      return {
        ...t,
        duration: dur,
        startTime,
        formattedStartTime,
      };
    });
  };

  // Change Track Gap / Buffer
  const handleUpdateTrackGap = (gapSec: number) => {
    const numericGap = Math.max(0, Number(gapSec) || 0);
    const updatedTracks = recalculateTrackStartTimes(project.tracks, numericGap);
    onUpdateProject({
      ...project,
      trackGap: numericGap,
      tracks: updatedTracks,
    });
  };
  const handleClearAllTracks = () => {
    onUpdateProject({
      ...project,
      tracks: [],
    });
    setPlaylistUrl('');
    setParseError(null);
    setParseSuccessInfo(null);
    setActiveTrackIndex(0);
    setShowResetModal(false);
  };

  // Reset to default preset tracks
  const handleResetToDefault = () => {
    onUpdateProject({
      ...project,
      tracks: INITIAL_PLAYLIST_PROJECT.tracks,
    });
    setPlaylistUrl('');
    setParseError(null);
    setParseSuccessInfo(null);
    setActiveTrackIndex(0);
    setShowResetModal(false);
  };

  // Download audio track via server yt-dlp
  const [downloadingTrackId, setDownloadingTrackId] = useState<string | null>(null);
  const [isBatchDownloading, setIsBatchDownloading] = useState<boolean>(false);

  // Build clean, recognizable filename ID: [ProjectTitle]_[Tr01]_[Artist]_[Title]_[YouTubeID]
  const buildFormattedTrackFilenameId = (track: Track, indexInProject: number) => {
    const rawProjTitle = project.title || 'Playlist';
    const safeProj = rawProjTitle.replace(/[^a-zA-Z0-9가-힣_-]/g, '_').substring(0, 15) || 'Playlist';
    const trNum = `Tr${String(indexInProject + 1).padStart(2, '0')}`;
    
    const safeArtist = (track.artist || '').trim().replace(/[^a-zA-Z0-9가-힣_-]/g, '_').substring(0, 15);
    const safeTitle = (track.title || '').trim().replace(/[^a-zA-Z0-9가-힣_-]/g, '_').substring(0, 20);
    const songMeta = [safeArtist, safeTitle].filter(Boolean).join('_');

    let ytId = '';
    if (track.youtubeUrl) {
      const match = track.youtubeUrl.match(/(?:v=|\/)([a-zA-Z0-9_-]{11})/);
      if (match) ytId = match[1];
    }
    if (!ytId && track.id) {
      ytId = track.id.replace(/[^a-zA-Z0-9가-힣_-]/g, '_').substring(0, 10);
    }

    const parts = [safeProj, trNum, songMeta, ytId].filter(Boolean);
    return parts.join('_');
  };

  // Individual Track Audio Preview State
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const handleToggleTrackPreview = (track: Track) => {
    if (previewingTrackId === track.id) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setPreviewingTrackId(null);
      return;
    }

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }

    let src = track.audioUrl;
    if (!src && track.file) {
      src = URL.createObjectURL(track.file);
    }

    if (!src) {
      alert('재생할 음원 파일이 없습니다. [⚡ 음원 자동 추출]을 먼저 실행해주세요.');
      return;
    }

    const audio = new Audio(src);
    previewAudioRef.current = audio;
    setPreviewingTrackId(track.id);

    audio.play().catch((err) => {
      console.error('Track preview error:', err);
      alert('음원 미리듣기 재생에 실패했습니다.');
      setPreviewingTrackId(null);
    });

    audio.onended = () => {
      setPreviewingTrackId(null);
    };
  };

  const handleOpenLinkModal = (track: Track) => {
    setLinkEditTrack(track);
    setCustomVideoUrl(track.youtubeUrl || '');
  };

  const handleSaveAndExtract = async () => {
    if (!linkEditTrack) return;
    const urlToUse = customVideoUrl.trim();

    const updatedTrack = {
      ...linkEditTrack,
      youtubeUrl: urlToUse,
    };

    handleUpdateTrackFields(linkEditTrack.id, { youtubeUrl: urlToUse });
    setLinkEditTrack(null);

    await handleDownloadSingleTrack(updatedTrack);
  };

  const handleDownloadSingleTrack = async (track: Track) => {
    setDownloadingTrackId(track.id);
    try {
      const trackIdx = project.tracks.findIndex((t) => t.id === track.id);
      const customFilenameId = buildFormattedTrackFilenameId(track, trackIdx >= 0 ? trackIdx : 0);
      const targetUrl = track.youtubeUrl || (track.title ? `ytsearch1:${track.artist || ''} ${track.title}` : '');
      const res = await fetch('/api/playlist/download-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: customFilenameId,
          targetUrl,
          title: track.title,
          artist: track.artist,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '음원 추출 실패');

      if (data.audioUrl) {
        handleUpdateTrackFields(track.id, {
          audioUrl: data.audioUrl,
          audioFormat: data.audioFormat || 'MP3',
          bitrate: data.bitrate || 160,
        });
      }
    } catch (err: any) {
      if (confirm(`[${track.title}] 음원 추출 실패: ${err.message}\n\n원하는 다른 YouTube 동영상 링크를 직접 지정해서 다시 추출해 보시겠습니까?`)) {
        setLinkEditTrack(track);
        setCustomVideoUrl(track.youtubeUrl || '');
      }
    } finally {
      setDownloadingTrackId(null);
    }
  };

  // Batch download all tracks using yt-dlp with parallel worker queue (2 concurrent extractions)
  const handleBatchDownloadAudio = async (tracksToDownload: Track[]) => {
    setIsBatchDownloading(true);
    let successCount = 0;
    let failCount = 0;

    let updatedTracks = [...project.tracks];
    const pendingTracks = tracksToDownload.filter((t) => !t.file && !t.audioUrl);
    successCount += tracksToDownload.length - pendingTracks.length;

    const CONCURRENCY = 2;
    let currentIndex = 0;

    const worker = async () => {
      while (currentIndex < pendingTracks.length) {
        const idx = currentIndex++;
        const t = pendingTracks[idx];
        setDownloadingTrackId(t.id);

        try {
          const trackIdx = project.tracks.findIndex((item) => item.id === t.id);
          const customFilenameId = buildFormattedTrackFilenameId(t, trackIdx >= 0 ? trackIdx : idx);
          const targetUrl = t.youtubeUrl || (t.title ? `ytsearch1:${t.artist || ''} ${t.title}` : '');

          const res = await fetch('/api/playlist/download-audio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              trackId: customFilenameId,
              targetUrl,
              title: t.title,
              artist: t.artist,
            }),
          });
          const data = await res.json();
          if (res.ok && data.audioUrl) {
            updatedTracks = updatedTracks.map((item) => {
              if (item.id === t.id) {
                return {
                  ...item,
                  audioUrl: data.audioUrl,
                  audioFormat: data.audioFormat || 'MP3',
                  bitrate: data.bitrate || 160,
                };
              }
              return item;
            });

            // Immediate state update so preview button unlocks per track
            const recalculated = recalculateTrackStartTimes(updatedTracks, project.trackGap ?? 2);
            onUpdateProject({
              ...project,
              tracks: recalculated,
            });

            successCount++;
          } else {
            console.error(`Failed download for track ${t.title}:`, data.error);
            failCount++;
          }
        } catch (e) {
          console.error(`Failed auto download for track ${t.title}:`, e);
          failCount++;
        }
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, pendingTracks.length) }, () => worker());
    await Promise.all(workers);

    setDownloadingTrackId(null);
    setIsBatchDownloading(false);

    if (failCount > 0) {
      alert(`음원 추출 결과: ${successCount}곡 성공, ${failCount}곡 실패.\n성공한 곡은 [▶ 미리듣기] 버튼으로 확인하실 수 있습니다.`);
    } else if (successCount > 0) {
      alert(`총 ${successCount}곡의 원본 음원 추출이 모두 완료되었습니다!\n각 곡 카드 오른쪽에 생성된 [▶ 미리듣기] 버튼으로 바로 청취하실 수 있습니다.`);
    }
  };

  // Gemini API URL / Tracklist Link Parse Handler
  const handleParseLink = async () => {
    if (!playlistUrl.trim()) return;
    setIsParsing(true);
    setParseError(null);
    setParseSuccessInfo(null);

    try {
      const response = await fetch('/api/playlist/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urlOrPrompt: playlistUrl }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '플레이리스트 파싱에 실패했습니다.');

      if (data.tracks && Array.isArray(data.tracks)) {
        const gapSec = project.trackGap ?? 2;
        const rawTracks: Track[] = data.tracks.map((t: any, idx: number) => ({
          id: `imported-${Date.now()}-${idx}`,
          title: t.title || `Track ${idx + 1}`,
          artist: t.artist || 'Unknown Artist',
          duration: t.duration || 180,
          youtubeUrl: t.youtubeUrl,
          bitrate: 1411,
          audioFormat: 'WAV',
          startTime: 0,
          formattedStartTime: '00:00',
        }));

        const newTracks = recalculateTrackStartTimes(rawTracks, gapSec);

        onUpdateProject({
          ...project,
          title: data.playlistTitle || project.title,
          description: data.playlistDescription || project.description,
          tracks: newTracks,
        });

        setParseSuccessInfo({
          method: data.sourceMethod || 'API 연동 수집 완료',
          warning: data.missingKeyWarning,
        });

        setPlaylistUrl('');
        // NOTE: Auto-download disabled per user request. User manually clicks "음원 추출 시작" button.
      }
    } catch (err: any) {
      setParseError(err.message || '링크를 처리하는 동안 오류가 발생했습니다.');
    } finally {
      setIsParsing(false);
    }
  };

  // Local MP3 / WAV audio file upload handler (Checking >= 192kbps)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileList: File[] = Array.from(files);
    const uploadedTracks: Track[] = [];

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      const { duration, bitrateKbps } = await estimateAudioFileBitrate(file);

      // Clean file name for title/artist
      const nameWithoutExt = file.name.replace(/\.[^/.]+$/, '').replace(/^(\d{1,2}\.|\d{1,2}\s*-\s*)/, '');
      let title = nameWithoutExt;
      let artist = 'Custom Audio';

      const separators = [' - ', ' – ', ' — ', ' | ', '_'];
      let matched = false;
      for (const sep of separators) {
        if (nameWithoutExt.includes(sep)) {
          const parts = nameWithoutExt.split(sep);
          if (parts[0].trim() && parts[1].trim()) {
            artist = parts[0].trim();
            title = parts.slice(1).join(sep).trim();
            matched = true;
            break;
          }
        }
      }
      if (!matched && nameWithoutExt.includes('-')) {
        const parts = nameWithoutExt.split('-');
        if (parts[0].trim() && parts[1].trim()) {
          artist = parts[0].trim();
          title = parts.slice(1).join('-').trim();
        }
      }

      uploadedTracks.push({
        id: `file-${Date.now()}-${i}`,
        title,
        artist,
        duration,
        file,
        bitrate: bitrateKbps,
        audioFormat: file.name.endsWith('.wav') ? 'WAV' : 'MP3',
        startTime: 0,
        formattedStartTime: '00:00',
      });
    }

    const gapSec = project.trackGap ?? 2;
    const combined = recalculateTrackStartTimes([...project.tracks, ...uploadedTracks], gapSec);

    onUpdateProject({
      ...project,
      tracks: combined,
    });
  };

  // Add Manual Track
  const handleAddTrack = () => {
    const newTrack: Track = {
      id: `track-${Date.now()}`,
      title: '새 음원 트랙',
      artist: '아티스트 명',
      duration: 180,
      bitrate: 1411,
      audioFormat: 'WAV',
      startTime: 0,
      formattedStartTime: '00:00',
    };

    const gapSec = project.trackGap ?? 2;
    const combined = recalculateTrackStartTimes([...project.tracks, newTrack], gapSec);

    onUpdateProject({
      ...project,
      tracks: combined,
    });
  };

  // Update Track details (single or multiple fields)
  const handleUpdateTrackFields = (id: string, fields: Partial<Track>) => {
    const gapSec = project.trackGap ?? 2;
    const updated = project.tracks.map((t) => {
      if (t.id === id) {
        return { ...t, ...fields };
      }
      return t;
    });

    const recalculated = recalculateTrackStartTimes(updated, gapSec);

    onUpdateProject({
      ...project,
      tracks: recalculated,
    });
  };

  const handleUpdateTrack = (id: string, field: keyof Track, val: any) => {
    handleUpdateTrackFields(id, { [field]: val });
  };

  // Delete Track
  const handleDeleteTrack = (id: string) => {
    const gapSec = project.trackGap ?? 2;
    const updated = project.tracks.filter((t) => t.id !== id);
    const recalculated = recalculateTrackStartTimes(updated, gapSec);

    onUpdateProject({
      ...project,
      tracks: recalculated,
    });
    if (activeTrackIndex >= recalculated.length) {
      setActiveTrackIndex(Math.max(0, recalculated.length - 1));
    }
  };

  // Move Track Up/Down
  const handleMoveTrack = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= project.tracks.length) return;

    const tracksCopy = [...project.tracks];
    const temp = tracksCopy[index];
    tracksCopy[index] = tracksCopy[targetIdx];
    tracksCopy[targetIdx] = temp;

    const gapSec = project.trackGap ?? 2;
    const recalculated = recalculateTrackStartTimes(tracksCopy, gapSec);

    onUpdateProject({
      ...project,
      tracks: recalculated,
    });
  };

  // Generate YouTube Chapter Timestamps text
  const generateYouTubeTimestamps = () => {
    return project.tracks
      .map((t) => `${t.formattedStartTime} ${t.title} - ${t.artist}`)
      .join('\n');
  };

  const handleCopyTimestamps = () => {
    const text = generateYouTubeTimestamps();
    navigator.clipboard.writeText(text);
    setCopiedTimestamps(true);
    setTimeout(() => setCopiedTimestamps(false), 2000);
  };

  return (
    <div className="flex flex-col gap-6 bg-zinc-900 border border-zinc-800 rounded-2xl p-5 shadow-xl relative">
      {/* Project Metadata Settings Section */}
      <div className="flex flex-col gap-3 p-3.5 bg-zinc-950 border border-zinc-800 rounded-xl">
        <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
          <span className="text-xs font-bold text-zinc-200">유튜브 영상 제목 & 설명 설정</span>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold text-zinc-400">영상/프로젝트 제목</label>
            <input
              type="text"
              value={project.title}
              onChange={(e) => onUpdateProject({ ...project, title: e.target.value })}
              placeholder="예: ☕ 비 오는 날 카페에서 듣기 좋은 힐링 로파이"
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500 font-medium"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold text-zinc-400">상세 설명 문구</label>
            <textarea
              rows={2}
              value={project.description}
              onChange={(e) => onUpdateProject({ ...project, description: e.target.value })}
              placeholder="예: 따뜻한 라떼 한 잔과 함께 듣는 음악 모음집입니다."
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-xs text-zinc-300 focus:outline-none focus:border-indigo-500 resize-none"
            />
          </div>
        </div>
      </div>

      {/* Title & Import Section */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Music className="w-5 h-5 text-indigo-400 shrink-0" />
            <h3 className="text-base font-bold text-white truncate">플레이리스트 트랙 리스트 & 링크 가져오기</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-block text-xs text-zinc-400 bg-zinc-800 px-2.5 py-1 rounded-full border border-zinc-700/50">
              총 {project.tracks.length}곡 ({formatTimeSeconds(
                project.tracks.reduce((acc, t) => acc + t.duration, 0) +
                Math.max(0, project.tracks.length - 1) * (project.trackGap ?? 2)
              )})
            </span>
            <button
              onClick={() => {
                fetchCookieStatus();
                setShowCookieModal(true);
              }}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg border flex items-center gap-1.5 transition shrink-0 cursor-pointer ${
                cookieStatus?.hasCookies
                  ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
              }`}
              title="YouTube 로봇 감지 차단 해제를 위한 쿠키 연동 설정"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
              <span>{cookieStatus?.hasCookies ? '쿠키 연동됨' : '쿠키 연동 설정'}</span>
            </button>
            <button
              onClick={() => setShowLocalSetupModal(true)}
              className="px-2.5 py-1 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-xs font-semibold rounded-lg border border-indigo-500/30 flex items-center gap-1.5 transition shrink-0 cursor-pointer"
              title="Mac / PC 로컬 구동 및 yt-dlp 설치 안내"
            >
              <Cpu className="w-3.5 h-3.5 text-indigo-400" />
              <span>설치방법</span>
            </button>
            <button
              onClick={() => setShowResetModal(true)}
              className="px-2.5 py-1 bg-zinc-800/80 hover:bg-rose-500/20 text-zinc-300 hover:text-rose-300 text-xs font-semibold rounded-lg border border-zinc-700/60 hover:border-rose-500/40 flex items-center gap-1.5 transition shrink-0"
              title="트랙 리스트 & 링크 가져오기 초기화"
            >
              <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
              <span>초기화</span>
            </button>
          </div>
        </div>

        {/* Link Input (YouTube / Spotify / Text query via Gemini) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-zinc-300">
              유튜브 플레이리스트 링크 파싱
            </label>
            <button
              type="button"
              onClick={() => setShowApiKeyHelp(true)}
              className="text-[11px] text-indigo-400 hover:text-indigo-300 font-semibold flex items-center gap-1 transition hover:underline"
            >
              <Key className="w-3 h-3" />
              <span>YouTube/Spotify API 키 연동 방법</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <LinkIcon className="absolute left-3 top-3 w-4 h-4 text-zinc-400" />
              <input
                type="text"
                placeholder="https://youtube.com/playlist?list=... 또는 https://open.spotify.com/playlist/..."
                value={playlistUrl}
                onChange={(e) => setPlaylistUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleParseLink()}
                className="w-full pl-9 pr-8 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500 transition"
              />
              {playlistUrl && (
                <button
                  type="button"
                  onClick={() => setPlaylistUrl('')}
                  className="absolute right-2.5 top-2.5 text-zinc-500 hover:text-zinc-300 p-0.5 rounded-full hover:bg-zinc-800 transition"
                  title="입력 내용 지우기"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              onClick={handleParseLink}
              disabled={isParsing || !playlistUrl.trim()}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl flex items-center gap-2 transition shadow-lg shadow-indigo-600/20 shrink-0 cursor-pointer"
            >
              {isParsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{isParsing ? '파싱 중...' : '자동 파싱'}</span>
            </button>
          </div>
          {parseError && <p className="text-xs text-rose-400 bg-rose-500/10 p-2 rounded-lg border border-rose-500/20">{parseError}</p>}
          {parseSuccessInfo && (
            <div className="flex flex-col gap-2 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>트랙 정보 파싱 완료 ({project.tracks.length}곡 목록 수집됨)</span>
              </div>
              <p className="text-[11px] text-zinc-300">
                수집 방식: <strong>{parseSuccessInfo.method}</strong>
              </p>
              {parseSuccessInfo.warning && (
                <p className="text-[11px] text-amber-300/90 leading-snug pt-1 border-t border-emerald-500/20">
                  💡 {parseSuccessInfo.warning}
                </p>
              )}
            </div>
          )}

          {/* Audio Extract Button */}
          {project.tracks.length > 0 && (
            <button
              type="button"
              disabled={isBatchDownloading}
              onClick={() => handleBatchDownloadAudio(project.tracks)}
              className="w-full py-2.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl flex items-center justify-center gap-2 transition shadow-md shadow-indigo-600/20 disabled:opacity-50 cursor-pointer mt-1"
            >
              {isBatchDownloading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>음원 추출 중...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>음원 추출</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* File Upload Zone */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 bg-indigo-950/20 border border-indigo-900/30 rounded-xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-500/10 rounded-lg text-indigo-400">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-zinc-200">내 로컬 오디오 파일 추가 (MP3, WAV)</p>
            </div>
          </div>

          <label className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-lg cursor-pointer transition border border-zinc-700/60 shrink-0">
            음원 파일 선택 (다중 선택)
            <input
              type="file"
              multiple
              accept="audio/mp3,audio/wav,audio/m4a,audio/ogg"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Track List Table */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs text-zinc-400 px-2 font-semibold">
          <span>순서 & 곡 정보</span>
          <span>타임스탬프 & 재생시간</span>
        </div>

        <div className="flex flex-col gap-2 max-h-[360px] overflow-y-auto pr-1">
          {project.tracks.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-8 bg-zinc-950/40 border border-dashed border-zinc-800 rounded-xl text-center gap-3">
              <div className="p-3 bg-zinc-800/80 rounded-full text-zinc-400">
                <Music className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-300">트랙 리스트가 비어 있습니다</p>
                <p className="text-xs text-zinc-500 mt-1">
                  위의 플레이리스트 링크를 입력하거나 MP3 음원 파일 추가, 또는 아래 수동 추가를 눌러보세요.
                </p>
              </div>
            </div>
          ) : (
            project.tracks.map((track, idx) => {
              const isActive = activeTrackIndex === idx;
              return (
                <div
                  key={track.id}
                  onClick={() => setActiveTrackIndex(idx)}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border transition cursor-pointer ${
                    isActive
                      ? 'bg-indigo-950/40 border-indigo-500/80 shadow-md shadow-indigo-950/50'
                      : 'bg-zinc-950/60 border-zinc-800/80 hover:border-zinc-700'
                  }`}
                >
                  {/* Left: Index Number & Order Controls */}
                  <div className="flex flex-col items-center gap-1.5 pt-1 shrink-0">
                    <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-indigo-300">
                      {`0${idx + 1}`.slice(-2)}
                    </span>
                    <div className="flex flex-col gap-0.5 text-zinc-500">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveTrack(idx, 'up');
                        }}
                        disabled={idx === 0}
                        className="p-1 hover:text-zinc-200 disabled:opacity-30 transition"
                        title="위로 이동"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveTrack(idx, 'down');
                        }}
                        disabled={idx === project.tracks.length - 1}
                        className="p-1 hover:text-zinc-200 disabled:opacity-30 transition"
                        title="아래로 이동"
                      >
                        ▼
                      </button>
                    </div>
                  </div>

                  {/* Main Content Area: 3 stacked rows for complete visibility */}
                  <div className="flex flex-col gap-2 flex-1 min-w-0">
                    {/* Row 1: Full-width Song Title */}
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-zinc-400 shrink-0 w-12">곡 제목:</span>
                      <input
                        type="text"
                        value={track.title}
                        onChange={(e) => handleUpdateTrack(track.id, 'title', e.target.value)}
                        placeholder="곡 제목을 입력하세요"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white font-semibold focus:outline-none focus:border-indigo-500 transition"
                      />
                    </div>

                    {/* Row 2: Full-width Artist Name */}
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-zinc-400 shrink-0 w-12">가수명:</span>
                      <input
                        type="text"
                        value={track.artist}
                        onChange={(e) => handleUpdateTrack(track.id, 'artist', e.target.value)}
                        placeholder="가수/아티스트명을 입력하세요"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-300 focus:outline-none focus:border-indigo-500 transition"
                      />
                    </div>

                    {/* Row 3: Metadata (Timestamp, Duration, Format, Actions) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-800/60 mt-0.5">
                      {/* Left: Start Timestamp, Duration & Bitrate Info */}
                      <div className="flex items-center gap-2.5 text-xs flex-wrap">
                        <div className="flex items-center gap-1 text-indigo-300 font-mono font-semibold">
                          <Clock className="w-3.5 h-3.5 text-indigo-400" />
                          <span>시작: {track.formattedStartTime}</span>
                        </div>
                        <div className="flex items-center gap-1 text-zinc-400">
                          <span className="text-[11px]">길이:</span>
                          <input
                            type="number"
                            min={10}
                            max={3600}
                            value={track.duration}
                            onChange={(e) => handleUpdateTrack(track.id, 'duration', parseInt(e.target.value) || 180)}
                            className="w-14 bg-zinc-900 border border-zinc-800 rounded px-1.5 py-0.5 text-center font-mono text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
                          />
                          <span className="text-[11px]">초</span>
                        </div>
                        <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-zinc-900 text-zinc-400 border border-zinc-800 font-semibold" title="오디오 포맷 및 비트레이트">
                          {track.audioFormat ? `${track.audioFormat} (${track.bitrate || 320}k)` : `${track.bitrate || 320}k`}
                        </span>
                      </div>

                      {/* Right: Preview Player (Active/Disabled), Extraction & Actions */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {track.file || track.audioUrl ? (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleTrackPreview(track);
                              }}
                              className={`px-2.5 py-1 text-xs font-mono rounded-lg font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                previewingTrackId === track.id
                                  ? 'bg-amber-400 text-black shadow-md shadow-amber-400/30 animate-pulse'
                                  : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-sm'
                              }`}
                              title={previewingTrackId === track.id ? '미리듣기 중지' : '추출된 원본 음원 개별 미리듣기'}
                            >
                              {previewingTrackId === track.id ? (
                                <>
                                  <Pause className="w-3.5 h-3.5 text-black fill-current" />
                                  <span>미리듣기 중지</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-3.5 h-3.5 text-black fill-current" />
                                  <span>▶ 미리듣기</span>
                                </>
                              )}
                            </button>

                            <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 font-semibold flex items-center gap-1">
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span>{track.audioUrl ? '원음 연결됨' : 'MP3 연결됨'}</span>
                            </span>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenLinkModal(track);
                              }}
                              className="px-2 py-0.5 text-[10px] font-mono rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 font-semibold flex items-center gap-1 transition cursor-pointer"
                              title="다른 동영상 링크 지정 및 음원 교체"
                            >
                              <LinkIcon className="w-3 h-3 text-indigo-400" />
                              <span>🎬 링크 교체</span>
                            </button>
                          </>
                        ) : (
                          <>
                            {/* Disabled Preview Button when audio is not yet extracted/added */}
                            <button
                              type="button"
                              disabled
                              className="px-2.5 py-1 text-xs font-mono rounded-lg font-semibold flex items-center gap-1.5 bg-zinc-900 text-zinc-500 border border-zinc-800/80 cursor-not-allowed opacity-60"
                              title="음원 추출을 진행하거나 MP3 파일을 첨부하면 미리듣기가 활성화됩니다"
                            >
                              <Play className="w-3.5 h-3.5 text-zinc-600" />
                              <span>미리듣기 (음원 필요)</span>
                            </button>

                            <button
                              type="button"
                              disabled={downloadingTrackId === track.id || isBatchDownloading}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownloadSingleTrack(track);
                              }}
                              className="px-2 py-0.5 text-[10px] font-mono rounded bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400/40 font-semibold flex items-center gap-1 transition disabled:opacity-50 cursor-pointer shadow-sm shadow-indigo-600/20"
                              title="유튜브/웹에서 고음질 MP3 음원 자동 추출"
                            >
                              {downloadingTrackId === track.id ? (
                                <>
                                  <RefreshCw className="w-3 h-3 animate-spin text-white" />
                                  <span>음원 추출 중...</span>
                                </>
                              ) : (
                                <>
                                  <Download className="w-3 h-3 text-white" />
                                  <span>⚡ 음원 추출</span>
                                </>
                              )}
                            </button>

                            {/* 동영상 링크 직접 추가/변경 버튼 */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenLinkModal(track);
                              }}
                              className={`px-2 py-0.5 text-[10px] font-mono rounded font-semibold flex items-center gap-1 transition cursor-pointer ${
                                track.youtubeUrl
                                  ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                  : 'bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                              }`}
                              title="음원 추출할 동영상 링크 직접 지정/변경"
                            >
                              <LinkIcon className="w-3 h-3 text-indigo-400" />
                              <span>{track.youtubeUrl ? '🎬 동영상 링크 변경' : '🎬 동영상 링크 추가'}</span>
                            </button>

                            {/* URL 복사 및 검색 옵션 */}
                            {track.youtubeUrl ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (track.youtubeUrl) {
                                    navigator.clipboard.writeText(track.youtubeUrl);
                                    alert('유튜브 원본 URL이 복사되었습니다!\nyt-dlp나 로컬 다운로더 프로그램에 붙여넣으실 수 있습니다.');
                                  }
                                }}
                                className="px-2 py-0.5 text-[10px] font-mono rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold flex items-center gap-1 transition cursor-pointer"
                                title="유튜브 원본 주소 클립보드 복사"
                              >
                                <Copy className="w-3 h-3 text-emerald-400" />
                                <span>URL 복사</span>
                              </button>
                            ) : (
                              <a
                                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${track.title} ${track.artist}`)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-0.5 text-[10px] font-mono rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 font-semibold flex items-center gap-1 transition"
                                title="유튜브에서 이 곡 검색하기"
                              >
                                <ExternalLink className="w-3 h-3 text-rose-400" />
                                <span>유튜브 검색</span>
                              </a>
                            )}

                            <label className="px-2 py-0.5 text-[10px] font-mono rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 font-semibold cursor-pointer flex items-center gap-1 transition">
                              <Upload className="w-3 h-3 text-zinc-400" />
                              <span>내 파일</span>
                              <input
                                type="file"
                                accept="audio/*"
                                className="hidden"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  const { duration, bitrateKbps } = await estimateAudioFileBitrate(f);
                                  handleUpdateTrackFields(track.id, {
                                    file: f,
                                    duration,
                                    bitrate: bitrateKbps,
                                    audioFormat: f.name.endsWith('.wav') ? 'WAV' : 'MP3',
                                  });
                                }}
                              />
                            </label>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteTrack(track.id);
                          }}
                          className="px-2 py-1 text-xs text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-lg flex items-center gap-1 transition"
                          title="트랙 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>삭제</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <button
          onClick={handleAddTrack}
          className="w-full py-2.5 border border-dashed border-zinc-800 hover:border-indigo-500/50 bg-zinc-950/40 hover:bg-indigo-950/20 text-zinc-300 hover:text-indigo-400 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition"
        >
          <Plus className="w-4 h-4" />
          <span>수동 트랙 추가하기</span>
        </button>
      </div>

      {/* YouTube Timestamp & Buffer Gap Settings */}
      <div className="flex flex-col gap-3 p-3.5 bg-zinc-950 border border-zinc-800 rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-2.5">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="text-xs font-bold text-zinc-200">곡 간 버퍼(무음 간격) 설정</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-lg">
              {[0, 2, 3, 5, 10].map((gapOption) => (
                <button
                  key={gapOption}
                  type="button"
                  onClick={() => handleUpdateTrackGap(gapOption)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                    (project.trackGap ?? 2) === gapOption
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  {gapOption === 0 ? '0초 (연속)' : `${gapOption}초`}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 text-xs text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-1 rounded-lg">
              <span className="text-[11px]">직접 입력:</span>
              <input
                type="number"
                min={0}
                max={120}
                value={project.trackGap ?? 2}
                onChange={(e) => {
                  const val = Math.max(0, parseInt(e.target.value) || 0);
                  handleUpdateTrackGap(val);
                }}
                className="w-12 bg-zinc-950 border border-zinc-800 rounded px-1.5 py-0.5 text-center font-mono text-xs text-white focus:outline-none focus:border-indigo-500"
              />
              <span className="text-[11px]">초</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-0.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-zinc-200">유튜브 챕터 타임스탬프</span>
            <span className="text-[10px] text-indigo-300 font-mono">
              (버퍼 {project.trackGap ?? 2}초 자동 계산)
            </span>
          </div>
          <button
            onClick={handleCopyTimestamps}
            disabled={project.tracks.length === 0}
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
          >
            {copiedTimestamps ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedTimestamps ? '복사 완료!' : '타임스탬프 복사'}</span>
          </button>
        </div>

        <pre className="text-[11px] font-mono bg-zinc-900/80 p-2.5 rounded-lg border border-zinc-800/80 text-zinc-300 overflow-x-auto max-h-24">
          {project.tracks.length > 0 ? generateYouTubeTimestamps() : '# 등록된 트랙이 없습니다.'}
        </pre>
      </div>

      {/* Reset Confirmation Modal */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 shadow-2xl flex flex-col gap-5">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-rose-500/10 text-rose-400 rounded-xl border border-rose-500/20">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">플레이리스트 트랙 리스트 & 가져오기 초기화</h4>
                  <p className="text-xs text-zinc-400 mt-0.5">초기화 방식을 선택해 주세요.</p>
                </div>
              </div>
              <button
                onClick={() => setShowResetModal(false)}
                className="text-zinc-500 hover:text-zinc-300 p-1 rounded-lg hover:bg-zinc-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <button
                onClick={handleClearAllTracks}
                className="w-full p-3.5 bg-zinc-950 hover:bg-rose-950/30 border border-zinc-800 hover:border-rose-500/50 rounded-xl text-left transition group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-rose-300 group-hover:text-rose-200 flex items-center gap-2">
                    <Trash2 className="w-4 h-4 text-rose-400" />
                    모든 트랙 비우기 (빈 상태로 새로 시작)
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 pl-6">
                  현재 등록된 모든 트랙을 삭제하고, 가져오기 주소를 지워 빈 상태에서 처음부터 새로 시작합니다.
                </p>
              </button>

              <button
                onClick={handleResetToDefault}
                className="w-full p-3.5 bg-zinc-950 hover:bg-indigo-950/30 border border-zinc-800 hover:border-indigo-500/50 rounded-xl text-left transition group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-300 group-hover:text-indigo-200 flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-indigo-400" />
                    기본 샘플 트랙 리스트로 복원
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 pl-6">
                  초기 예시 플레이리스트 트랙(5곡)으로 초기화합니다.
                </p>
              </button>
            </div>

            <div className="flex justify-end pt-2 border-t border-zinc-800">
              <button
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold rounded-xl transition"
              >
                취소
              </button>
            </div>
          </div>
        </div>
      )}
      {/* API Key Guidance Modal */}
      {showApiKeyHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl flex flex-col gap-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-500/10 text-indigo-400 rounded-xl border border-indigo-500/20">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">YouTube & Spotify API 키 연동 안내</h4>
                  <p className="text-xs text-zinc-400 mt-0.5">공식 API 키를 발급받으면 실시간으로 정확한 트랙을 가져옵니다.</p>
                </div>
              </div>
              <button
                onClick={() => setShowApiKeyHelp(false)}
                className="text-zinc-500 hover:text-zinc-300 p-1 rounded-lg hover:bg-zinc-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-4 text-xs text-zinc-300">
              {/* Note banner */}
              <div className="p-3 bg-zinc-950 border border-zinc-800 rounded-xl flex items-start gap-2 text-zinc-400">
                <Info className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  플레이리스트 자동 수집 트랙은 음질 손실을 최소화하기 위해 <strong className="text-zinc-200">WAV (비손실 무압축 오디오 PCM, 1411kbps)</strong> 규격으로 제한 및 동기화됩니다.
                </p>
              </div>

              {/* YouTube Guide */}
              <div className="flex flex-col gap-2 p-3.5 bg-zinc-950/80 border border-zinc-800/80 rounded-xl">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white flex items-center gap-1.5 text-sm">
                    1. YouTube Data API v3 Key
                  </span>
                  <a
                    href="https://console.cloud.google.com/apis/credentials"
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-400 hover:underline flex items-center gap-1 text-[11px]"
                  >
                    GCP 콘솔 가기 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-zinc-400 leading-relaxed">
                  Google Cloud Console에서 프로젝트 생성 후 <strong className="text-zinc-300">YouTube Data API v3</strong>를 활성화하고, 사용자 인증 정보에서 API 키를 생성합니다.
                </p>
                <code className="text-[11px] font-mono bg-zinc-900 px-2 py-1 rounded text-indigo-300 border border-zinc-800">
                  YOUTUBE_API_KEY=AIzaSy...
                </code>
              </div>

              {/* Spotify Guide */}
              <div className="flex flex-col gap-2 p-3.5 bg-zinc-950/80 border border-zinc-800/80 rounded-xl">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white flex items-center gap-1.5 text-sm">
                    2. Spotify Developer Client Credentials
                  </span>
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-400 hover:underline flex items-center gap-1 text-[11px]"
                  >
                    스포티파이 대시보드 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-zinc-400 leading-relaxed">
                  Spotify Developer Dashboard에서 앱(App)을 신규 생성하면 <strong className="text-zinc-300">Client ID</strong>와 <strong className="text-zinc-300">Client Secret</strong>을 즉시 확인하실 수 있습니다.
                </p>
                <div className="flex flex-col gap-1 font-mono text-[11px]">
                  <code className="bg-zinc-900 px-2 py-1 rounded text-indigo-300 border border-zinc-800">
                    SPOTIFY_CLIENT_ID=38a8...
                  </code>
                  <code className="bg-zinc-900 px-2 py-1 rounded text-indigo-300 border border-zinc-800">
                    SPOTIFY_CLIENT_SECRET=b92f...
                  </code>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-zinc-800">
              <button
                onClick={() => setShowApiKeyHelp(false)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition shadow-lg shadow-indigo-600/20"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Local Setup Guide Modal */}
      <LocalSetupModal
        isOpen={showLocalSetupModal}
        onClose={() => setShowLocalSetupModal(false)}
      />

      {/* YouTube Cookie Setup Modal */}
      {showCookieModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-xl w-full p-6 shadow-2xl flex flex-col gap-4 relative">
            <button
              onClick={() => setShowCookieModal(false)}
              className="absolute top-4 right-4 text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-zinc-800 transition"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-indigo-400 font-bold text-base border-b border-zinc-800 pb-3">
              <ShieldCheck className="w-6 h-6 text-amber-400 shrink-0" />
              <span>YouTube 쿠키 연동 설정 (yt-dlp 차단 완벽 우회)</span>
            </div>

            <div className="text-xs text-zinc-300 space-y-3 leading-relaxed max-h-[70vh] overflow-y-auto pr-1">
              <p className="text-amber-300 font-semibold bg-amber-950/40 border border-amber-500/30 p-3 rounded-xl">
                💡 YouTube에서 비로그인 봇 요청 차단(Sign in to confirm / 429 Error)으로 음원 추출이 막힐 때, 내 유튜브 계정의 Netscape 쿠키(<code className="bg-zinc-800 px-1 py-0.5 rounded text-amber-200">cookies.txt</code>)를 연동하면 차단 없이 100% 정상 추출할 수 있습니다!
              </p>

              {cookieStatus?.hasCookies ? (
                <div className="p-3.5 bg-emerald-950/50 border border-emerald-500/40 rounded-xl flex items-center justify-between text-emerald-300">
                  <div>
                    <p className="font-bold">✅ YouTube 쿠키가 연동되어 활성화 중입니다.</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      파일 크기: {(cookieStatus.size! / 1024).toFixed(1)} KB | 최근 업데이트: {new Date(cookieStatus.updatedAt!).toLocaleString()}
                    </p>
                  </div>
                  <button
                    onClick={handleDeleteCookies}
                    className="px-2.5 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 rounded-lg text-xs font-semibold border border-rose-500/40 transition shrink-0"
                  >
                    쿠키 삭제
                  </button>
                </div>
              ) : (
                <div className="p-3 bg-zinc-850 bg-zinc-800/60 rounded-xl text-zinc-300 text-[11px] border border-zinc-700/50">
                  현재 연동된 쿠키가 없습니다. 아래 3단계 가이드에 따라 쿠키를 저장해주세요.
                </div>
              )}

              <div className="p-3.5 bg-zinc-950 rounded-xl border border-zinc-800 space-y-2.5 text-[11px] text-zinc-300">
                <p className="font-bold text-indigo-300">💡 확장프로그램 없이 3초 만에 쿠키 복사하기 (가장 추천!):</p>
                <ol className="list-decimal list-inside space-y-1.5 text-zinc-400">
                  <li>유튜브웹(<a href="https://www.youtube.com" target="_blank" rel="noreferrer" className="text-indigo-400 underline">youtube.com</a>)에 접속하여 로그인합니다.</li>
                  <li>키보드 <kbd className="bg-zinc-800 px-1 py-0.5 rounded text-amber-200">F12</kbd> 키를 눌러 개발자 도구를 열고, 맨 위 메뉴의 <strong className="text-zinc-200">Console (콘솔)</strong> 탭을 누릅니다.</li>
                  <li>아래 명령어를 그대로 복사해서 콘솔에 입력하고 <kbd className="bg-zinc-800 px-1 py-0.5 rounded text-amber-200">Enter</kbd>를 누릅니다:
                    <div className="my-1.5 p-2 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center justify-between font-mono text-amber-300 text-[11px]">
                      <span>copy(document.cookie)</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText('copy(document.cookie)');
                          alert('명령어가 복사되었습니다! 유튜브 콘솔(Console)에 붙여넣고 엔터를 치면 쿠키가 복사됩니다.');
                        }}
                        className="px-2 py-0.5 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 text-[10px] rounded border border-indigo-500/40"
                      >
                        명령어 복사
                      </button>
                    </div>
                  </li>
                  <li>엔터를 치면 쿠키 문자열이 클립보드에 자동 복사됩니다. 아래 텍스트 상자에 <kbd className="bg-zinc-800 px-1 py-0.5 rounded text-amber-200">Ctrl + V</kbd>로 붙여넣으세요!</li>
                </ol>
              </div>

              {cookieAlert && (
                <div className={`p-3 rounded-xl text-xs font-semibold ${cookieAlert.includes('✅') ? 'bg-emerald-950/70 border border-emerald-500/40 text-emerald-300' : 'bg-rose-950/70 border border-rose-500/40 text-rose-300'}`}>
                  {cookieAlert}
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-zinc-300 text-xs">cookies.txt 파일 선택 또는 텍스트 직접 입력:</label>
                  <label className="px-2.5 py-1 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-lg cursor-pointer text-xs font-medium transition">
                    <span>📁 파일 불러오기</span>
                    <input type="file" accept=".txt" onChange={handleCookieFileUpload} className="hidden" />
                  </label>
                </div>
                <textarea
                  rows={5}
                  value={cookieInput}
                  onChange={(e) => setCookieInput(e.target.value)}
                  placeholder="# Netscape HTTP Cookie File&#10;.youtube.com TRUE / FALSE 1750000000 LOGIN_INFO ..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-zinc-300 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
              <button
                onClick={() => setShowCookieModal(false)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition"
              >
                닫기
              </button>
              <button
                onClick={handleSaveCookies}
                disabled={isSavingCookies || !cookieInput.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs transition disabled:opacity-50 flex items-center gap-1.5 shadow-lg shadow-indigo-600/30"
              >
                {isSavingCookies && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>쿠키 저장 및 적용</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Video Link Matching Modal */}
      {linkEditTrack && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-lg w-full p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2 text-indigo-400 font-bold text-base">
                <LinkIcon className="w-5 h-5 text-indigo-400 shrink-0" />
                <span>대체 동영상 링크 지정 & 음원 매칭</span>
              </div>
              <button
                onClick={() => setLinkEditTrack(null)}
                className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-zinc-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs text-zinc-300">
              <div className="p-3 bg-zinc-950 border border-zinc-800 rounded-xl">
                <p className="text-[11px] text-zinc-400 font-semibold">대상 곡 정보</p>
                <p className="font-bold text-white text-sm mt-0.5">{linkEditTrack.title}</p>
                <p className="text-indigo-300 text-xs">{linkEditTrack.artist}</p>
              </div>

              <div className="flex flex-col gap-2">
                <label className="font-semibold text-zinc-200">매칭할 YouTube 동영상 / 뮤직비디오 링크:</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customVideoUrl}
                    onChange={(e) => setCustomVideoUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono"
                  />
                  <a
                    href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${linkEditTrack.title} ${linkEditTrack.artist}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-xl font-semibold flex items-center gap-1 shrink-0 transition"
                    title="유튜브에서 이 곡 검색하기"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-rose-400" />
                    <span>유튜브 검색</span>
                  </a>
                </div>
                <div className="p-3 bg-indigo-950/40 border border-indigo-500/30 rounded-xl text-[11px] text-zinc-300 leading-relaxed">
                  💡 <strong>팁:</strong> 자동 파싱된 음원이 추출에 실패했거나 다른 영상 버전으로 지정하고 싶을 때, 원하시는 YouTube 영상/뮤직비디오 주소를 직접 입력하시면 해당 영상 오디오를 다운로드하여 1:1 매칭합니다.
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
              <button
                onClick={() => setLinkEditTrack(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition"
              >
                취소
              </button>
              <button
                onClick={handleSaveAndExtract}
                disabled={!customVideoUrl.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs transition disabled:opacity-50 flex items-center gap-1.5 shadow-lg shadow-indigo-600/30 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>저장 및 음원 추출 매칭</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
