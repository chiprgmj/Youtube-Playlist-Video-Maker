import { PlaylistProject } from '../types';

export interface PresetBackground {
  id: string;
  name: string;
  url: string;
  tag: string;
}

export const PRESET_BACKGROUNDS: PresetBackground[] = [
  {
    id: 'lofi-cafe',
    name: '비 내리는 따뜻한 카페 (Warm Rain Cafe)',
    url: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=1920&q=80',
    tag: 'Lofi / Chill',
  },
  {
    id: 'night-city',
    name: '도쿄 야경 시티팝 (Tokyo Night City)',
    url: 'https://images.unsplash.com/photo-1514565131-fce0801e5785?auto=format&fit=crop&w=1920&q=80',
    tag: 'City Pop / Synthwave',
  },
  {
    id: 'cozy-vinyl',
    name: '아날로그 바이닐 LP (Analog Vinyl Record)',
    url: 'https://images.unsplash.com/photo-1539185441755-769473a23570?auto=format&fit=crop&w=1920&q=80',
    tag: 'Jazz / Retro',
  },
  {
    id: 'sunset-coastal',
    name: '해질녘 노을 드라이브 (Sunset Coastal Drive)',
    url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1920&q=80',
    tag: 'Chill / Acoustic',
  },
  {
    id: 'lofi-room',
    name: '새벽 감성 방 안 (Late Night Room)',
    url: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1920&q=80',
    tag: 'Ambient / Sleep',
  },
  {
    id: 'neon-cyberpunk',
    name: '네온 네오사이클 (Neon Cyberpunk Street)',
    url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=1920&q=80',
    tag: 'Synth / Future',
  },
];

export const INITIAL_PLAYLIST_PROJECT: PlaylistProject = {
  id: 'proj-default-1',
  title: '🎧 감성 충만 힐링 플레이리스트 모음집 (Essential Playlist)',
  description: '하루를 차분하게 가다듬어 줄 감성 플레이리스트 컬렉션입니다.',
  trackGap: 2,
  tracks: [
    {
      id: 't1',
      title: 'Midnight Coffee & Memories',
      artist: 'Acoustic Waves',
      duration: 185,
      bitrate: 320,
      startTime: 0,
      formattedStartTime: '00:00',
    },
    {
      id: 't2',
      title: 'Warm Sunset Drive',
      artist: 'City Horizon',
      duration: 210,
      bitrate: 320,
      startTime: 187,
      formattedStartTime: '03:07',
    },
    {
      id: 't3',
      title: 'Window Rain Drops',
      artist: 'Sound Scenery',
      duration: 195,
      bitrate: 320,
      startTime: 399,
      formattedStartTime: '06:39',
    },
    {
      id: 't4',
      title: 'Soft Glow Night Study',
      artist: 'Urban Melody',
      duration: 220,
      bitrate: 320,
      startTime: 596,
      formattedStartTime: '09:56',
    },
    {
      id: 't5',
      title: 'Quiet Corner In Seoul',
      artist: 'Han River Breeze',
      duration: 205,
      bitrate: 320,
      startTime: 818,
      formattedStartTime: '13:38',
    },
  ],
  background: {
    imageUrl: PRESET_BACKGROUNDS[0].url,
    blur: 2,
    overlayOpacity: 0.35,
    breathingAnimation: true,
    backgroundEffect: 'pulse_breathe',
    effectSpeed: 1.0,
    effectIntensity: 0.05,
    particleEffect: 'dust',
  },
  typography: {
    fontFamily: 'Noto Sans KR',
    fontSize: 42,
    textColor: '#ffffff',
    artistColor: '#cbd5e1',
    shadowColor: 'rgba(0, 0, 0, 0.85)',
    shadowBlur: 16,
    textAlign: 'center',
    displayFormat: 'stacked',
    position: { x: 50, y: 72 }, // Centered near bottom third
  },
  waveform: {
    enabled: true,
    style: 'bars',
    colorTheme: 'indigo',
    customColor: '#818cf8',
    barCount: 48,
    sensitivity: 1.2,
    position: { x: 50, y: 88 },
    size: { width: 60, height: 12 },
  },
  progressBar: {
    enabled: true,
    height: 4,
    color: '#818cf8',
    position: { x: 50, y: 96 },
    size: { width: 90 },
  },
  watermark: {
    enabled: true,
    text: '🎧 ESSENTIAL PLAYLIST 24/7',
    fontFamily: 'Outfit',
    fontSize: 18,
    textColor: '#ffffff',
    opacity: 0.85,
    shadowColor: 'rgba(0, 0, 0, 0.7)',
    shadowBlur: 8,
    position: { x: 8, y: 8 },
  },
};
