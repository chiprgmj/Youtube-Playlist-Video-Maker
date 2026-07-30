import React, { useState, useEffect, useRef } from 'react';
import { Type, Activity, Image as ImageIcon, Sparkles, Sliders, Palette, Layout, ShieldAlert, Loader2, Search, RefreshCw, Move, Gauge, Eye, Tv, Film, Droplets, Layers, AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import { PlaylistProject, FontOption, VisualizerStyle, VisualizerColorTheme, DisplayFormat, BackgroundEffectType } from '../types';
import { PRESET_BACKGROUNDS } from '../lib/presetData';

interface StyleControlsProps {
  project: PlaylistProject;
  onUpdateProject: (updated: PlaylistProject) => void;
}

export const StyleControls: React.FC<StyleControlsProps> = ({ project, onUpdateProject }) => {
  const [activeTab, setActiveTab] = useState<'text' | 'waveform' | 'bg' | 'extra'>('text');

  // Unsplash Image Search & Preset State
  const [unsplashQuery, setUnsplashQuery] = useState<string>('');
  const [unsplashPage, setUnsplashPage] = useState<number>(1);
  const [isSearchingUnsplash, setIsSearchingUnsplash] = useState<boolean>(false);
  const [customPresets, setCustomPresets] = useState<Array<{ id: string; name: string; url: string; tag: string }>>(PRESET_BACKGROUNDS);
  const lastQueryRef = useRef<string>('');

  // Search or Refresh Unsplash Royalty-Free Images with Seed & Page Auto-increment
  const handleSearchUnsplash = async (queryText?: string, isRefresh: boolean = false) => {
    const query = (queryText !== undefined ? queryText : unsplashQuery).trim();
    let nextPage = unsplashPage;

    if (isRefresh) {
      nextPage = unsplashPage + 1;
    } else if (query === lastQueryRef.current) {
      // Same query clicked again -> fetch next page / fresh batch!
      nextPage = unsplashPage + 1;
    } else {
      // New search query -> reset page to 1
      nextPage = 1;
      lastQueryRef.current = query;
    }

    setUnsplashPage(nextPage);
    setIsSearchingUnsplash(true);

    try {
      const freshSeed = Date.now() + Math.floor(Math.random() * 1000000);
      const res = await fetch(`/api/images/search?query=${encodeURIComponent(query || 'music playlist aesthetic')}&page=${nextPage}&seed=${freshSeed}&t=${freshSeed}`);
      if (res.ok) {
        const data = await res.json();
        if (data.results && data.results.length > 0) {
          setCustomPresets(data.results);
        }
      }
    } catch {
      // Fallback
      const sig = Math.floor(Math.random() * 9000) + 1000;
      setCustomPresets(
        PRESET_BACKGROUNDS.map((bg, idx) => ({
          ...bg,
          id: `${bg.id}-${sig}-${idx}`,
          url: `${bg.url}&sig=${sig + idx}`,
        }))
      );
    } finally {
      setIsSearchingUnsplash(false);
    }
  };

  const fontOptions: FontOption[] = [
    'Noto Sans KR',
    'Black Han Sans',
    'Gowun Batang',
    'Inter',
    'Playfair Display',
    'Montserrat',
    'Outfit',
    'Syne',
    'JetBrains Mono',
  ];

  const visualizerStyles: Array<{ id: VisualizerStyle; label: string }> = [
    { id: 'bars', label: '바 그래프 (Equalizer Bars)' },
    { id: 'line', label: '연속 주파수 선 (Wave Line)' },
    { id: 'glowLine', label: '네온 글로우 파형 (Glow Wave)' },
    { id: 'circle', label: '원형 스펙트럼 (Circular Wave)' },
  ];

  const colorThemes: Array<{ id: VisualizerColorTheme; label: string; color: string }> = [
    { id: 'indigo', label: '인디고 블루', color: '#818cf8' },
    { id: 'cyberpunk', label: '사이버펑크 퍼플', color: '#c084fc' },
    { id: 'sunset', label: '선셋 오렌지', color: '#fb923c' },
    { id: 'emerald', label: '에메랄드 그린', color: '#34d399' },
    { id: 'neon', label: '네온 시안', color: '#22d3ee' },
    { id: 'white', label: '화이트 미니멀', color: '#ffffff' },
    { id: 'gold', label: '골드 럭셔리', color: '#fbbf24' },
  ];

  // Handle custom image file upload
  const handleBgFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        onUpdateProject({
          ...project,
          background: {
            ...project.background,
            imageUrl: event.target.result as string,
          },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex flex-col gap-4 bg-zinc-900 border border-zinc-800 rounded-2xl p-5 shadow-xl">
      {/* Navigation Tabs */}
      <div className="flex items-center justify-between border-b border-zinc-800 pb-3 overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          <button
            onClick={() => setActiveTab('text')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'text'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'bg-zinc-800/60 text-zinc-400 hover:text-white hover:bg-zinc-800'
            }`}
          >
            <Type className="w-4 h-4" />
            <span>곡 정보 폰트 & 스타일</span>
          </button>

          <button
            onClick={() => setActiveTab('waveform')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'waveform'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'bg-zinc-800/60 text-zinc-400 hover:text-white hover:bg-zinc-800'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>음악 파형 (Waveform)</span>
          </button>

          <button
            onClick={() => setActiveTab('bg')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'bg'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'bg-zinc-800/60 text-zinc-400 hover:text-white hover:bg-zinc-800'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>배경 커버 & AI 아트</span>
          </button>

          <button
            onClick={() => setActiveTab('extra')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'extra'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'bg-zinc-800/60 text-zinc-400 hover:text-white hover:bg-zinc-800'
            }`}
          >
            <Layout className="w-4 h-4" />
            <span>진행바 & 워터마크</span>
          </button>
        </div>
      </div>

      {/* TAB 1: Typography Controls */}
      {activeTab === 'text' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Font Family */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-zinc-300">폰트 서체 (Font Family)</label>
              <select
                value={project.typography.fontFamily}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    typography: { ...project.typography, fontFamily: e.target.value as FontOption },
                  })
                }
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                {fontOptions.map((f) => (
                  <option key={f} value={f} style={{ fontFamily: f }}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            {/* Display Layout Format */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-zinc-300">표시 레이아웃 방식</label>
              <select
                value={project.typography.displayFormat}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    typography: { ...project.typography, displayFormat: e.target.value as DisplayFormat },
                  })
                }
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="stacked">제목 + 가수 상하 줄바꿈 (Stacked)</option>
                <option value="title_artist">Title - Artist (한 줄)</option>
                <option value="numbered">01. Title — Artist (트랙 번호 포함)</option>
                <option value="korean_classic">Title / Artist (클래식 슬래시)</option>
                <option value="title_only">Title Only (제목만)</option>
              </select>
            </div>
          </div>

          {/* Text Alignment & Opacity Control Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Alignment Selector */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-zinc-300">텍스트 정렬 방식 (Alignment)</label>
              <div className="flex items-center gap-1.5 bg-zinc-950 p-1 border border-zinc-800 rounded-xl">
                {[
                  { align: 'left', icon: AlignLeft, label: '왼쪽 정렬' },
                  { align: 'center', icon: AlignCenter, label: '중앙 정렬' },
                  { align: 'right', icon: AlignRight, label: '오른쪽 정렬' },
                ].map(({ align, icon: Icon, label }) => (
                  <button
                    key={align}
                    type="button"
                    onClick={() =>
                      onUpdateProject({
                        ...project,
                        typography: { ...project.typography, textAlign: align as any },
                      })
                    }
                    className={`flex-1 py-1.5 flex items-center justify-center gap-1 text-xs rounded-lg font-medium transition ${
                      project.typography.textAlign === align
                        ? 'bg-indigo-600 text-white shadow'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                    }`}
                    title={label}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                ))}
              </div>
            </div>

            {/* Typography Opacity Slider */}
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs text-zinc-300">
                <span className="font-semibold">텍스트 불투명도 (Opacity)</span>
                <span className="font-mono text-indigo-400">{Math.round((project.typography.opacity ?? 1.0) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={project.typography.opacity ?? 1.0}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    typography: { ...project.typography, opacity: parseFloat(e.target.value) },
                  })
                }
                className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-500 mt-1"
              />
            </div>
          </div>

          {/* Font Size Slider */}
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs text-zinc-300">
              <span className="font-semibold">폰트 크기 (Font Size)</span>
              <span className="font-mono text-indigo-400">{project.typography.fontSize}px</span>
            </div>
            <input
              type="range"
              min={18}
              max={100}
              value={project.typography.fontSize}
              onChange={(e) =>
                onUpdateProject({
                  ...project,
                  typography: { ...project.typography, fontSize: parseInt(e.target.value) },
                })
              }
              className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
          </div>

          {/* Colors */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">제목 색상</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={project.typography.textColor}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      typography: { ...project.typography, textColor: e.target.value },
                    })
                  }
                  className="w-8 h-8 rounded-lg border-0 cursor-pointer bg-transparent"
                />
                <span className="text-xs font-mono text-zinc-300">{project.typography.textColor}</span>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">가수 색상</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={project.typography.artistColor}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      typography: { ...project.typography, artistColor: e.target.value },
                    })
                  }
                  className="w-8 h-8 rounded-lg border-0 cursor-pointer bg-transparent"
                />
                <span className="text-xs font-mono text-zinc-300">{project.typography.artistColor}</span>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-zinc-400">그림자 퍼짐</label>
              <input
                type="number"
                min={0}
                max={50}
                value={project.typography.shadowBlur}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    typography: { ...project.typography, shadowBlur: parseInt(e.target.value) || 0 },
                  })
                }
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
              />
            </div>
          </div>

          {/* Position Sliders */}
          <div className="p-3 bg-zinc-950/60 rounded-xl border border-zinc-800/80 flex flex-col gap-2">
            <p className="text-xs font-semibold text-zinc-300">텍스트 위치 좌표</p>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">X (가로): {project.typography.position.x}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={project.typography.position.x}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      typography: {
                        ...project.typography,
                        position: { ...project.typography.position, x: parseInt(e.target.value) },
                      },
                    })
                  }
                  className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">Y (세로): {project.typography.position.y}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={project.typography.position.y}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      typography: {
                        ...project.typography,
                        position: { ...project.typography.position, y: parseInt(e.target.value) },
                      },
                    })
                  }
                  className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Audio Waveform Visualizer */}
      {activeTab === 'waveform' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between p-3.5 bg-zinc-950 rounded-xl border border-zinc-800">
            <div>
              <p className="text-xs font-bold text-white">파형 표시</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={project.waveform.enabled}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    waveform: { ...project.waveform, enabled: e.target.checked },
                  })
                }
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>

          {project.waveform.enabled && (
            <>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-300">파형 스타일</label>
                <div className="grid grid-cols-2 gap-2">
                  {visualizerStyles.map((s) => (
                    <button
                      key={s.id}
                      onClick={() =>
                        onUpdateProject({
                          ...project,
                          waveform: { ...project.waveform, style: s.id },
                        })
                      }
                      className={`p-2.5 rounded-xl border text-xs font-semibold transition text-left ${
                        project.waveform.style === s.id
                          ? 'bg-indigo-950/60 border-indigo-500 text-indigo-200'
                          : 'bg-zinc-950/40 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-300">파형 컬러 테마</label>
                <div className="flex flex-wrap gap-2">
                  {colorThemes.map((c) => (
                    <button
                      key={c.id}
                      onClick={() =>
                        onUpdateProject({
                          ...project,
                          waveform: { ...project.waveform, colorTheme: c.id },
                        })
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-2 transition ${
                        project.waveform.colorTheme === c.id
                          ? 'bg-zinc-800 border-indigo-500 text-white'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                      <span>{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-300 font-semibold">파형 밀도 (바 개수): {project.waveform.barCount}</span>
                  <input
                    type="range"
                    min={16}
                    max={80}
                    value={project.waveform.barCount}
                    onChange={(e) =>
                      onUpdateProject({
                        ...project,
                        waveform: { ...project.waveform, barCount: parseInt(e.target.value) },
                      })
                    }
                    className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-300 font-semibold">반응 민감도: {project.waveform.sensitivity}x</span>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={project.waveform.sensitivity}
                    onChange={(e) =>
                      onUpdateProject({
                        ...project,
                        waveform: { ...project.waveform, sensitivity: parseFloat(e.target.value) },
                      })
                    }
                    className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-300 font-semibold">파형 불투명도: {Math.round((project.waveform.opacity ?? 1.0) * 100)}%</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={project.waveform.opacity ?? 1.0}
                    onChange={(e) =>
                      onUpdateProject({
                        ...project,
                        waveform: { ...project.waveform, opacity: parseFloat(e.target.value) },
                      })
                    }
                    className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                  />
                </div>
              </div>

              <div className="p-3 bg-zinc-950/60 rounded-xl border border-zinc-800/80 flex flex-col gap-2">
                <p className="text-xs font-semibold text-zinc-300">파형 크기 & 위치 좌표 (캔버스 마우스 드래그 조절 가능)</p>
                <div className="grid grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-400">가로 폭 (Width): {project.waveform.size.width}%</span>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={project.waveform.size.width}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          waveform: {
                            ...project.waveform,
                            size: { ...project.waveform.size, width: parseInt(e.target.value) },
                          },
                        })
                      }
                      className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-400">세로 높이 (Height): {project.waveform.size.height}%</span>
                    <input
                      type="range"
                      min={5}
                      max={80}
                      value={project.waveform.size.height}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          waveform: {
                            ...project.waveform,
                            size: { ...project.waveform.size, height: parseInt(e.target.value) },
                          },
                        })
                      }
                      className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-1">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-400">위치 X: {project.waveform.position.x}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={project.waveform.position.x}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          waveform: {
                            ...project.waveform,
                            position: { ...project.waveform.position, x: parseInt(e.target.value) },
                          },
                        })
                      }
                      className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-400">위치 Y: {project.waveform.position.y}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={project.waveform.position.y}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          waveform: {
                            ...project.waveform,
                            position: { ...project.waveform.position, y: parseInt(e.target.value) },
                          },
                        })
                      }
                      className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: Background Cover & Motion & Unsplash Search */}
      {activeTab === 'bg' && (
        <div className="flex flex-col gap-5">
          {/* Unsplash Search & Preset Background Selection */}
          <div className="flex flex-col gap-2.5 p-3.5 bg-zinc-950 rounded-xl border border-zinc-800">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-indigo-400" />
                <span>Unsplash 상업적 무료 고화질 이미지 검색 & 새로고침</span>
              </label>
              <button
                onClick={() => handleSearchUnsplash(undefined, true)}
                disabled={isSearchingUnsplash}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-semibold rounded-lg flex items-center gap-1 transition"
              >
                <RefreshCw className={`w-3 h-3 ${isSearchingUnsplash ? 'animate-spin' : ''}`} />
                <span>랜덤 추천 / 새로고침</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="키워드 입력 (예: japan tokyo, kpop, acoustic, cyberpunk, sunset, vinyl)"
                value={unsplashQuery}
                onChange={(e) => setUnsplashQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearchUnsplash(undefined, false)}
                className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                onClick={() => handleSearchUnsplash(undefined, false)}
                disabled={isSearchingUnsplash}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl flex items-center gap-1 transition shrink-0"
              >
                {isSearchingUnsplash ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>검색</span>
              </button>
            </div>

            {/* Keyword Quick Badges */}
            <div className="flex flex-wrap gap-1.5">
              {['Japan Tokyo', 'K-Pop Vibe', 'Acoustic Guitar', 'Cyberpunk', 'Sunset Beach', 'Vintage Vinyl'].map((tag) => (
                <button
                  key={tag}
                  onClick={() => {
                    setUnsplashQuery(tag);
                    handleSearchUnsplash(tag, false);
                  }}
                  className="px-2 py-0.5 text-[10px] bg-zinc-900 hover:bg-indigo-950/60 hover:text-indigo-300 text-zinc-400 border border-zinc-800 rounded-md transition"
                >
                  #{tag}
                </button>
              ))}
            </div>

            {/* Presets Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1">
              {customPresets.map((bg) => (
                <div
                  key={bg.id}
                  onClick={() =>
                    onUpdateProject({
                      ...project,
                      background: { ...project.background, imageUrl: bg.url },
                    })
                  }
                  className={`relative aspect-video rounded-xl overflow-hidden border cursor-pointer group transition ${
                    project.background.imageUrl === bg.url
                      ? 'border-indigo-500 ring-2 ring-indigo-500/50'
                      : 'border-zinc-800 hover:border-zinc-600'
                  }`}
                >
                  <img src={bg.url} alt={bg.name} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent p-2 flex flex-col justify-end">
                    <span className="text-[10px] font-semibold text-white truncate">{bg.name}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Dynamic Background Motion / Animation Control */}
          <div className="p-3.5 bg-zinc-950 rounded-xl border border-zinc-800 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Move className="w-3.5 h-3.5 text-indigo-400" />
                  <span>배경 커버 모션 / 동적 효과 (Visual Motion)</span>
                </p>
                <p className="text-[11px] text-zinc-400">숨쉬기 펄스 효과 및 은은한 좌우 패닝 모션</p>
              </div>

              {/* Toggle switch for motion effect */}
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={(project.background.backgroundEffect ?? 'pulse_breathe') !== 'none'}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      background: {
                        ...project.background,
                        backgroundEffect: e.target.checked ? 'pulse_breathe' : 'none',
                        breathingAnimation: e.target.checked,
                      },
                    })
                  }
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>

            {(project.background.backgroundEffect ?? 'pulse_breathe') !== 'none' && (
              <div className="flex flex-col gap-3 pt-2 border-t border-zinc-800/80">
                {/* Effect Mode selector */}
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'pulse_breathe', label: '🫁 숨쉬기 (Breathing)' },
                    { id: 'pan_left_right', label: '↔️ 좌우 이동 (Slow Pan)' },
                  ].map((eff) => (
                    <button
                      key={eff.id}
                      onClick={() =>
                        onUpdateProject({
                          ...project,
                          background: {
                            ...project.background,
                            backgroundEffect: eff.id as BackgroundEffectType,
                            breathingAnimation: true,
                          },
                        })
                      }
                      className={`p-2 rounded-xl text-[11px] font-semibold border transition ${
                        project.background.backgroundEffect === eff.id
                          ? 'bg-indigo-950/80 border-indigo-500 text-indigo-200'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {eff.label}
                    </button>
                  ))}
                </div>

                {/* Fine tuning sliders: Speed & Intensity */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-300 font-semibold flex items-center justify-between">
                      <span>효과 속도 (Speed)</span>
                      <span className="font-mono text-indigo-400">{(project.background.effectSpeed ?? 1.0).toFixed(1)}x</span>
                    </span>
                    <input
                      type="range"
                      min={0.2}
                      max={2.0}
                      step={0.1}
                      value={project.background.effectSpeed ?? 1.0}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          background: { ...project.background, effectSpeed: parseFloat(e.target.value) },
                        })
                      }
                      className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-300 font-semibold flex items-center justify-between">
                      <span>효과 강도 (Intensity)</span>
                      <span className="font-mono text-indigo-400">{Math.round((project.background.effectIntensity ?? 0.05) * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0.01}
                      max={0.12}
                      step={0.01}
                      value={project.background.effectIntensity ?? 0.05}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          background: { ...project.background, effectIntensity: parseFloat(e.target.value) },
                        })
                      }
                      className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Custom File Upload */}
          <div className="flex items-center justify-between p-3 bg-zinc-950 rounded-xl border border-zinc-800">
            <span className="text-xs text-zinc-300 font-semibold">내 컴퓨터의 이미지 파일 업로드</span>
            <label className="px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-lg cursor-pointer transition border border-zinc-700">
              이미지 파일 선택
              <input type="file" accept="image/*" onChange={handleBgFileUpload} className="hidden" />
            </label>
          </div>

          {/* Image Blur & Overlay Darkening */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-zinc-300 font-semibold">블러 (Blur): {project.background.blur}px</span>
              <input
                type="range"
                min={0}
                max={10}
                value={project.background.blur}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    background: { ...project.background, blur: parseInt(e.target.value) },
                  })
                }
                className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-xs text-zinc-300 font-semibold">
                어둡게 (Overlay): {Math.round(project.background.overlayOpacity * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={0.8}
                step={0.05}
                value={project.background.overlayOpacity}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    background: { ...project.background, overlayOpacity: parseFloat(e.target.value) },
                  })
                }
                className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
              />
            </div>
          </div>

          {/* Particle Effects & Direction Control */}
          <div className="flex flex-col gap-2.5 p-3 bg-zinc-950 rounded-xl border border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-300 font-semibold">공기 입자 파티클 효과</span>
              <select
                value={project.background.particleEffect}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    background: { ...project.background, particleEffect: e.target.value as any },
                  })
                }
                className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
              >
                <option value="none">없음 (None)</option>
                <option value="dust">✨ 은은한 감성 보케 먼지 (Soft Bokeh)</option>
                <option value="stars">⭐ 아련한 미세 별빛 (Pinpoint Stars)</option>
                <option value="rain">🌧️ 감성 빗줄기 (Cinematic Rain)</option>
                <option value="snow">❄️ 포근한 눈송이 (Gentle Snowfall)</option>
                <option value="petals">🌸 흩날리는 벚꽃잎 (Cherry Petals)</option>
                <option value="audio_dust">🎵 음악 반응형 파티클 (Audio Reactive)</option>
              </select>
            </div>

            {project.background.particleEffect !== 'none' && (
              <div className="flex flex-col gap-2.5 pt-2 border-t border-zinc-800/80">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">파티클 이동 방향</span>
                  <select
                    value={project.background.particleDirection || 'up'}
                    onChange={(e) =>
                      onUpdateProject({
                        ...project,
                        background: { ...project.background, particleDirection: e.target.value as any },
                      })
                    }
                    className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-indigo-300 font-medium"
                  >
                    <option value="up">⬆️ 위로 상승 (Upward)</option>
                    <option value="down">⬇️ 아래로 낙하 (Downward)</option>
                    <option value="left">⬅️ 왼쪽으로 이동 (Leftward)</option>
                    <option value="right">➡️ 오른쪽으로 이동 (Rightward)</option>
                    <option value="diagonal_down">↘️ 대각선 아래 (Diagonal Down)</option>
                    <option value="diagonal_up">↗️ 대각선 위 (Diagonal Up)</option>
                    <option value="float_random">🌌 무중력 몽환 부유 (Float Drift)</option>
                  </select>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <span className="text-xs text-zinc-400 w-28">파티클 불투명도</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={project.background.particleOpacity ?? 1.0}
                    onChange={(e) =>
                      onUpdateProject({
                        ...project,
                        background: { ...project.background, particleOpacity: parseFloat(e.target.value) },
                      })
                    }
                    className="flex-1 h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                  />
                  <span className="text-xs font-mono text-indigo-400 w-10 text-right">
                    {Math.round((project.background.particleOpacity ?? 1.0) * 100)}%
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Advanced Cinematic Overlays: VHS Glitch, Vignette Grain, Glass Droplets */}
          <div className="p-3.5 bg-zinc-950 rounded-xl border border-zinc-800 flex flex-col gap-3.5">
            <div>
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                <span>시네마틱 배경 오버레이 & 특수 효과 (Cinematic Overlays)</span>
              </p>
              <p className="text-[11px] text-zinc-400">VHS 노이즈, 비네팅, 필름 그레인 및 입체 물방울 모션 효과</p>
            </div>

            <div className="flex flex-col gap-3 pt-1 border-t border-zinc-800">
              {/* 1. VHS & Glitch */}
              <div className="flex flex-col gap-1.5 p-2.5 bg-zinc-900/80 rounded-lg border border-zinc-800/80">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <Tv className="w-3.5 h-3.5 text-amber-400" />
                    <span>📼 글리치 & VHS 테이프 노이즈 (Retro VHS / Glitch)</span>
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!project.background.vhsGlitch}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          background: {
                            ...project.background,
                            vhsGlitch: e.target.checked,
                          },
                        })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>
                {project.background.vhsGlitch && (
                  <div className="flex flex-col gap-2 pt-1 border-t border-zinc-800/60 mt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-zinc-300 font-semibold">
                        📼 PLAY 00:00:00 타임코드 OSD 오버레이 표시
                      </span>
                      <input
                        type="checkbox"
                        checked={project.background.showVhsOsd !== false}
                        onChange={(e) =>
                          onUpdateProject({
                            ...project,
                            background: {
                              ...project.background,
                              showVhsOsd: e.target.checked,
                            },
                          })
                        }
                        className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-zinc-400 font-mono w-16">강도: {Math.round((project.background.vhsGlitchIntensity ?? 0.5) * 100)}%</span>
                      <input
                        type="range"
                        min={0.1}
                        max={1.0}
                        step={0.05}
                        value={project.background.vhsGlitchIntensity ?? 0.5}
                        onChange={(e) =>
                          onUpdateProject({
                            ...project,
                            background: { ...project.background, vhsGlitchIntensity: parseFloat(e.target.value) },
                          })
                        }
                        className="flex-1 h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Vignette & Film Grain */}
              <div className="flex flex-col gap-1.5 p-2.5 bg-zinc-900/80 rounded-lg border border-zinc-800/80">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-purple-400" />
                    <span>🎞️ 비네팅 & 필름 그레인 (Vignette & Film Grain)</span>
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!project.background.vignetteGrain}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          background: {
                            ...project.background,
                            vignetteGrain: e.target.checked,
                          },
                        })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>
                {project.background.vignetteGrain && (
                  <div className="flex items-center gap-3 pt-1">
                    <span className="text-[11px] text-zinc-400 font-mono w-16">강도: {Math.round((project.background.vignetteGrainIntensity ?? 0.5) * 100)}%</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={project.background.vignetteGrainIntensity ?? 0.5}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          background: { ...project.background, vignetteGrainIntensity: parseFloat(e.target.value) },
                        })
                      }
                      className="flex-1 h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>
                )}
              </div>

              {/* 3. Glass Frosting & Water Droplets */}
              <div className="flex flex-col gap-1.5 p-2.5 bg-zinc-900/80 rounded-lg border border-zinc-800/80">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-cyan-400" />
                    <span>🧊 유리의 물방울 모션 (Glass Frosting & Water Droplets)</span>
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!project.background.glassDroplets}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          background: {
                            ...project.background,
                            glassDroplets: e.target.checked,
                          },
                        })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>
                {project.background.glassDroplets && (
                  <div className="flex items-center gap-3 pt-1">
                    <span className="text-[11px] text-zinc-400 font-mono w-16">강도: {Math.round((project.background.glassDropletsIntensity ?? 0.5) * 100)}%</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={project.background.glassDropletsIntensity ?? 0.5}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          background: { ...project.background, glassDropletsIntensity: parseFloat(e.target.value) },
                        })
                      }
                      className="flex-1 h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Progress Bar & Watermark Customization */}
      {activeTab === 'extra' && (
        <div className="flex flex-col gap-4">
          {/* Progress Bar Toggle & Settings */}
          <div className="p-3.5 bg-zinc-950 rounded-xl border border-zinc-800 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white">오디오 재생 진행바 (Progress Bar) 표시</p>
                <p className="text-[11px] text-zinc-400">영상 전체 진행률을 나타내는 하단 진행선</p>
              </div>
              <input
                type="checkbox"
                checked={project.progressBar.enabled}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    progressBar: { ...project.progressBar, enabled: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-indigo-600 rounded"
              />
            </div>

            {project.progressBar.enabled && (
              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-zinc-800/80">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-zinc-400">진행바 색상</label>
                  <input
                    type="color"
                    value={project.progressBar.color}
                    onChange={(e) =>
                      onUpdateProject({
                        ...project,
                        progressBar: { ...project.progressBar, color: e.target.value },
                      })
                    }
                    className="w-8 h-8 rounded border-0 cursor-pointer bg-transparent"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-zinc-400">진행바 높이 (px)</label>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={project.progressBar.height}
                    onChange={(e) =>
                      onUpdateProject({
                        ...project,
                        progressBar: { ...project.progressBar, height: parseInt(e.target.value) || 4 },
                      })
                    }
                    className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs text-white"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400 font-semibold justify-between flex">
                    <span>불투명도</span>
                    <span className="font-mono text-indigo-400">{Math.round((project.progressBar.opacity ?? 1.0) * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={project.progressBar.opacity ?? 1.0}
                    onChange={(e) =>
                      onUpdateProject({
                        ...project,
                        progressBar: { ...project.progressBar, opacity: parseFloat(e.target.value) },
                      })
                    }
                    className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500 mt-1"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Watermark / Channel Branding Customizer */}
          <div className="p-3.5 bg-zinc-950 rounded-xl border border-zinc-800 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white">채널 로고 / 워터마크 텍스트 커스텀</p>
                <p className="text-[11px] text-zinc-400">글자 크기, 색상, 투명도, 위치를 자유롭게 조절</p>
              </div>
              <input
                type="checkbox"
                checked={project.watermark.enabled}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    watermark: { ...project.watermark, enabled: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-indigo-600 rounded"
              />
            </div>

            {project.watermark.enabled && (
              <div className="flex flex-col gap-3.5 pt-2 border-t border-zinc-800/80">
                {/* Text input & Alignment */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-zinc-400">워터마크 문구 입력</label>
                    <input
                      type="text"
                      value={project.watermark.text}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          watermark: { ...project.watermark, text: e.target.value },
                        })
                      }
                      placeholder="예: 🎧 RELAXING LOFI 24/7"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-zinc-400">정렬 방식</label>
                    <div className="flex items-center gap-1 bg-zinc-900 p-1 border border-zinc-800 rounded-lg h-[34px]">
                      {[
                        { align: 'left', icon: AlignLeft, label: '왼쪽 정렬' },
                        { align: 'center', icon: AlignCenter, label: '중앙 정렬' },
                        { align: 'right', icon: AlignRight, label: '오른쪽 정렬' },
                      ].map(({ align, icon: Icon, label }) => (
                        <button
                          key={align}
                          type="button"
                          onClick={() =>
                            onUpdateProject({
                              ...project,
                              watermark: { ...project.watermark, textAlign: align as any },
                            })
                          }
                          className={`flex-1 h-full flex items-center justify-center text-xs rounded transition ${
                            (project.watermark.textAlign || 'left') === align
                              ? 'bg-indigo-600 text-white shadow'
                              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
                          }`}
                          title={label}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Font Size & Opacity */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-300 font-semibold justify-between flex">
                      <span>글자 크기 (Font Size)</span>
                      <span className="font-mono text-indigo-400">{project.watermark.fontSize}px</span>
                    </span>
                    <input
                      type="range"
                      min={12}
                      max={60}
                      value={project.watermark.fontSize}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          watermark: { ...project.watermark, fontSize: parseInt(e.target.value) },
                        })
                      }
                      className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-300 font-semibold justify-between flex">
                      <span>투명도 (Opacity)</span>
                      <span className="font-mono text-indigo-400">{Math.round((project.watermark.opacity ?? 0.85) * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={project.watermark.opacity ?? 0.85}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          watermark: { ...project.watermark, opacity: parseFloat(e.target.value) },
                        })
                      }
                      className="h-1.5 bg-zinc-800 rounded-lg accent-indigo-500"
                    />
                  </div>
                </div>

                {/* Text Color & Shadow */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-zinc-400">글자 색상</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={project.watermark.textColor || '#ffffff'}
                        onChange={(e) =>
                          onUpdateProject({
                            ...project,
                            watermark: { ...project.watermark, textColor: e.target.value },
                          })
                        }
                        className="w-8 h-8 rounded border-0 cursor-pointer bg-transparent"
                      />
                      <span className="text-xs font-mono text-zinc-300">{project.watermark.textColor || '#ffffff'}</span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-zinc-400">그림자 퍼짐</label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={project.watermark.shadowBlur ?? 8}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          watermark: { ...project.watermark, shadowBlur: parseInt(e.target.value) || 0 },
                        })
                      }
                      className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-zinc-400">폰트 종류</label>
                    <select
                      value={project.watermark.fontFamily}
                      onChange={(e) =>
                        onUpdateProject({
                          ...project,
                          watermark: { ...project.watermark, fontFamily: e.target.value as FontOption },
                        })
                      }
                      className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5 text-xs text-white"
                    >
                      {fontOptions.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Quick position presets */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-semibold text-zinc-400">빠른 위치 배치</label>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { label: '좌상단', x: 5, y: 5 },
                      { label: '우상단', x: 80, y: 5 },
                      { label: '좌하단', x: 5, y: 90 },
                      { label: '우하단', x: 80, y: 90 },
                    ].map((pos) => (
                      <button
                        key={pos.label}
                        type="button"
                        onClick={() =>
                          onUpdateProject({
                            ...project,
                            watermark: { ...project.watermark, position: { x: pos.x, y: pos.y } },
                          })
                        }
                        className="px-2 py-1 bg-zinc-900 hover:bg-indigo-950/60 border border-zinc-800 text-zinc-300 text-[11px] rounded-lg transition"
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
