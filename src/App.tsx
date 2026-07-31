/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Youtube, Music, Sparkles, Download, Layers, Sliders, Play, Settings, RotateCcw, Cpu, Cookie, HelpCircle, Check, BookOpen } from 'lucide-react';
import { PlaylistProject } from './types';
import { INITIAL_PLAYLIST_PROJECT } from './lib/presetData';
import { CanvasStudio } from './components/CanvasStudio';
import { TrackListManager } from './components/TrackListManager';
import { StyleControls } from './components/StyleControls';
import { ExportModal } from './components/ExportModal';
import { LocalSetupModal, CookieModal, UsageGuideModal } from './components/HeaderGuidesModal';

export default function App() {
  const [project, setProject] = useState<PlaylistProject>(INITIAL_PLAYLIST_PROJECT);
  const [activeTrackIndex, setActiveTrackIndex] = useState<number>(0);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);

  // Header Guides Modals State
  const [isLocalSetupOpen, setIsLocalSetupOpen] = useState<boolean>(false);
  const [isCookieModalOpen, setIsCookieModalOpen] = useState<boolean>(false);
  const [isUsageGuideOpen, setIsUsageGuideOpen] = useState<boolean>(false);

  // Cookie Status State for Header Badge
  const [hasCookies, setHasCookies] = useState<boolean>(false);

  const checkCookieStatus = async () => {
    try {
      const res = await fetch('/api/youtube/cookies');
      const data = await res.json();
      setHasCookies(Boolean(data?.hasCookies));
    } catch (err) {
      console.warn('Failed to fetch cookie status:', err);
    }
  };

  useEffect(() => {
    checkCookieStatus();
  }, [isCookieModalOpen]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-zinc-900/90 backdrop-blur-md border-b border-zinc-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Title & Branding */}
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl text-white shadow-lg shadow-indigo-500/20">
            <Youtube className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              유튜브 플레이리스트 영상 자동화 제작기
            </h1>
          </div>
        </div>

        {/* Header Guide Links & Actions */}
        <div className="flex items-center flex-wrap gap-2">
          {/* 1. 설치 방법 (Local Setup Guide) */}
          <button
            onClick={() => setIsLocalSetupOpen(true)}
            className="px-3 py-2 bg-indigo-950/60 hover:bg-indigo-900/80 text-indigo-300 font-semibold text-xs rounded-xl flex items-center gap-1.5 transition border border-indigo-500/30 shadow-sm cursor-pointer"
            title="내 컴퓨터에 yt-dlp & FFmpeg 로컬 설치 가이드"
          >
            <Cpu className="w-3.5 h-3.5 text-indigo-400" />
            <span>설치 방법</span>
          </button>

          {/* 2. 쿠키 연동법 & 쿠키 연동 여부 배지 */}
          <button
            onClick={() => setIsCookieModalOpen(true)}
            className={`px-3 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition border cursor-pointer ${
              hasCookies
                ? 'bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-300 border-emerald-500/40'
                : 'bg-amber-950/50 hover:bg-amber-900/60 text-amber-300 border-amber-500/40 animate-pulse'
            }`}
            title="유튜브 로그인 쿠키(cookies.txt) 연동 설정 및 상태"
          >
            <Cookie className="w-3.5 h-3.5" />
            <span>쿠키 연동</span>
            {hasCookies ? (
              <span className="px-1.5 py-0.5 text-[10px] bg-emerald-500/20 text-emerald-300 rounded font-bold flex items-center gap-0.5">
                <Check className="w-3 h-3" /> 연동됨
              </span>
            ) : (
              <span className="px-1.5 py-0.5 text-[10px] bg-amber-500/20 text-amber-300 rounded font-bold">
                미연결
              </span>
            )}
          </button>

          {/* 3. 사용 방법 (User Manual) */}
          <button
            onClick={() => setIsUsageGuideOpen(true)}
            className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-xs rounded-xl flex items-center gap-1.5 transition border border-zinc-700/80 cursor-pointer"
            title="플레이리스트 영상 제작 전체 사용 매뉴얼"
          >
            <BookOpen className="w-3.5 h-3.5 text-purple-400" />
            <span>사용 방법</span>
          </button>

          <div className="h-4 w-px bg-zinc-800 mx-1 hidden sm:block" />

          {/* Reset & Export Actions */}
          <button
            onClick={() => {
              if (confirm('프로젝트 전체 설정을 초기화하시겠습니까?')) {
                setProject(INITIAL_PLAYLIST_PROJECT);
                setActiveTrackIndex(0);
              }
            }}
            className="px-3 py-2 bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 font-medium text-xs rounded-xl flex items-center gap-1.5 transition border border-zinc-800"
            title="프로젝트 전체 초기화"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">초기화</span>
          </button>

          <button
            onClick={() => setIsExportOpen(true)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>영상 & 오디오 추출</span>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (Canvas Preview Studio - Sticky Top for PC & Mobile) */}
        <div className="lg:col-span-7 flex flex-col gap-6 sticky top-[68px] z-30 self-start">
          <CanvasStudio
            project={project}
            onUpdateProject={setProject}
            activeTrackIndex={activeTrackIndex}
            setActiveTrackIndex={setActiveTrackIndex}
          />
        </div>

        {/* Right Column (Controls & Tracklist Manager) */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {/* Style Controls */}
          <StyleControls project={project} onUpdateProject={setProject} />

          {/* Track List Manager */}
          <TrackListManager
            project={project}
            onUpdateProject={setProject}
            activeTrackIndex={activeTrackIndex}
            setActiveTrackIndex={setActiveTrackIndex}
            onOpenLocalSetup={() => setIsLocalSetupOpen(true)}
            onOpenCookieModal={() => setIsCookieModalOpen(true)}
          />
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-800/80 bg-zinc-950 py-4 text-center text-xs text-zinc-500">
        Powered by Web Audio Engine & Audio Waveform Engine
      </footer>

      {/* Export Modal */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        project={project}
      />

      {/* Header Guides Modals */}
      <LocalSetupModal
        isOpen={isLocalSetupOpen}
        onClose={() => setIsLocalSetupOpen(false)}
        onOpenCookieModal={() => setIsCookieModalOpen(true)}
      />

      <CookieModal
        isOpen={isCookieModalOpen}
        onClose={() => setIsCookieModalOpen(false)}
      />

      <UsageGuideModal
        isOpen={isUsageGuideOpen}
        onClose={() => setIsUsageGuideOpen(false)}
        onOpenLocalSetup={() => {
          setIsUsageGuideOpen(false);
          setIsLocalSetupOpen(true);
        }}
      />
    </div>
  );
}

