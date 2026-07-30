import React, { useState } from 'react';
import { X, Terminal, Monitor, Apple, Check, Copy, Cpu, ShieldCheck, Download, ExternalLink } from 'lucide-react';

interface LocalSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LocalSetupModal: React.FC<LocalSetupModalProps> = ({ isOpen, onClose }) => {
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
      title: 'Step 0. 소스코드 다운로드 및 압축 해제',
      desc: '현재 AI Studio 웹화면 우측 상단 메뉴(또는 Settings)에서 [Export Code] / [Download ZIP]을 눌러 소스코드를 내 맥북에 다운받고 압축을 풉니다.',
      cmd: 'cd ~/Downloads/프로젝트폴더명',
    },
    {
      title: 'Step 1. [사전준비] Homebrew (맥 패키지 관리자) 설치',
      desc: '맥 터미널(Terminal) 앱을 연 후 아래 명령어 한 줄을 붙여넣고 엔터를 칩니다. (이미 설치되어 있다면 이 단계는 넘어가세요)',
      cmd: '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"',
    },
    {
      title: 'Step 2. 필수 도구(yt-dlp, ffmpeg, node) 일괄 설치',
      desc: 'Homebrew를 통해 유튜브 추출기(yt-dlp), 음원 변환기(ffmpeg), 웹서버(node)를 한 번에 자동 설치합니다.',
      cmd: 'brew install yt-dlp ffmpeg node',
    },
    {
      title: 'Step 3. 소스 폴더 이동 후 필수 라이브러리 설치',
      desc: 'Finder에서 압축 해제한 소스 폴더를 우클릭 → [폴더에서 새 터미널 열기]를 하거나, cd 명령어로 이동 후 실행합니다.',
      cmd: 'npm install',
    },
    {
      title: 'Step 4. 내 컴퓨터에 로컬 웹서버 실행',
      desc: '아래 명령어를 치면 내 맥북이 웹서버가 됩니다. 서버 실행 후 웹브라우저 주소창에 http://localhost:3000 을 입력하세요!',
      cmd: 'npm run dev',
    },
  ];

  const windowsSteps = [
    {
      title: 'Step 0. 소스코드 다운로드 및 압축 해제',
      desc: '현재 AI Studio 웹화면 우측 상단 메뉴에서 [Export Code] 또는 [Download ZIP]을 눌러 파일(ZIP)을 받아 내 PC [다운로드] 폴더에 압축을 풉니다.',
      cmd: 'cd C:\\Users\\내계정\\Downloads\\프로젝트폴더명',
    },
    {
      title: 'Step 1. [관리자 권한] PowerShell 열기 및 필수 도구 설치',
      desc: 'Windows 검색에서 "PowerShell"을 우클릭하여 [관리자 권한으로 실행]한 뒤 아래 명령어로 필수 도구들을 설치합니다.',
      cmd: 'winget install yt-dlp.yt-dlp ffmpeg OpenJS.NodeJS',
    },
    {
      title: 'Step 2. 소스코드 폴더에서 명령 프롬프트(CMD) 열고 부품 설치',
      desc: '압축을 푼 소스코드 폴더로 들어간 뒤, 탐색기 상단 주소창에 "cmd"를 입력하고 엔터를 치면 검은 창이 열립니다. 거기서 실행하세요.',
      cmd: 'npm install',
    },
    {
      title: 'Step 3. 내 컴퓨터에 로컬 웹서버 실행하기',
      desc: '검은 창에 아래 명령어를 입력하고 엔터를 치면 내 PC에서 웹 서비스가 켜집니다. 인터넷 창을 열고 http://localhost:3000 을 입력하세요!',
      cmd: 'npm run dev',
    },
  ];

  const currentSteps = activeTab === 'mac' ? macSteps : windowsSteps;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
      <div 
        className="relative w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-900/80">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100">yt-dlp 로컬 자동 음원 추출 구동 가이드</h3>
              <p className="text-xs text-zinc-400">내 PC/Mac 환경에서 차단 없이 최고 음질로 자동 다운로드하기</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-sm text-zinc-300">
          {/* Why Local Section */}
          <div className="p-4 rounded-lg bg-zinc-800/60 border border-zinc-700/50 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-indigo-300">
              <ShieldCheck className="w-4 h-4 text-indigo-400" />
              <span>왜 로컬 환경 설치가 필요한가요?</span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-400">
              유튜브는 클라우드 웹 서버 IP의 대량 다운로드 시도를 강력히 차단합니다. 
              그러나 이 프로젝트를 <strong>개인 Mac이나 PC 로컬 환경</strong>에서 구동하면,
              서버가 여러분의 컴퓨터에 설치된 <code>yt-dlp</code>와 <code>ffmpeg</code>를 직접 호출하여
              차단 없이 고음질(WAV/MP3) 음원을 즉시 추출할 수 있습니다.
            </p>
          </div>

          {/* OS Selector Tabs */}
          <div className="flex items-center gap-2 border-b border-zinc-800 pb-2">
            <button
              onClick={() => setActiveTab('mac')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition ${
                activeTab === 'mac'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Apple className="w-4 h-4" />
              <span>macOS (Mac)</span>
            </button>
            <button
              onClick={() => setActiveTab('windows')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition ${
                activeTab === 'windows'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Monitor className="w-4 h-4" />
              <span>Windows PC</span>
            </button>
          </div>

          {/* Steps List */}
          <div className="space-y-4">
            {currentSteps.map((step, idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="text-xs font-semibold text-zinc-200">{step.title}</div>
                <div className="text-[11px] text-zinc-400">{step.desc}</div>
                <div className="relative group flex items-center bg-zinc-950 border border-zinc-800 rounded-lg p-3 font-mono text-xs text-indigo-300 overflow-x-auto">
                  <Terminal className="w-3.5 h-3.5 text-zinc-500 mr-2 shrink-0" />
                  <span className="flex-1 select-all">{step.cmd}</span>
                  <button
                    onClick={() => copyToClipboard(step.cmd, idx)}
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
              </div>
            ))}
          </div>

          {/* Note Section */}
          <div className="text-xs text-zinc-500 bg-zinc-950/50 p-3 rounded-lg border border-zinc-800/50 space-y-1">
            <p className="font-semibold text-zinc-400">💡 환경변수 & API 키 팁:</p>
            <p>• 로컬 실행 시 브라우저 주소창에 <code>http://localhost:3000</code>으로 접속하여 사용하시면 됩니다.</p>
            <p>• <strong>유튜브 플레이리스트 불러오기:</strong> 프로젝트 폴더 안의 <code>.env.example</code> 파일 복사본을 <code>.env</code>로 변경한 뒤, <code>YOUTUBE_API_KEY=내키값</code>을 입력하면 플레이리스트 트랙 파싱이 정상 작동합니다.</p>
            <p>• <code>yt-dlp</code>는 최신 상태를 유지해야 유튜브 변경사항에 대응할 수 있으므로, 종종 <code>yt-dlp -U</code> 명령으로 업데이트해주세요.</p>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-zinc-800 bg-zinc-900/90 text-xs">
          <span className="text-zinc-500">yt-dlp & FFmpeg 기반 로컬 추출 파이프라인</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium transition"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};
