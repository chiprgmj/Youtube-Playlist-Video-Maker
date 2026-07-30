export interface Track {
  id: string;
  title: string;
  artist: string;
  duration: number; // duration in seconds
  youtubeUrl?: string; // Original exact YouTube Video URL
  audioUrl?: string; // object URL or data URL
  file?: File;
  bitrate?: number; // kbps (e.g. 1411 for WAV PCM, 320 for MP3)
  audioFormat?: 'WAV' | 'MP3' | 'AAC' | 'FLAC' | 'Unknown';
  startTime: number; // calculated offset in total timeline (seconds)
  formattedStartTime: string; // e.g. "00:00"
}

export type VisualizerStyle = 'bars' | 'line' | 'circle' | 'spectrum' | 'glowLine';
export type VisualizerColorTheme = 'indigo' | 'cyberpunk' | 'sunset' | 'emerald' | 'white' | 'gold' | 'neon';

export type FontOption = 
  | 'Noto Sans KR'
  | 'Black Han Sans'
  | 'Gowun Batang'
  | 'Inter'
  | 'Playfair Display'
  | 'Montserrat'
  | 'Outfit'
  | 'Syne'
  | 'JetBrains Mono';

export type DisplayFormat = 'title_artist' | 'title_only' | 'numbered' | 'stacked' | 'korean_classic';

export interface TypographyConfig {
  fontFamily: FontOption;
  fontSize: number; // px at 1080p scale
  textColor: string;
  artistColor: string;
  shadowColor: string;
  shadowBlur: number;
  textAlign: 'left' | 'center' | 'right';
  displayFormat: DisplayFormat;
  position: { x: number; y: number }; // Percentage 0-100 on canvas
  opacity?: number; // 0 to 1
}

export interface WaveformOverlayConfig {
  enabled: boolean;
  style: VisualizerStyle;
  colorTheme: VisualizerColorTheme;
  customColor: string;
  barCount: number;
  sensitivity: number;
  position: { x: number; y: number }; // Percentage 0-100
  size: { width: number; height: number }; // Percentage 0-100
  opacity?: number; // 0 to 1
  align?: 'left' | 'center' | 'right';
}

export interface ProgressBarConfig {
  enabled: boolean;
  height: number; // px
  color: string;
  position: { x: number; y: number }; // Percentage 0-100
  size: { width: number }; // Percentage 0-100
  opacity?: number; // 0 to 1
}

export type BackgroundEffectType = 'none' | 'pulse_breathe' | 'pan_left_right';

export interface ExtraTextOverlayConfig {
  enabled: boolean;
  text: string;
  fontFamily: FontOption;
  fontSize: number;
  textColor: string;
  opacity: number; // 0 to 1
  textAlign?: 'left' | 'center' | 'right';
  shadowColor?: string;
  shadowBlur?: number;
  position: { x: number; y: number }; // Percentage 0-100
}

export type ParticleDirection = 'up' | 'down' | 'left' | 'right' | 'diagonal_up' | 'diagonal_down' | 'float_random';

export interface CanvasBackgroundConfig {
  imageUrl: string;
  blur: number; // px
  overlayOpacity: number; // 0 to 1
  breathingAnimation: boolean;
  backgroundEffect?: BackgroundEffectType;
  effectSpeed?: number; // 0.1 to 2.0
  effectIntensity?: number; // 0.01 to 0.15
  particleEffect: 'none' | 'stars' | 'dust' | 'rain' | 'snow' | 'petals' | 'audio_dust';
  particleDirection?: ParticleDirection;
  particleOpacity?: number; // 0 to 1
  // Advanced Visual Overlays
  vhsGlitch?: boolean;
  vhsGlitchIntensity?: number; // 0.1 to 1.0
  showVhsOsd?: boolean; // whether to show VHS PLAY 00:00:00 timecode overlay
  vignetteGrain?: boolean;
  vignetteGrainIntensity?: number; // 0.1 to 1.0
  glassDroplets?: boolean;
  glassDropletsIntensity?: number; // 0.1 to 1.0
}

export interface PlaylistProject {
  id: string;
  title: string;
  description: string;
  tracks: Track[];
  trackGap?: number; // buffer gap time between tracks in seconds (e.g. 0, 2, 3, 5)
  background: CanvasBackgroundConfig;
  typography: TypographyConfig;
  waveform: WaveformOverlayConfig;
  progressBar: ProgressBarConfig;
  watermark: ExtraTextOverlayConfig;
}
