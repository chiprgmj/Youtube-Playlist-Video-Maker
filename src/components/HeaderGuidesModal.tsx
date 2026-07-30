import React, { useState, useEffect } from 'react';
import {
  X,
  Terminal,
  Monitor,
  Apple,
  Check,
  Copy,
  Cpu,
  ShieldCheck,
  Download,
  ExternalLink,
  Cookie,
  HelpCircle,
  Play,
  Sparkles,
  Sliders,
  FileText,
  AlertTriangle,
  RefreshCw,
  Key,
  Layers,
  Upload
} from 'lucide-react';

// ==========================================
// 1. 상세 로컬 설치 및 구동 가이드 모달
// ==========================================
interface LocalSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenCookieModal?: () => void;
}

export const LocalSetupModal: React.FC<LocalSetupModalProps> = ({ isOpen, onClose, onOpenCookieModal }) => {
  const [activeTab, setActiveTab] = useState<'mac' | 'windows'>('mac');
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  if (!isOpen) return null;

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const macSteps = [
    {
      step: 'Step 0',
      title: '소스코드 다운로드 및 압축 해제',
      desc: '현재 AI Studio 웹화면 우측 상단 메뉴(또는 Settings)에서 [Export Code] / [Download ZIP]을 클릭하여 프로젝트 소스코드를 다운로드하고 내 맥북에 압축을 풉니다.',
      cmd: 'cd ~/Downloads/프로젝트폴더명',
    },
    {
      step: 'Step 1',
      title: 'Homebrew (맥 패키지 관리자) 설치',
      desc: '맥 터미널(Terminal) 앱을 연 뒤 아래 명령어를 실행합니다. (이미 Homebrew가 설치되어 있으시면 이 단계는 건너뛰셔도 됩니다)',
      cmd: '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"',
    },
    {
      step: 'Step 2',
      title: '핵심 도구 (yt-dlp, ffmpeg, node) 일괄 설치',
      desc: '유튜브 무손실 오디오 수집기(yt-dlp), 미디어나 렌더링 변환 엔진(ffmpeg), 웹서버 구동 환경(node)을 터미널에서 한 번에 설치합니다.',
      cmd: 'brew install yt-dlp ffmpeg node',
    },
    {
      step: 'Step 3',
      title: '유튜브 API 키 설정 (.env 파일 작성)',
      desc: '플레이리스트의 모든 트랙 목록을 빠르게 파싱하기 위해 Google Cloud Console에서 YouTube Data API v3 키를 발급받아 설정합니다. 프로젝트 폴더 내 `.env.example`을 `.env`로 이름 변경 후 작성합니다.',
      cmd: 'cp .env.example .env',
      note: '생성된 .env 파일 안의 YOUTUBE_API_KEY=값 에 본인의 API 키를 입력하세요.',
    },
    {
      step: 'Step 4',
      title: '프로젝트 의존성 패키지 설치',
      desc: '압축을 푼 소스 폴더 경로로 이동한 상태에서 터미널에 아래 명령어를 실행하여 웹 애플리케이션 라이브러리들을 설치합니다.',
      cmd: 'npm install',
    },
    {
      step: 'Step 5',
      title: '로컬 서버 구동 및 웹 접속',
      desc: '아래 명령어로 로컬 개발 서버를 켭니다. 구동 후 브라우저 주소창에 http://localhost:3000 을 입력하고 접속하세요!',
      cmd: 'npm run dev',
    },
    {
      step: 'Step 6',
      title: 'YouTube 쿠키 (cookies.txt) 파일 연동 [차단 방지 필수!]',
      desc: '유튜브의 봇 차단 및 IP 제한을 우회하기 위해 Chrome 확장프로그램(Get cookies.txt LOCALLY)으로 추출한 cookies.txt를 상단 [쿠키 연동] 메뉴에서 업로드하세요.',
      cmd: 'yt-dlp -U',
      note: '주기적으로 yt-dlp -U 명령으로 최신 버전을 유지해주세요.',
    },
  ];

  const windowsSteps = [
    {
      step: 'Step 0',
      title: '소스코드 다운로드 및 압축 해제',
      desc: 'AI Studio 우측 상단 메뉴에서 [Export Code] 또는 [Download ZIP]을 눌러 소스코드를 받아 내 PC [다운로드] 폴더에 압축을 풉니다.',
      cmd: 'cd C:\\Users\\내계정\\Downloads\\프로젝트폴더명',
    },
    {
      step: 'Step 1',
      title: '필수 실행 파일 (yt-dlp.exe, ffmpeg.exe, Node.js) 설치',
      desc: 'Windows에서는 yt-dlp.exe 및 ffmpeg.exe 파일이 필요합니다. [방법 A] PowerShell(관리자 권한)에서 한 줄 명령어 실행, 또는 [방법 B] 공식 GitHub에서 yt-dlp.exe 직접 다운로드 후 C:\\Windows 폴더에 넣으시면 됩니다.',
      cmd: 'winget install yt-dlp.yt-dlp ffmpeg OpenJS.NodeJS',
      note: '수동 설치 시: yt-dlp.exe (https://github.com/yt-dlp/yt-dlp/releases) 파일과 ffmpeg.exe 파일을 다운로드받아 PATH 등록 또는 프로젝트 폴더에 넣어주세요.',
    },
    {
      step: 'Step 2',
      title: '유튜브 API 키 환경변수 설정 (.env)',
      desc: 'Google Cloud Console에서 무료로 발급받은 YouTube Data API v3 키를 사용하려면, 프로젝트 폴더 안의 `.env.example` 파일을 복사하여 `.env` 파일로 만들고 키 값을 적습니다.',
      cmd: 'copy .env.example .env',
      note: '.env 파일 내 YOUTUBE_API_KEY=YOUR_KEY_HERE 형태로 저장합니다.',
    },
    {
      step: 'Step 3',
      title: '명령 프롬프트(CMD)에서 패키지 설치',
      desc: '압축 푼 소스 폴더로 이동하여 탐색기 주소창에 "cmd"를 입력해 검은 창을 연 후 패키지를 설치합니다.',
      cmd: 'npm install',
    },
    {
      step: 'Step 4',
      title: '내 PC 로컬 개발 서버 실행',
      desc: '아래 명령어를 입력하여 로컬 웹 서버를 가동합니다. 웹브라우저 창을 열고 http://localhost:3000 으로 이동하면 바로 시작할 수 있습니다.',
      cmd: 'npm run dev',
    },
    {
      step: 'Step 5',
      title: 'YouTube 쿠키 (cookies.txt) 등록',
      desc: '유튜브 IP 차단(429 Too Many Requests) 없이 100% 안정적으로 음원을 수집하려면 브라우저 쿠키를 추출해 상단 [쿠키 연동] 메뉴에 업로드하세요.',
      cmd: 'yt-dlp -U',
      note: 'yt-dlp가 최신 버전이어야 유튜브 정책 변경에 따른 오류를 예방할 수 있습니다.',
    },
  ];

  const currentSteps = activeTab === 'mac' ? macSteps : windowsSteps;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div
        className="relative w-full max-w-3xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-950/80">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                <span>yt-dlp & FFmpeg 로컬 풀세팅 상세 가이드</span>
                <span className="px-2 py-0.5 text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full font-mono">
                  Recommended
                </span>
              </h3>
              <p className="text-xs text-zinc-400">
                내 PC/Mac 환경에서 유튜브 차단 없이 고음질 오디오를 무손실 추출하는 방법
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-sm text-zinc-300">
          {/* Why Local Notice */}
          <div className="p-4 rounded-xl bg-indigo-950/30 border border-indigo-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-indigo-300">
                <ShieldCheck className="w-4 h-4 text-indigo-400" />
                <span>왜 로컬(내 컴퓨터) 환경 설치를 강력 추천하나요?</span>
              </div>
              {onOpenCookieModal && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenCookieModal();
                  }}
                  className="text-xs text-indigo-300 underline hover:text-white flex items-center gap-1"
                >
                  <Cookie className="w-3.5 h-3.5" />
                  <span>쿠키 설정으로 이동</span>
                </button>
              )}
            </div>
            <p className="text-xs leading-relaxed text-zinc-300">
              공용 클라우드 서버 IP는 유튜브가 음원 자동 다운로드를 자주 차단합니다 (429/Sign in to confirm).
              그러나 이 앱을 <strong>개인 Mac이나 Windows PC의 로컬 환경(localhost)</strong>에 설치하고 실행하면,
              내 컴퓨터의 <code>yt-dlp</code>와 <code>FFmpeg</code>가 직접 구동되어 차단 우회 및 무손실 오디오 추출이 완벽하게 동작합니다.
            </p>
          </div>

          {/* OS Selector Tabs */}
          <div className="flex items-center gap-2 border-b border-zinc-800 pb-3">
            <button
              onClick={() => setActiveTab('mac')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition ${
                activeTab === 'mac'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                  : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Apple className="w-4 h-4" />
              <span>macOS (Mac 전용)</span>
            </button>
            <button
              onClick={() => setActiveTab('windows')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition ${
                activeTab === 'windows'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                  : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Monitor className="w-4 h-4" />
              <span>Windows PC (윈도우 전용)</span>
            </button>
          </div>

          {/* Detailed Steps */}
          <div className="space-y-4">
            {currentSteps.map((s, idx) => (
              <div key={idx} className="p-3.5 bg-zinc-950/60 border border-zinc-800 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded-md">
                      {s.step}
                    </span>
                    <span className="text-xs font-bold text-zinc-100">{s.title}</span>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">{s.desc}</p>
                {s.cmd && (
                  <div className="relative group flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 font-mono text-xs text-indigo-300 overflow-x-auto">
                    <Terminal className="w-3.5 h-3.5 text-zinc-500 mr-2 shrink-0" />
                    <span className="flex-1 select-all">{s.cmd}</span>
                    <button
                      onClick={() => copyToClipboard(s.cmd, idx)}
                      className="ml-2 p-1 text-zinc-400 hover:text-white bg-zinc-800 hover:bg-zinc-700 rounded transition shrink-0"
                      title="명령어 복사"
                    >
                      {copiedIndex === idx ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}
                {s.note && (
                  <p className="text-[11px] text-amber-400/90 font-mono bg-amber-950/20 px-2.5 py-1 rounded border border-amber-500/20">
                    💡 {s.note}
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* API Key Guide Box */}
          <div className="p-4 bg-zinc-950 rounded-xl border border-zinc-800 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
              <Key className="w-4 h-4 text-indigo-400" />
              <span>YouTube Data API v3 키 무료 발급 안내</span>
            </div>
            <ol className="text-[11px] text-zinc-400 space-y-1 list-decimal list-inside leading-relaxed">
              <li>
                <a
                  href="https://console.cloud.google.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-400 underline inline-flex items-center gap-0.5"
                >
                  Google Cloud Console <ExternalLink className="w-3 h-3" />
                </a>에 접속합니다.
              </li>
              <li>새 프로젝트를 작성한 뒤 <strong>[API 및 서비스] &gt; [라이브러리]</strong>에서 <code>YouTube Data API v3</code>을 검색해 활성화합니다.</li>
              <li><strong>[사용자 인증 정보] &gt; [사용자 인증 정보 만들기] &gt; [API 키]</strong>를 클릭하면 완성됩니다.</li>
              <li>발급된 키를 <code>.env</code> 파일의 <code>YOUTUBE_API_KEY=...</code> 항목에 적으시면 됩니다.</li>
            </ol>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-zinc-800 bg-zinc-950 text-xs">
          <span className="text-zinc-500">yt-dlp & FFmpeg Local Build Environment Guide</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl transition"
          >
            확인 및 닫기
          </button>
        </div>
      </div>
    </div>
  );
};


// ==========================================
// 2. 쿠키 연동법 및 연동 여부 모달
// ==========================================
interface CookieModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CookieModal: React.FC<CookieModalProps> = ({ isOpen, onClose }) => {
  const [cookieStatus, setCookieStatus] = useState<{ hasCookies: boolean; path?: string; size?: number; updatedAt?: string } | null>(null);
  const [cookieInput, setCookieInput] = useState<string>('');
  const [isSavingCookies, setIsSavingCookies] = useState<boolean>(false);
  const [cookieAlert, setCookieAlert] = useState<string | null>(null);

  const fetchCookieStatus = async () => {
    try {
      const res = await fetch('/api/youtube/cookies');
      const data = await res.json();
      setCookieStatus(data);
    } catch (e) {
      console.warn('Cookie status check failed:', e);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchCookieStatus();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSaveCookies = async () => {
    if (!cookieInput.trim()) {
      alert('cookies.txt 내용 또는 Netscape 형식 텍스트를 입력하거나 파일을 선택해주세요.');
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
        setCookieAlert('✅ 쿠키가 성공적으로 저장되었습니다! 이제 yt-dlp가 유튜브 로그인 상태로 차단을 완벽히 우회합니다.');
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div
        className="relative w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-950/80">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Cookie className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                <span>YouTube 쿠키 연동 및 차단 우회 설정</span>
                {cookieStatus?.hasCookies ? (
                  <span className="px-2 py-0.5 text-[11px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full font-bold flex items-center gap-1">
                    <Check className="w-3 h-3" /> 연동 완료됨
                  </span>
                ) : (
                  <span className="px-2 py-0.5 text-[11px] bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-full font-bold">
                    미연결 (연동 권장)
                  </span>
                )}
              </h3>
              <p className="text-xs text-zinc-400">
                yt-dlp에 유튜브 로그인 쿠키(cookies.txt)를 연동하여 차단 없이 음원을 수집합니다.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-sm text-zinc-300">
          {/* Status Display */}
          <div className="p-4 bg-zinc-950 border border-zinc-800 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-300">현재 쿠키 연동 여부:</span>
              {cookieStatus?.hasCookies ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                    🟢 연동됨 ({cookieStatus.size ? `${(cookieStatus.size / 1024).toFixed(1)} KB` : 'cookies.txt'})
                  </span>
                  <button
                    onClick={handleDeleteCookies}
                    className="px-2 py-1 text-[11px] bg-rose-900/40 hover:bg-rose-800 text-rose-300 rounded border border-rose-700/50 transition"
                  >
                    쿠키 삭제
                  </button>
                </div>
              ) : (
                <span className="text-xs font-bold text-amber-400">
                  🟠 미연결 (차단 방지를 위해 등록을 권장합니다)
                </span>
              )}
            </div>
            {cookieStatus?.updatedAt && (
              <p className="text-[11px] text-zinc-500">최종 업데이트: {new Date(cookieStatus.updatedAt).toLocaleString()}</p>
            )}
          </div>

          {/* Guide Steps */}
          <div className="p-4 bg-zinc-950/60 border border-zinc-800/80 rounded-xl space-y-2">
            <h4 className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-indigo-400" />
              <span>30초만에 cookies.txt 파일 만드는 방법</span>
            </h4>
            <ol className="text-[11px] text-zinc-300 space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>
                Chrome / Edge 브라우저에서 확장 프로그램{' '}
                <a
                  href="https://chromewebstore.google.com/detail/get-cookiestxt-locally/cclelndahbckbenkjhflpdbgdldlbecc"
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-400 font-bold underline inline-flex items-center gap-0.5"
                >
                  [Get cookies.txt LOCALLY] <ExternalLink className="w-3 h-3" />
                </a>
                를 설치합니다.
              </li>
              <li>
                <a href="https://www.youtube.com" target="_blank" rel="noreferrer" className="text-indigo-400 underline">
                  youtube.com
                </a>
                에 접속하여 로그인합니다.
              </li>
              <li>브라우저 상단 확장 프로그램 아이콘을 누른 후 <strong>[Export]</strong> 버튼을 클릭하여 <code>cookies.txt</code>를 다운로드합니다.</li>
              <li>아래에서 다운로드한 <code>cookies.txt</code> 파일을 선택하거나 텍스트 내용을 직접 붙여넣으세요!</li>
            </ol>
          </div>

          {cookieAlert && (
            <div className={`p-3 rounded-xl text-xs font-semibold ${cookieAlert.startsWith('✅') ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-300' : 'bg-rose-950/60 border border-rose-500/40 text-rose-300'}`}>
              {cookieAlert}
            </div>
          )}

          {/* Input Area */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-zinc-200">cookies.txt 파일 선택 또는 텍스트 입력</label>
              <label className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-lg cursor-pointer transition flex items-center gap-1.5 border border-zinc-700">
                <Upload className="w-3.5 h-3.5 text-indigo-400" />
                <span>cookies.txt 파일 불러오기</span>
                <input type="file" accept=".txt" onChange={handleCookieFileUpload} className="hidden" />
              </label>
            </div>

            <textarea
              rows={6}
              value={cookieInput}
              onChange={(e) => setCookieInput(e.target.value)}
              placeholder={`# Netscape HTTP Cookie File\n# http://curl.haxx.se/rfc/cookie_spec.html\n.youtube.com\tTRUE\t/\tFALSE\t1750000000\tVISITOR_INFO1_LIVE\t...`}
              className="w-full p-3 bg-zinc-950 border border-zinc-800 rounded-xl text-xs font-mono text-zinc-300 focus:outline-none focus:border-indigo-500 placeholder-zinc-600 resize-none"
            />

            <button
              onClick={handleSaveCookies}
              disabled={isSavingCookies || !cookieInput.trim()}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl transition shadow-lg shadow-indigo-600/20 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSavingCookies ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>쿠키 저장 중...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>쿠키 저장 및 유튜브 우회 적용</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-zinc-800 bg-zinc-950 text-xs">
          <span className="text-zinc-500">YouTube Login Session Bypass via Netscape Cookie Format</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold rounded-xl transition"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};


// ==========================================
// 3. 사용 방법 (User Manual Guide) 모달
// ==========================================
interface UsageGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenLocalSetup?: () => void;
}

export const UsageGuideModal: React.FC<UsageGuideModalProps> = ({ isOpen, onClose, onOpenLocalSetup }) => {
  if (!isOpen) return null;

  const usageSteps = [
    {
      num: '01',
      title: '플레이리스트 불러오기 & 음원 추가',
      desc: 'YouTube 또는 Spotify 플레이리스트 링크를 입력창에 넣고 [플레이리스트 파싱]을 클릭하면 트랙 정보와 곡명이 자동으로 추가됩니다. 직접 곡을 추가하거나 보유한 MP3 파일을 등록할 수도 있습니다.',
      icon: <Play className="w-4 h-4 text-indigo-400" />,
    },
    {
      num: '02',
      title: '원음 오디오 무손실 수집 (yt-dlp)',
      desc: '트랙 목록 상단의 [⚡ 전체 트랙 음원 추출] 버튼을 누르면 서버/로컬 환경의 yt-dlp 도구가 재압축 없이 원본 오디오 스트림을 수집해 캔버스 플레이어에 연결합니다.',
      icon: <Download className="w-4 h-4 text-purple-400" />,
    },
    {
      num: '03',
      title: '비주얼 커스텀 & 마우스 드래그 배치',
      desc: '우측 [스타일 설정]에서 타이틀/아티스트 폰트, 크기, 배경 이미지/영상, 레트로 VHS 효과 등을 선택합니다. 캔버스 화면 위에서 파형 크기/위치를 마우스 드래그 및 마우스 리사이즈 핸들(파란 점)로 조절하세요.',
      icon: <Sliders className="w-4 h-4 text-emerald-400" />,
    },
    {
      num: '04',
      title: '유튜브 설명란용 타임스탬프 1초 복사',
      desc: '트랙 간격(Track Gap)에 맞춰 자동 계산되는 타임스탬프 목록을 [1초 복사] 버튼으로 복사해 유튜브 설명란/댓글에 붙여넣으면 사용자가 원하는 곡으로 바로 이동할 수 있습니다.',
      icon: <FileText className="w-4 h-4 text-amber-400" />,
    },
    {
      num: '05',
      title: '고화질 비디오 & 통합 오디오 추출 (WebCodecs GPU)',
      desc: '상단 [영상 & 오디오 추출] 버튼을 눌러 초고속 GPU 오프라인 인코딩(또는 실시간 녹화)으로 Full HD 1080p MP4/WebM 영상이나 고음질 오디오 파일을 다운로드하세요.',
      icon: <Sparkles className="w-4 h-4 text-indigo-400" />,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div
        className="relative w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-950/80">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100">플레이리스트 영상 제작기 사용 방법</h3>
              <p className="text-xs text-zinc-400">
                5단계 완벽 워크플로우로 유튜브 1시간+ 플레이리스트 비디오 만들기
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4 text-sm text-zinc-300">
          {/* Mandatory Dependency Notice: yt-dlp & FFmpeg */}
          <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-bold text-amber-300 text-xs">
                <Cpu className="w-4 h-4 text-amber-400" />
                <span>💡 [필수 사전준비] yt-dlp &amp; FFmpeg 설치 안내</span>
              </div>
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                유튜브 링크에서 무손실 음원을 추출하려면 내 컴퓨터(Mac/Windows PC)에 <strong>yt-dlp</strong>와 <strong>FFmpeg</strong>가 설치되어 있어야 합니다. (상단 헤더 <strong>[🚀 설치 방법]</strong>에서 1줄 명령어로 설치 가능!)
              </p>
            </div>
            {onOpenLocalSetup && (
              <button
                onClick={onOpenLocalSetup}
                className="px-3 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 rounded-xl font-bold text-xs shrink-0 flex items-center gap-1.5 transition cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>🚀 설치 방법 가이드</span>
              </button>
            )}
          </div>

          {usageSteps.map((step, idx) => (
            <div key={idx} className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl flex gap-4 items-start">
              <div className="p-2.5 bg-zinc-900 rounded-xl border border-zinc-800 shrink-0 font-mono text-xs font-bold text-indigo-400 flex flex-col items-center justify-center w-11 h-11">
                {step.icon}
                <span className="text-[10px] text-zinc-500 mt-0.5">{step.num}</span>
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-zinc-100">{step.title}</h4>
                <p className="text-[11px] text-zinc-400 leading-relaxed">{step.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-zinc-800 bg-zinc-950 text-xs">
          <span className="text-zinc-500">YouTube Playlist Video Studio User Manual</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl transition"
          >
            확인 및 시작하기
          </button>
        </div>
      </div>
    </div>
  );
};
