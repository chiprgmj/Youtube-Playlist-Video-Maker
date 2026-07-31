import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Square, SkipBack, SkipForward, Maximize2, Minimize2, Image as ImageIcon, Download, Move, Sparkles, Layers } from 'lucide-react';
import { PlaylistProject, Track } from '../types';
import { getAnalyser, getAudioContext, concatenateTrackBuffers, formatTimeSeconds, getIsVideoExporting } from '../lib/audioEngine';

interface CanvasStudioProps {
  project: PlaylistProject;
  onUpdateProject: (updated: PlaylistProject) => void;
  activeTrackIndex: number;
  setActiveTrackIndex: (idx: number) => void;
}

type DragTarget = 'text' | 'waveform' | 'watermark' | 'progressbar' | null;

export const CanvasStudio: React.FC<CanvasStudioProps> = ({
  project,
  onUpdateProject,
  activeTrackIndex,
  setActiveTrackIndex,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Playback & Screen State
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [masterDuration, setMasterDuration] = useState<number>(0);
  const [audioLoaded, setAudioLoaded] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Handle Fullscreen Event Listener
  useEffect(() => {
    const handleFSChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFSChange);
    return () => document.removeEventListener('fullscreenchange', handleFSChange);
  }, []);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      if (containerRef.current.requestFullscreen) {
        containerRef.current.requestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const handleDownloadThumbnail = () => {
    // Render clean frame on offscreen 1080p canvas without selection boxes or drag handles
    const offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = 1920;
    offscreenCanvas.height = 1080;
    const offCtx = offscreenCanvas.getContext('2d');

    if (offCtx) {
      drawFrame(offCtx, 1920, 1080, currentTime, undefined, true);
      const dataUrl = offscreenCanvas.toDataURL('image/png');
      const link = document.createElement('a');
      const cleanTitle = (project.title || 'playlist').replace(/[/\\?%*:|"<>]/g, '_');
      const trackTitle = project.tracks[activeTrackIndex]?.title
        ? `_${project.tracks[activeTrackIndex].title.replace(/[/\\?%*:|"<>]/g, '_')}`
        : '';
      link.download = `${cleanTitle}${trackTitle}_thumbnail.png`;
      link.href = dataUrl;
      link.click();
    }
  };

  // Dragging & Resizing State
  const [selectedTarget, setSelectedTarget] = useState<DragTarget>('waveform');
  const [draggingTarget, setDraggingTarget] = useState<DragTarget>(null);
  const [resizingTarget, setResizingTarget] = useState<DragTarget>(null);
  const [hoveredTarget, setHoveredTarget] = useState<DragTarget>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const resizeStartRef = useRef<{ mouseX: number; mouseY: number; initialW: number; initialH: number; initialFontSize: number }>({
    mouseX: 0,
    mouseY: 0,
    initialW: 0,
    initialH: 0,
    initialFontSize: 0,
  });

  // Web Audio Source
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const masterBufferRef = useRef<AudioBuffer | null>(null);
  const trackStartTimesRef = useRef<number[]>([]);
  const trackDurationsRef = useRef<number[]>([]);
  const playbackStartTimeRef = useRef<number>(0);
  const wallClockStartTimeRef = useRef<number>(0);
  const pauseOffsetRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);
  const bgImageRef = useRef<HTMLImageElement | null>(null);

  // Particles animation frame
  const particlesRef = useRef<Array<{ x: number; y: number; speed: number; size: number; opacity: number }>>([]);
  // Glass Water Droplets animation frame
  const dropletsRef = useRef<Array<{ x: number; y: number; r: number; speed: number; opacity: number; streakLength: number }>>([]);

  // Calculate master duration and track timestamp offsets
  useEffect(() => {
    const gap = project.trackGap ?? 2;
    let totalSec = 0;
    const updatedTracks: Track[] = project.tracks.map((t, idx) => {
      const startTime = totalSec;
      const formattedStartTime = formatTimeSeconds(startTime);
      totalSec += t.duration + (idx < project.tracks.length - 1 ? gap : 0);
      return {
        ...t,
        startTime,
        formattedStartTime,
      };
    });

    setMasterDuration(totalSec);

    // If tracks timing changed, update project
    if (JSON.stringify(updatedTracks) !== JSON.stringify(project.tracks)) {
      onUpdateProject({
        ...project,
        tracks: updatedTracks,
      });
    }
  }, [project.tracks, project.trackGap]);

  // Load Background Image
  useEffect(() => {
    if (!project.background.imageUrl) return;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.src = project.background.imageUrl;
    img.onload = () => {
      bgImageRef.current = img;
    };
  }, [project.background.imageUrl]);

  // Init Particles
  useEffect(() => {
    const particles = [];
    const count = project.background.particleEffect === 'rain' ? 90 : 70;
    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random(),
        y: Math.random(),
        speed: 0.0002 + Math.random() * 0.0008,
        size: 1 + Math.random() * 3.5,
        opacity: 0.2 + Math.random() * 0.7,
        swayFreq: 0.5 + Math.random() * 1.5,
        swayAmp: 10 + Math.random() * 25,
        angle: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.02,
        depth: 0.5 + Math.random() * 1.5, // Depth for bokeh / perspective
      });
    }
    particlesRef.current = particles;
  }, [project.background.particleEffect]);

  // Init Glass Water Droplets
  useEffect(() => {
    const drops = [];
    for (let i = 0; i < 45; i++) {
      drops.push({
        x: Math.random(),
        y: Math.random(),
        r: 3.5 + Math.random() * 11,
        speed: 0.00015 + Math.random() * 0.0007,
        opacity: 0.45 + Math.random() * 0.45,
        streakLength: 12 + Math.random() * 35,
      });
    }
    dropletsRef.current = drops;
  }, [project.background.glassDroplets]);

  // Load Audio Buffer for concatenation
  // Stop audio helper
  const stopAudio = () => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch (e) {
        // Ignore already stopped error
      }
      sourceNodeRef.current = null;
    }
    try {
      const analyser = getAnalyser();
      analyser.disconnect();
    } catch (e) {
      // Ignore
    }
  };

  const loadAudio = async () => {
    try {
      stopAudio();
      setIsPlaying(false);
      setAudioLoaded(false);
      const gapSec = project.trackGap ?? 2;
      const res = await concatenateTrackBuffers(project.tracks, gapSec);
      masterBufferRef.current = res.masterBuffer;
      trackStartTimesRef.current = res.trackStartTimes;
      trackDurationsRef.current = res.trackDurations;
      setMasterDuration(res.totalDuration);
      setAudioLoaded(true);

      // Calibrate track start times and durations with real PCM audio buffer data
      if (res.trackStartTimes.length === project.tracks.length) {
        let needsUpdate = false;
        const calibratedTracks = project.tracks.map((t, idx) => {
          const realStart = res.trackStartTimes[idx];
          const realDur = res.trackDurations[idx];
          const formatted = formatTimeSeconds(realStart);

          if (
            Math.abs((t.startTime ?? 0) - realStart) > 0.1 ||
            Math.abs((t.duration ?? 0) - realDur) > 0.1 ||
            t.formattedStartTime !== formatted
          ) {
            needsUpdate = true;
          }

          return {
            ...t,
            startTime: realStart,
            duration: realDur,
            formattedStartTime: formatted,
          };
        });

        if (needsUpdate) {
          onUpdateProject({
            ...project,
            tracks: calibratedTracks,
          });
        }
      }
    } catch (e) {
      console.error('Error concatenating audio:', e);
      setAudioLoaded(true);
    }
  };

  useEffect(() => {
    loadAudio();
    return () => {
      stopAudio();
    };
  }, [project.tracks, project.trackGap]);

  const getTrackStartTime = (index: number): number => {
    if (index <= 0) return 0;
    if (trackStartTimesRef.current && trackStartTimesRef.current[index] !== undefined) {
      return trackStartTimesRef.current[index];
    }
    let time = 0;
    const gap = project.trackGap ?? 2;
    for (let i = 0; i < index && i < project.tracks.length; i++) {
      time += (project.tracks[i].duration || 0) + gap;
    }
    return time;
  };

  // Determine current playing track based on currentTime
  useEffect(() => {
    if (project.tracks.length === 0) return;
    let foundIdx = 0;
    const curTime = currentTimeRef.current;
    for (let i = 0; i < project.tracks.length; i++) {
      const startTime = getTrackStartTime(i);
      const dur = trackDurationsRef.current[i] || project.tracks[i].duration || 0;
      const gap = project.trackGap ?? 2;
      if (curTime >= startTime && curTime < startTime + dur + gap) {
        foundIdx = i;
        break;
      } else if (curTime >= startTime) {
        foundIdx = i;
      }
    }
    if (foundIdx !== activeTrackIndex) {
      setActiveTrackIndex(foundIdx);
    }
  }, [currentTime, project.tracks, activeTrackIndex]);

  const updateTime = (newTime: number) => {
    currentTimeRef.current = newTime;
    setCurrentTime(newTime);
  };

  const getCalculatedMasterDuration = (): number => {
    if (masterDuration > 0) return masterDuration;
    const gap = project.trackGap ?? 2;
    const total = project.tracks.reduce((acc, t) => acc + (t.duration || 0) + gap, 0);
    return total > 0 ? total : 300;
  };

  // Play / Pause / Stop Logic
  const togglePlay = async () => {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (err) {
        console.warn('AudioContext resume error:', err);
      }
    }

    if (isPlaying) {
      // Pause
      stopAudio();
      pauseOffsetRef.current = currentTimeRef.current;
      setIsPlaying(false);
    } else {
      stopAudio();
      const dur = getCalculatedMasterDuration();
      const startOffset = currentTimeRef.current >= dur - 0.5 ? 0 : currentTimeRef.current;

      pauseOffsetRef.current = startOffset;
      updateTime(startOffset);

      if (masterBufferRef.current) {
        try {
          const analyser = getAnalyser();
          const src = ctx.createBufferSource();
          src.buffer = masterBufferRef.current;
          src.connect(analyser);
          analyser.connect(ctx.destination);
          src.start(0, startOffset);
          sourceNodeRef.current = src;
        } catch (e) {
          console.error('Audio source start error:', e);
        }
      }

      playbackStartTimeRef.current = ctx.currentTime - startOffset;
      wallClockStartTimeRef.current = performance.now() - startOffset * 1000;
      setIsPlaying(true);
    }
  };

  const handleStop = () => {
    stopAudio();
    setIsPlaying(false);
    pauseOffsetRef.current = 0;
    updateTime(0);
    setActiveTrackIndex(0);
  };

  const handleSeek = async (newTime: number) => {
    pauseOffsetRef.current = newTime;
    updateTime(newTime);

    if (isPlaying) {
      stopAudio();
      const ctx = getAudioContext();
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch (err) {
          console.warn('AudioContext resume error:', err);
        }
      }

      if (masterBufferRef.current) {
        try {
          const analyser = getAnalyser();
          const src = ctx.createBufferSource();
          src.buffer = masterBufferRef.current;
          src.connect(analyser);
          analyser.connect(ctx.destination);
          src.start(0, newTime);
          sourceNodeRef.current = src;
        } catch (e) {
          console.error('Audio seek start error:', e);
        }
      }

      playbackStartTimeRef.current = ctx.currentTime - newTime;
      wallClockStartTimeRef.current = performance.now() - newTime * 1000;
    }
  };

  const goToPrevTrack = () => {
    if (project.tracks.length === 0) return;
    
    const currentTrackStart = getTrackStartTime(activeTrackIndex);
    if (currentTime - currentTrackStart > 3) {
      handleSeek(currentTrackStart);
      return;
    }

    const prevIdx = Math.max(0, activeTrackIndex - 1);
    setActiveTrackIndex(prevIdx);
    const targetTime = getTrackStartTime(prevIdx);
    handleSeek(targetTime);
  };

  const goToNextTrack = () => {
    if (project.tracks.length === 0) return;
    const nextIdx = Math.min(project.tracks.length - 1, activeTrackIndex + 1);
    setActiveTrackIndex(nextIdx);
    const targetTime = getTrackStartTime(nextIdx);
    handleSeek(targetTime);
  };

  // Helper function to draw a single complete frame on the canvas
  const drawFrame = (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSeconds: number,
    overrideFreqData?: Uint8Array,
    isExporting: boolean = false
  ) => {
    // Clear Canvas
    ctx.clearRect(0, 0, width, height);

    // 1. Draw Background Image + Blur + Dark Overlay + Motion Effects
    if (bgImageRef.current) {
      ctx.save();

      if (project.background.blur > 0) {
        ctx.filter = `blur(${project.background.blur * 2}px)`;
      }

      const imgW = bgImageRef.current.naturalWidth || bgImageRef.current.width || 1920;
      const imgH = bgImageRef.current.naturalHeight || bgImageRef.current.height || 1080;
      const imgAspect = imgW / imgH;
      const canvasAspect = width / height;

      let baseW = width;
      let baseH = height;
      if (imgAspect > canvasAspect) {
        baseH = height;
        baseW = height * imgAspect;
      } else {
        baseW = width;
        baseH = width / imgAspect;
      }

      let scale = 1.05;
      let dx = 0;
      let dy = 0;
      const effect = project.background.backgroundEffect || (project.background.breathingAnimation ? 'pulse_breathe' : 'none');
      const speed = project.background.effectSpeed ?? 1.0;
      const intensity = project.background.effectIntensity ?? 0.05;
      const timeSec = (isExporting ? timeSeconds : Date.now() * 0.001) * speed;

      if (effect === 'pan_left_right') {
        scale = 1.15 + intensity * 2;
        const scaledW = baseW * scale;
        const maxDx = (scaledW - width) / 2;
        dx = Math.sin(timeSec * 0.5) * (maxDx * 0.85);
      } else if (effect === 'pulse_breathe') {
        const minSafetyZoom = 1.06;
        const pulse = (Math.sin(timeSec * 0.8) + 1) * 0.5;
        scale = minSafetyZoom + pulse * (intensity * 2.5);
      } else {
        scale = 1.03;
      }

      const bgW = baseW * scale;
      const bgH = baseH * scale;
      const bgX = (width - bgW) / 2 + dx;
      const bgY = (height - bgH) / 2 + dy;

      ctx.drawImage(bgImageRef.current, bgX, bgY, bgW, bgH);
      ctx.restore();
    } else {
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Dark Overlay
    if (project.background.overlayOpacity > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${project.background.overlayOpacity})`;
      ctx.fillRect(0, 0, width, height);
    }

    // 2. Draw Particles
    if (project.background.particleEffect !== 'none') {
      ctx.save();
      ctx.globalAlpha = project.background.particleOpacity ?? 1.0;
      const pTime = isExporting ? timeSeconds : Date.now() * 0.001;
      const dir = project.background.particleDirection || 'up';

      // Audio reactive energy calculation for audio_dust effect
      let audioEnergy = 0.3;
      if (project.background.particleEffect === 'audio_dust') {
        if (overrideFreqData && overrideFreqData.length > 0) {
          let sum = 0;
          const len = Math.min(24, overrideFreqData.length);
          for (let i = 0; i < len; i++) sum += overrideFreqData[i];
          audioEnergy = Math.max(0.15, (sum / len) / 255);
        } else {
          const analyser = getAnalyser();
          if (analyser) {
            const data = new Uint8Array(analyser.frequencyBinCount);
            analyser.getByteFrequencyData(data);
            let sum = 0;
            const len = Math.min(24, data.length);
            for (let i = 0; i < len; i++) sum += data[i];
            audioEnergy = Math.max(0.15, (sum / len) / 255);
          }
        }
      }

      // Particle effect-specific speed multiplier & default direction override
      const effect = project.background.particleEffect;
      let speedMult = 1.0;
      if (effect === 'rain') speedMult = 3.5;
      else if (effect === 'snow') speedMult = 1.2;
      else if (effect === 'petals') speedMult = 1.5;
      else if (effect === 'stars') speedMult = 0.6;

      particlesRef.current.forEach((p, pIdx) => {
        let pxRatio = p.x;
        let pyRatio = p.y;

        const effectiveSpeed = p.speed * speedMult;

        if (isExporting) {
          const travel = pTime * (effectiveSpeed * 90) + (pIdx * 0.017);
          if (dir === 'up') pyRatio = (1000 + p.y - travel) % 1;
          else if (dir === 'down') pyRatio = (p.y + travel) % 1;
          else if (dir === 'left') pxRatio = (1000 + p.x - travel) % 1;
          else if (dir === 'right') pxRatio = (p.x + travel) % 1;
          else if (dir === 'diagonal_down') {
            pyRatio = (p.y + travel) % 1;
            pxRatio = (p.x + travel * 0.7) % 1;
          } else if (dir === 'diagonal_up') {
            pyRatio = (1000 + p.y - travel) % 1;
            pxRatio = (p.x + travel * 0.7) % 1;
          } else {
            pyRatio = (1000 + p.y - travel) % 1;
          }
        } else {
          if (dir === 'up') { p.y -= effectiveSpeed; if (p.y < 0) p.y = 1; }
          else if (dir === 'down') { p.y += effectiveSpeed; if (p.y > 1) p.y = 0; }
          else if (dir === 'left') { p.x -= effectiveSpeed; if (p.x < 0) p.x = 1; }
          else if (dir === 'right') { p.x += effectiveSpeed; if (p.x > 1) p.x = 0; }
          else if (dir === 'diagonal_down') {
            p.y += effectiveSpeed;
            p.x += effectiveSpeed * 0.7;
            if (p.y > 1) p.y = 0;
            if (p.x > 1) p.x = 0;
          } else if (dir === 'diagonal_up') {
            p.y -= effectiveSpeed;
            p.x += effectiveSpeed * 0.7;
            if (p.y < 0) p.y = 1;
            if (p.x > 1) p.x = 0;
          } else {
            p.y -= effectiveSpeed;
            if (p.y < 0) p.y = 1;
          }
          pxRatio = p.x;
          pyRatio = p.y;
        }

        const basePx = pxRatio * width;
        const basePy = pyRatio * height;

        // Smart Sway calculation matching movement axis
        // If moving vertical (up/down), sway on X axis. If moving horizontal (left/right), sway on Y axis.
        const swayValue = Math.sin(pTime * (p.swayFreq || 1) + pIdx) * (effect === 'rain' ? 2 : (p.swayAmp || 12));
        const isHorizontalMove = dir === 'left' || dir === 'right';
        const px = basePx + (isHorizontalMove ? 0 : swayValue);
        const py = basePy + (isHorizontalMove ? swayValue : 0);

        if (effect === 'stars') {
          // 1. 세련된 미세 별빛 (Pinpoint Twinkle Stars)
          const sparkle = Math.pow(Math.abs(Math.sin(pTime * (1.2 + (pIdx % 4) * 0.7) + pIdx * 1.5)), 4);
          const starOpacity = (p.opacity * 0.25) + (sparkle * 0.75);
          const starRadius = p.size * (0.6 + sparkle * 0.4);

          ctx.save();
          ctx.translate(px, py);

          // Subtle outer aura
          const auraGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, starRadius * 3.5);
          auraGrad.addColorStop(0, `rgba(240, 245, 255, ${starOpacity * 0.7})`);
          auraGrad.addColorStop(0.5, `rgba(200, 225, 255, ${starOpacity * 0.2})`);
          auraGrad.addColorStop(1, 'rgba(200, 225, 255, 0)');
          ctx.fillStyle = auraGrad;
          ctx.beginPath();
          ctx.arc(0, 0, starRadius * 3.5, 0, Math.PI * 2);
          ctx.fill();

          // Micro bright core
          ctx.fillStyle = `rgba(255, 255, 255, ${starOpacity})`;
          ctx.beginPath();
          ctx.arc(0, 0, starRadius * 0.7, 0, Math.PI * 2);
          ctx.fill();

          // Delicate micro cross for top 15% brightest stars
          if (sparkle > 0.85 && pIdx % 6 === 0) {
            const flare = starRadius * (2.5 + sparkle * 2);
            ctx.strokeStyle = `rgba(255, 255, 255, ${starOpacity * 0.75})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(-flare, 0); ctx.lineTo(flare, 0);
            ctx.moveTo(0, -flare); ctx.lineTo(0, flare);
            ctx.stroke();
          }
          ctx.restore();

        } else if (effect === 'dust') {
          // 2. 은은한 감성 보케 먼지 (Soft Bokeh Air Motes)
          const bokehSize = p.size * 3.5 * (p.depth || 1);
          const dustAlpha = p.opacity * 0.45 * (0.6 + 0.4 * Math.sin(pTime * 0.6 + pIdx));

          const bokehGrad = ctx.createRadialGradient(px, py, 0, px, py, bokehSize);
          bokehGrad.addColorStop(0, `rgba(255, 255, 255, ${dustAlpha * 0.85})`);
          bokehGrad.addColorStop(0.4, `rgba(240, 240, 250, ${dustAlpha * 0.35})`);
          bokehGrad.addColorStop(1, 'rgba(240, 240, 250, 0)');

          ctx.fillStyle = bokehGrad;
          ctx.beginPath();
          ctx.arc(px, py, bokehSize, 0, Math.PI * 2);
          ctx.fill();

        } else if (effect === 'rain') {
          // 3. 시네마틱 빗줄기 (Cinematic Rain Drops)
          const rainLen = p.size * 12 * (p.depth || 1);
          const rainAlpha = p.opacity * 0.6;

          const rainGrad = ctx.createLinearGradient(px, py, px - 2, py + rainLen);
          rainGrad.addColorStop(0, 'rgba(210, 235, 255, 0.05)');
          rainGrad.addColorStop(0.7, `rgba(220, 240, 255, ${rainAlpha})`);
          rainGrad.addColorStop(1, `rgba(255, 255, 255, ${rainAlpha * 0.9})`);

          ctx.strokeStyle = rainGrad;
          ctx.lineWidth = Math.max(0.8, p.size * 0.5);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px - 2, py + rainLen);
          ctx.stroke();

        } else if (effect === 'snow') {
          // 4. 포근한 눈송이 (Gentle Snowfall & Flakes)
          const snowRadius = p.size * 2.8 * (p.depth || 1);
          const snowAlpha = p.opacity * 0.75;

          ctx.save();
          ctx.translate(px, py);

          if (pIdx % 4 === 0) {
            // Detailed 6-star Snowflake for 25% of particles
            ctx.rotate((pTime * 0.2 + pIdx) * (p.rotSpeed || 0.01) * 30);
            ctx.strokeStyle = `rgba(255, 255, 255, ${snowAlpha})`;
            ctx.lineWidth = 1;
            for (let arm = 0; arm < 6; arm++) {
              ctx.rotate(Math.PI / 3);
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(0, snowRadius * 1.4);
              ctx.stroke();
            }
          } else {
            // Soft fluffy snow circle
            const snowGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, snowRadius);
            snowGrad.addColorStop(0, `rgba(255, 255, 255, ${snowAlpha})`);
            snowGrad.addColorStop(0.7, `rgba(240, 245, 255, ${snowAlpha * 0.5})`);
            snowGrad.addColorStop(1, 'rgba(240, 245, 255, 0)');

            ctx.fillStyle = snowGrad;
            ctx.beginPath();
            ctx.arc(0, 0, snowRadius, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

        } else if (effect === 'petals') {
          // 5. 흩날리는 벚꽃잎 (Floating Cherry Petals)
          const petalW = p.size * 3.2;
          const petalH = p.size * 5.2;
          const petalAlpha = p.opacity * 0.8;
          const petalAngle = (pTime * 0.8 + pIdx) * (p.rotSpeed || 0.01) * 20;

          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(petalAngle + Math.sin(pTime + pIdx) * 0.4);

          // Cherry Petal Heart-shaped path
          ctx.beginPath();
          ctx.moveTo(0, -petalH / 2);
          ctx.bezierCurveTo(petalW, -petalH / 2, petalW, petalH / 2, 0, petalH / 2);
          ctx.bezierCurveTo(-petalW, petalH / 2, -petalW, -petalH / 2, 0, -petalH / 2);

          const petalGrad = ctx.createLinearGradient(0, -petalH / 2, 0, petalH / 2);
          petalGrad.addColorStop(0, `rgba(255, 220, 230, ${petalAlpha})`);
          petalGrad.addColorStop(0.6, `rgba(255, 180, 205, ${petalAlpha * 0.85})`);
          petalGrad.addColorStop(1, `rgba(245, 140, 175, ${petalAlpha * 0.6})`);

          ctx.fillStyle = petalGrad;
          ctx.fill();
          ctx.restore();

        } else if (effect === 'audio_dust') {
          // 6. 음악 반응형 파티클 (Audio Reactive Pulsing Particles)
          const reactivePulse = 1 + (audioEnergy * 2.2);
          const pulseRadius = p.size * 2.8 * reactivePulse;
          const pulseAlpha = Math.min(1, p.opacity * (0.4 + audioEnergy * 0.9));

          ctx.save();
          ctx.translate(px, py);

          const pulseGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, pulseRadius);
          pulseGrad.addColorStop(0, `rgba(255, 255, 255, ${pulseAlpha})`);
          pulseGrad.addColorStop(0.35, `rgba(180, 210, 255, ${pulseAlpha * 0.6})`);
          pulseGrad.addColorStop(1, 'rgba(140, 180, 255, 0)');

          ctx.fillStyle = pulseGrad;
          ctx.beginPath();
          ctx.arc(0, 0, pulseRadius, 0, Math.PI * 2);
          ctx.fill();

          if (audioEnergy > 0.45 && pIdx % 5 === 0) {
            ctx.strokeStyle = `rgba(220, 235, 255, ${pulseAlpha * 0.8})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(0, 0, pulseRadius * 1.4, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
      });
      ctx.restore();
    }

    // 2.1 VHS Glitch
    if (project.background.vhsGlitch) {
      ctx.save();
      const vhsInt = project.background.vhsGlitchIntensity ?? 0.5;

      // Scanlines with opacity based on vhsInt
      ctx.fillStyle = `rgba(0, 0, 0, ${0.08 + 0.25 * vhsInt})`;
      const lineGap = Math.max(2, Math.floor(6 - vhsInt * 3));
      for (let y = 0; y < height; y += lineGap) {
        ctx.fillRect(0, y, width, 1 + vhsInt);
      }

      // VHS Slice Jitter & Chromatic Glitch based on vhsInt
      const glitchTime = isExporting ? timeSeconds : Date.now() * 0.001;
      const glitchTrigger = Math.sin(glitchTime * 18);
      if (glitchTrigger > (1.0 - vhsInt * 0.6)) {
        const sliceY = (Math.abs(Math.sin(glitchTime * 11)) * 0.8 + 0.1) * height;
        const sliceH = 8 + Math.random() * 35 * vhsInt;
        const shiftX = (Math.random() - 0.5) * 40 * vhsInt;
        ctx.drawImage(ctx.canvas, 0, sliceY, width, sliceH, shiftX, sliceY, width, sliceH);
      }

      if (project.background.showVhsOsd !== false) {
        const curT = timeSeconds;
        const h = Math.floor(curT / 3600);
        const m = Math.floor((curT % 3600) / 60);
        const s = Math.floor(curT % 60);
        const timeStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

        ctx.font = 'bold 22px "JetBrains Mono", monospace';
        ctx.fillStyle = `rgba(255, 255, 255, ${0.5 + 0.45 * vhsInt})`;
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 4;
        ctx.fillText(`PLAY ⏩ ${timeStr}`, 40, 50);
        ctx.font = 'bold 15px "JetBrains Mono", monospace';
        ctx.fillText('SP  AUTO HI-FI  VHS-HQ', 40, 78);
      }
      ctx.restore();
    }

    // 2.2 Vignette & Film Grain
    if (project.background.vignetteGrain) {
      ctx.save();
      const vgInt = project.background.vignetteGrainIntensity ?? 0.5;
      const outerRadius = Math.max(width, height) * 0.75;
      const vignetteGrad = ctx.createRadialGradient(
        width / 2, height / 2, outerRadius * (0.6 - vgInt * 0.35),
        width / 2, height / 2, outerRadius
      );
      vignetteGrad.addColorStop(0, 'rgba(0,0,0,0)');
      vignetteGrad.addColorStop(1, `rgba(0, 0, 0, ${Math.min(0.98, 0.4 + 0.55 * vgInt)})`);
      ctx.fillStyle = vignetteGrad;
      ctx.fillRect(0, 0, width, height);

      const grainCount = Math.floor(2500 * vgInt);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.08 + 0.18 * vgInt})`;
      for (let i = 0; i < grainCount; i++) {
        const gx = Math.random() * width;
        const gy = Math.random() * height;
        const gSize = 0.8 + Math.random() * 1.5 * vgInt;
        ctx.fillRect(gx, gy, gSize, gSize);
      }
      ctx.restore();
    }

    // 2.3 Glass Water Droplets
    if (project.background.glassDroplets) {
      ctx.save();
      const gdInt = project.background.glassDropletsIntensity ?? 0.5;
      dropletsRef.current.forEach((d) => {
        let pyRatio = d.y;
        if (isExporting) {
          pyRatio = (d.y + timeSeconds * d.speed * gdInt) % 1.1;
        } else {
          d.y += d.speed * (0.8 + Math.random() * 0.4) * gdInt;
          if (d.y > 1.05) { d.y = -0.05; d.x = Math.random(); }
          pyRatio = d.y;
        }

        const px = d.x * width;
        const py = pyRatio * height;
        const r = d.r * (0.8 + 0.4 * gdInt);

        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${0.4 * d.opacity})`;
        ctx.fill();
      });
      ctx.restore();
    }

    // 3. Audio Waveform Visualizer
    if (project.waveform.enabled) {
      ctx.save();
      ctx.globalAlpha = project.waveform.opacity ?? 1.0;
      const { position, size, style, colorTheme, customColor, barCount, sensitivity } = project.waveform;
      const waveX = (position.x / 100) * width;
      const waveY = (position.y / 100) * height;
      const waveW = (size.width / 100) * width;
      const waveH = (size.height / 100) * height;

      let freqData = new Uint8Array(barCount);
      if (overrideFreqData && overrideFreqData.length > 0) {
        for (let i = 0; i < barCount; i++) {
          const idx = Math.floor((i / barCount) * overrideFreqData.length);
          freqData[i] = overrideFreqData[idx] || 3;
        }
      } else {
        const analyser = getAnalyser();
        const bufferLength = analyser.frequencyBinCount;
        const tempArr = new Uint8Array(bufferLength);
        analyser.getByteFrequencyData(tempArr);

        let maxSignal = 0;
        for (let k = 0; k < bufferLength; k++) {
          if (tempArr[k] > maxSignal) maxSignal = tempArr[k];
        }

        if (maxSignal > 5) {
          for (let i = 0; i < barCount; i++) {
            const sampleIdx = Math.floor((i / barCount) * (bufferLength * 0.75));
            freqData[i] = Math.min(255, (tempArr[sampleIdx] || 0) * (1.2 * sensitivity));
          }
        } else if (isPlaying || getIsVideoExporting()) {
          for (let i = 0; i < barCount; i++) {
            freqData[i] = Math.min(255, Math.max(3, 3 * sensitivity));
          }
        } else {
          const time = Date.now() * 0.004;
          for (let i = 0; i < barCount; i++) {
            const centerDist = 1 - Math.abs((i - barCount / 2) / (barCount / 2));
            const val = 45 + Math.sin(time * 2 + i * 0.2) * 35 + Math.cos(time * 3 + i * 0.3) * 20 + centerDist * 25;
            freqData[i] = Math.min(255, Math.max(10, val * sensitivity));
          }
        }
      }

      const getWaveColor = (index: number, total: number) => {
        if (colorTheme === 'custom' && customColor) return customColor;
        if (colorTheme === 'cyberpunk') return `hsl(${280 + (index / total) * 80}, 90%, 65%)`;
        if (colorTheme === 'sunset') return `hsl(${10 + (index / total) * 45}, 95%, 60%)`;
        if (colorTheme === 'emerald') return `hsl(${150 + (index / total) * 40}, 85%, 55%)`;
        if (colorTheme === 'gold') return `hsl(${40 + (index / total) * 20}, 95%, 60%)`;
        if (colorTheme === 'neon') return `hsl(${180 + (index / total) * 120}, 100%, 60%)`;
        if (colorTheme === 'white') return 'rgba(255, 255, 255, 0.9)';
        return `hsl(${230 + (index / total) * 30}, 85%, 65%)`;
      };

      const startX = waveX - waveW / 2;
      const startY = waveY;

      if (style === 'bars') {
        const barWidth = (waveW / barCount) * 0.65;
        const gap = (waveW / barCount) * 0.35;
        for (let i = 0; i < barCount; i++) {
          const val = freqData[i] / 255;
          const bHeight = Math.max(4, val * waveH);
          const bx = startX + i * (barWidth + gap);
          const by = startY - bHeight / 2;

          ctx.fillStyle = getWaveColor(i, barCount);
          ctx.beginPath();
          ctx.roundRect(bx, by, barWidth, bHeight, barWidth / 2);
          ctx.fill();
        }
      } else if (style === 'line' || style === 'glowLine') {
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        for (let i = 0; i < barCount; i++) {
          const val = freqData[i] / 255;
          const bx = startX + (i / (barCount - 1)) * waveW;
          const by = startY - (val - 0.5) * waveH;
          ctx.lineTo(bx, by);
        }
        ctx.strokeStyle = getWaveColor(barCount / 2, barCount);
        ctx.lineWidth = style === 'glowLine' ? 5 : 3;
        if (style === 'glowLine') {
          ctx.shadowColor = getWaveColor(barCount / 2, barCount);
          ctx.shadowBlur = 15;
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else if (style === 'circle') {
        const radius = waveH / 2;
        ctx.beginPath();
        for (let i = 0; i < barCount; i++) {
          const angle = (i / barCount) * Math.PI * 2;
          const val = freqData[i] / 255;
          const r = radius + val * (radius * 0.8);
          const cx = waveX + Math.cos(angle) * r;
          const cy = waveY + Math.sin(angle) * r;

          if (i === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        }
        ctx.closePath();
        ctx.strokeStyle = getWaveColor(barCount / 2, barCount);
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // CRITICAL: Selection Box & Drag Handles are STRICTLY HIDDEN during export!
      if (!isExporting) {
        const isWaveformActive = hoveredTarget === 'waveform' || draggingTarget === 'waveform' || resizingTarget === 'waveform' || selectedTarget === 'waveform';
        if (isWaveformActive) {
          ctx.strokeStyle = '#6366f1';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.strokeRect(startX - 10, waveY - waveH / 2 - 10, waveW + 20, waveH + 20);
          ctx.setLineDash([]);

          const handleX = startX + waveW + 10;
          const handleY = waveY + waveH / 2 + 10;
          ctx.fillStyle = '#6366f1';
          ctx.beginPath();
          ctx.arc(handleX, handleY, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    // 4. Progress Bar
    if (project.progressBar.enabled) {
      ctx.save();
      ctx.globalAlpha = project.progressBar.opacity ?? 1.0;
      const { position, size, height: pHeight, color } = project.progressBar;
      const pX = (position.x / 100) * width;
      const pY = (position.y / 100) * height;
      const pW = (size.width / 100) * width;
      const totalDur = getCalculatedMasterDuration();
      const curT = timeSeconds;
      const progressRatio = totalDur > 0 ? Math.max(0, Math.min(1, curT / totalDur)) : 0;
      const leftX = pX - pW / 2;

      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.beginPath();
      ctx.roundRect(leftX, pY - pHeight / 2, pW, pHeight, pHeight / 2);
      ctx.fill();

      ctx.fillStyle = color || '#818cf8';
      ctx.beginPath();
      ctx.roundRect(leftX, pY - pHeight / 2, pW * progressRatio, pHeight, pHeight / 2);
      ctx.fill();

      if (!isExporting) {
        const isProgressBarActive = hoveredTarget === 'progressbar' || draggingTarget === 'progressbar' || resizingTarget === 'progressbar' || selectedTarget === 'progressbar';
        if (isProgressBarActive) {
          ctx.strokeStyle = '#6366f1';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.strokeRect(leftX - 8, pY - pHeight / 2 - 8, pW + 16, pHeight + 16);
          ctx.setLineDash([]);

          const handleX = leftX + pW + 8;
          const handleY = pY;
          ctx.fillStyle = '#6366f1';
          ctx.beginPath();
          ctx.arc(handleX, handleY, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    // 5. Channel Watermark
    if (project.watermark.enabled && project.watermark.text) {
      ctx.save();
      const { position, text, fontFamily, fontSize, textColor, opacity, shadowColor, shadowBlur, textAlign: wAlign } = project.watermark;
      const wX = (position.x / 100) * width;
      const wY = (position.y / 100) * height;

      ctx.globalAlpha = opacity ?? 0.85;
      ctx.font = `600 ${fontSize}px "${fontFamily}", sans-serif`;
      ctx.fillStyle = textColor || '#ffffff';
      ctx.textAlign = wAlign || 'left';
      ctx.textBaseline = 'top';

      if (shadowBlur && shadowBlur > 0) {
        ctx.shadowColor = shadowColor || 'rgba(0, 0, 0, 0.8)';
        ctx.shadowBlur = shadowBlur;
      }

      const textMetrics = ctx.measureText(text);
      ctx.fillText(text, wX, wY);

      if (!isExporting) {
        const isWatermarkActive = hoveredTarget === 'watermark' || draggingTarget === 'watermark' || resizingTarget === 'watermark' || selectedTarget === 'watermark';
        if (isWatermarkActive) {
          ctx.strokeStyle = '#6366f1';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.strokeRect(wX - 8, wY - 8, textMetrics.width + 16, fontSize + 16);
          ctx.setLineDash([]);

          const handleX = wX + textMetrics.width + 8;
          const handleY = wY + fontSize / 2;
          ctx.fillStyle = '#6366f1';
          ctx.beginPath();
          ctx.arc(handleX, handleY, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    // 6. Typography (Title & Artist)
    ctx.save();
    let currentTrackIdx = activeTrackIndex;
    if (isExporting && project.tracks.length > 0) {
      const gap = project.trackGap ?? 2;
      let accumulated = 0;
      for (let i = 0; i < project.tracks.length; i++) {
        const dur = trackDurationsRef.current[i] || project.tracks[i].duration || 0;
        if (timeSeconds >= accumulated && timeSeconds < accumulated + dur + gap) {
          currentTrackIdx = i;
          break;
        } else if (timeSeconds >= accumulated) {
          currentTrackIdx = i;
        }
        accumulated += dur + gap;
      }
    }

    const currentTrack = project.tracks[currentTrackIdx] || project.tracks[0];
    const {
      position,
      fontFamily,
      fontSize,
      textColor,
      artistColor,
      shadowColor,
      shadowBlur,
      textAlign,
      displayFormat,
      opacity: textOpacity,
    } = project.typography;

    const tX = (position.x / 100) * width;
    const tY = (position.y / 100) * height;

    ctx.globalAlpha = textOpacity ?? 1.0;
    ctx.textAlign = textAlign || 'center';
    ctx.textBaseline = 'middle';

    if (shadowBlur > 0) {
      ctx.shadowColor = shadowColor || 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = shadowBlur;
    }

    const songTitle = currentTrack ? currentTrack.title : 'Track Title';
    const songArtist = currentTrack ? currentTrack.artist : 'Artist Name';
    const trackNumStr = `0${currentTrackIdx + 1}`.slice(-2);

    let textHeightEstimate = fontSize * 1.5;

    if (displayFormat === 'stacked') {
      ctx.font = `800 ${fontSize}px "${fontFamily}", sans-serif`;
      ctx.fillStyle = textColor;
      ctx.fillText(songTitle, tX, tY - fontSize * 0.4);

      ctx.font = `500 ${Math.round(fontSize * 0.55)}px "${fontFamily}", sans-serif`;
      ctx.fillStyle = artistColor;
      ctx.fillText(songArtist, tX, tY + fontSize * 0.6);

      textHeightEstimate = fontSize * 2.2;
    } else if (displayFormat === 'numbered') {
      const fullText = `${trackNumStr}. ${songTitle} — ${songArtist}`;
      ctx.font = `700 ${fontSize}px "${fontFamily}", sans-serif`;
      ctx.fillStyle = textColor;
      ctx.fillText(fullText, tX, tY);
    } else if (displayFormat === 'korean_classic') {
      const fullText = `${songTitle} / ${songArtist}`;
      ctx.font = `700 ${fontSize}px "${fontFamily}", sans-serif`;
      ctx.fillStyle = textColor;
      ctx.fillText(fullText, tX, tY);
    } else if (displayFormat === 'title_only') {
      ctx.font = `800 ${fontSize}px "${fontFamily}", sans-serif`;
      ctx.fillStyle = textColor;
      ctx.fillText(songTitle, tX, tY);
    } else {
      const fullText = `${songTitle} - ${songArtist}`;
      ctx.font = `700 ${fontSize}px "${fontFamily}", sans-serif`;
      ctx.fillStyle = textColor;
      ctx.fillText(fullText, tX, tY);
    }

    if (!isExporting) {
      const isTextActive = hoveredTarget === 'text' || draggingTarget === 'text' || resizingTarget === 'text' || selectedTarget === 'text';
      if (isTextActive) {
        const boxWidth = 600;
        let boxLeft = tX - boxWidth / 2;
        if (textAlign === 'left') boxLeft = tX;
        if (textAlign === 'right') boxLeft = tX - boxWidth;

        ctx.strokeStyle = '#6366f1';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.strokeRect(boxLeft - 16, tY - textHeightEstimate / 2 - 12, boxWidth + 32, textHeightEstimate + 24);
        ctx.setLineDash([]);

        const handleX = boxLeft + boxWidth + 16;
        const handleY = tY + textHeightEstimate / 2 + 12;
        ctx.fillStyle = '#6366f1';
        ctx.beginPath();
        ctx.arc(handleX, handleY, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }

    ctx.restore();
  };

  // Expose window hooks for offline high-speed rendering
  useEffect(() => {
    (window as any).__preparePlaylistCanvasResources = async () => {
      // Ensure background image is completely loaded
      if (project.background.imageUrl && bgImageRef.current) {
        if (!bgImageRef.current.complete || bgImageRef.current.naturalWidth === 0) {
          await new Promise((res) => {
            if (bgImageRef.current) {
              bgImageRef.current.onload = res;
              bgImageRef.current.onerror = res;
            } else {
              res(null);
            }
          });
        }
      }
    };

    (window as any).__renderPlaylistCanvasFrame = (timeSeconds: number, freqData: Uint8Array, isExporting: boolean = true) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      drawFrame(ctx, 1920, 1080, timeSeconds, freqData, isExporting);
    };

    return () => {
      delete (window as any).__preparePlaylistCanvasResources;
      delete (window as any).__renderPlaylistCanvasFrame;
    };
  }, [project, activeTrackIndex, masterDuration]);

  // Main Canvas Render Loop
  useEffect(() => {
    let animationFrameId: number;

    const render = () => {
      // If video export is in progress, skip live animation frame to prevent frame collision and flickering
      if (getIsVideoExporting()) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = 1920;
      const height = 1080;

      // Update Time if playing
      if (isPlaying) {
        const audioCtx = getAudioContext();
        const dur = getCalculatedMasterDuration();

        let elapsed = 0;
        if (masterBufferRef.current && sourceNodeRef.current && audioCtx.state === 'running') {
          elapsed = audioCtx.currentTime - playbackStartTimeRef.current;
        } else {
          elapsed = (performance.now() - wallClockStartTimeRef.current) / 1000;
        }

        if (elapsed >= dur) {
          updateTime(dur);
          setIsPlaying(false);
          stopAudio();
        } else {
          const nextT = Math.max(0, elapsed);
          currentTimeRef.current = nextT;
          setCurrentTime(nextT);
        }
      }

      // Draw live frame
      drawFrame(ctx, width, height, currentTimeRef.current, undefined, false);

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [project, activeTrackIndex, isPlaying, masterDuration, hoveredTarget, draggingTarget, resizingTarget, selectedTarget]);

  // Handle Mouse Dragging & Resizing
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = ((e.clientX - rect.left) / rect.width) * 100; // 0-100%
    const mouseY = ((e.clientY - rect.top) / rect.height) * 100; // 0-100%

    // Check resize handle clicks first
    if (project.waveform.enabled) {
      const handleX = project.waveform.position.x + project.waveform.size.width / 2;
      const handleY = project.waveform.position.y + project.waveform.size.height / 2;
      if (Math.hypot(mouseX - handleX, mouseY - handleY) < 10) {
        setResizingTarget('waveform');
        setSelectedTarget('waveform');
        resizeStartRef.current = {
          mouseX,
          mouseY,
          initialW: project.waveform.size.width,
          initialH: project.waveform.size.height,
          initialFontSize: 0,
        };
        return;
      }
    }

    if (project.progressBar.enabled) {
      const handleX = project.progressBar.position.x + project.progressBar.size.width / 2;
      const handleY = project.progressBar.position.y;
      if (Math.hypot(mouseX - handleX, mouseY - handleY) < 10) {
        setResizingTarget('progressbar');
        setSelectedTarget('progressbar');
        resizeStartRef.current = {
          mouseX,
          mouseY,
          initialW: project.progressBar.size.width,
          initialH: project.progressBar.height,
          initialFontSize: 0,
        };
        return;
      }
    }

    if (project.watermark.enabled && project.watermark.text) {
      const handleX = project.watermark.position.x + 15;
      const handleY = project.watermark.position.y + 5;
      if (Math.hypot(mouseX - handleX, mouseY - handleY) < 10) {
        setResizingTarget('watermark');
        setSelectedTarget('watermark');
        resizeStartRef.current = {
          mouseX,
          mouseY,
          initialW: 0,
          initialH: 0,
          initialFontSize: project.watermark.fontSize,
        };
        return;
      }
    }

    const textHandleX = project.typography.position.x + 20;
    const textHandleY = project.typography.position.y + 5;
    if (Math.hypot(mouseX - textHandleX, mouseY - textHandleY) < 10) {
      setResizingTarget('text');
      setSelectedTarget('text');
      resizeStartRef.current = {
        mouseX,
        mouseY,
        initialW: 0,
        initialH: 0,
        initialFontSize: project.typography.fontSize,
      };
      return;
    }

    // Detect move target based on proximity
    const targets: Array<{ name: DragTarget; x: number; y: number; dist: number }> = [
      {
        name: 'text',
        x: project.typography.position.x,
        y: project.typography.position.y,
        dist: Math.hypot(mouseX - project.typography.position.x, mouseY - project.typography.position.y),
      },
      {
        name: 'waveform',
        x: project.waveform.position.x,
        y: project.waveform.position.y,
        dist: project.waveform.enabled
          ? Math.hypot(mouseX - project.waveform.position.x, mouseY - project.waveform.position.y)
          : 999,
      },
      {
        name: 'progressbar',
        x: project.progressBar.position.x,
        y: project.progressBar.position.y,
        dist: project.progressBar.enabled
          ? Math.hypot(mouseX - project.progressBar.position.x, mouseY - project.progressBar.position.y)
          : 999,
      },
      {
        name: 'watermark',
        x: project.watermark.position.x,
        y: project.watermark.position.y,
        dist: project.watermark.enabled
          ? Math.hypot(mouseX - project.watermark.position.x, mouseY - project.watermark.position.y)
          : 999,
      },
    ];

    targets.sort((a, b) => a.dist - b.dist);
    const closest = targets[0];

    if (closest && closest.dist < 20) {
      setSelectedTarget(closest.name);
      setDraggingTarget(closest.name);
      setDragOffset({
        x: mouseX - closest.x,
        y: mouseY - closest.y,
      });
    } else {
      setSelectedTarget(null);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = ((e.clientX - rect.left) / rect.width) * 100;
    const mouseY = ((e.clientY - rect.top) / rect.height) * 100;

    if (resizingTarget) {
      const deltaX = (mouseX - resizeStartRef.current.mouseX) * 2;
      const deltaY = (mouseY - resizeStartRef.current.mouseY) * 2;

      if (resizingTarget === 'waveform') {
        const newW = Math.max(10, Math.min(100, Math.round(resizeStartRef.current.initialW + deltaX)));
        const newH = Math.max(5, Math.min(80, Math.round(resizeStartRef.current.initialH + deltaY)));
        onUpdateProject({
          ...project,
          waveform: { ...project.waveform, size: { width: newW, height: newH } },
        });
      } else if (resizingTarget === 'progressbar') {
        const newW = Math.max(10, Math.min(100, Math.round(resizeStartRef.current.initialW + deltaX)));
        onUpdateProject({
          ...project,
          progressBar: { ...project.progressBar, size: { ...project.progressBar.size, width: newW } },
        });
      } else if (resizingTarget === 'text') {
        const newSize = Math.max(16, Math.min(120, Math.round(resizeStartRef.current.initialFontSize + deltaX)));
        onUpdateProject({
          ...project,
          typography: { ...project.typography, fontSize: newSize },
        });
      } else if (resizingTarget === 'watermark') {
        const newSize = Math.max(12, Math.min(80, Math.round(resizeStartRef.current.initialFontSize + deltaX)));
        onUpdateProject({
          ...project,
          watermark: { ...project.watermark, fontSize: newSize },
        });
      }
      return;
    }

    if (draggingTarget) {
      const newX = Math.max(0, Math.min(100, Math.round(mouseX - dragOffset.x)));
      const newY = Math.max(0, Math.min(100, Math.round(mouseY - dragOffset.y)));

      if (draggingTarget === 'text') {
        onUpdateProject({
          ...project,
          typography: { ...project.typography, position: { x: newX, y: newY } },
        });
      } else if (draggingTarget === 'waveform') {
        onUpdateProject({
          ...project,
          waveform: { ...project.waveform, position: { x: newX, y: newY } },
        });
      } else if (draggingTarget === 'progressbar') {
        onUpdateProject({
          ...project,
          progressBar: { ...project.progressBar, position: { x: newX, y: newY } },
        });
      } else if (draggingTarget === 'watermark') {
        onUpdateProject({
          ...project,
          watermark: { ...project.watermark, position: { x: newX, y: newY } },
        });
      }
    } else {
      // Hover detection
      const targets = [
        { name: 'text' as DragTarget, dist: Math.hypot(mouseX - project.typography.position.x, mouseY - project.typography.position.y) },
        { name: 'waveform' as DragTarget, dist: project.waveform.enabled ? Math.hypot(mouseX - project.waveform.position.x, mouseY - project.waveform.position.y) : 999 },
        { name: 'progressbar' as DragTarget, dist: project.progressBar.enabled ? Math.hypot(mouseX - project.progressBar.position.x, mouseY - project.progressBar.position.y) : 999 },
        { name: 'watermark' as DragTarget, dist: project.watermark.enabled ? Math.hypot(mouseX - project.watermark.position.x, mouseY - project.watermark.position.y) : 999 },
      ];
      targets.sort((a, b) => a.dist - b.dist);
      if (targets[0].dist < 15) {
        setHoveredTarget(targets[0].name);
      } else {
        setHoveredTarget(null);
      }
    }
  };

  const handleMouseUp = () => {
    setDraggingTarget(null);
    setResizingTarget(null);
  };

  return (
    <div className="flex flex-col gap-4 bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-6 shadow-2xl">
      {/* Header Info */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400">
            <Sparkles className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              미리보기 화면
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadThumbnail}
            className="px-3 py-1.5 text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl flex items-center gap-1.5 transition border border-zinc-700/60 cursor-pointer shadow-sm"
            title="현재 캔버스 화면을 1080p 고화질 썸네일 이미지(PNG)로 저장"
          >
            <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
            <span>지금 화면 썸네일 저장</span>
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-3 py-1.5 text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl flex items-center gap-1.5 transition border border-zinc-700/60 cursor-pointer shadow-sm"
            title={isFullscreen ? "전체화면 해제" : "전체화면으로 보기"}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-indigo-400" /> : <Maximize2 className="w-3.5 h-3.5 text-indigo-400" />}
            <span>{isFullscreen ? "전체화면 해제" : "전체화면"}</span>
          </button>
        </div>
      </div>

      {/* Main 16:9 Canvas Stage */}
      <div
        ref={containerRef}
        className="relative w-full aspect-video bg-black rounded-xl overflow-hidden shadow-inner cursor-grab active:cursor-grabbing border border-zinc-800 group"
      >
        <canvas
          ref={canvasRef}
          width={1920}
          height={1080}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className="w-full h-full object-contain"
        />

        {/* Floating Controls Overlay */}
        <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity bg-zinc-950/85 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-zinc-700/60 text-xs text-zinc-300 flex items-center gap-2 z-20 shadow-lg">
          <button
            type="button"
            onClick={handleDownloadThumbnail}
            className="flex items-center gap-1 hover:text-white transition px-1.5 py-0.5 rounded cursor-pointer"
            title="현재 화면 썸네일 저장"
          >
            <Download className="w-3.5 h-3.5 text-indigo-400" />
            <span className="font-medium">썸네일 저장</span>
          </button>
          <div className="w-px h-3.5 bg-zinc-700" />
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex items-center gap-1 hover:text-white transition px-1.5 py-0.5 rounded cursor-pointer"
            title={isFullscreen ? "전체화면 해제" : "전체화면"}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-indigo-400" /> : <Maximize2 className="w-3.5 h-3.5 text-indigo-400" />}
            <span className="font-medium">{isFullscreen ? "축소" : "전체화면"}</span>
          </button>
        </div>

        {/* Floating Canvas Drag Hint */}
        <div className="absolute top-3 left-3 opacity-0 group-hover:opacity-100 transition-opacity bg-zinc-950/80 backdrop-blur-md px-3 py-1.5 rounded-xl border border-zinc-700/50 text-xs text-zinc-300 flex items-center gap-2 pointer-events-none z-10">
          <Layers className="w-3.5 h-3.5 text-indigo-400" />
          <span>텍스트 / 파형 위치 마우스 드래그</span>
        </div>
      </div>

      {/* Interactive Player Controls */}
      <div className="flex flex-col gap-3 bg-zinc-950/60 p-4 rounded-xl border border-zinc-800">
        {/* Track Title + Progress Bar */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <div className="font-semibold text-zinc-200 truncate max-w-[70%]">
              <span className="text-indigo-400 mr-2">Track {activeTrackIndex + 1}/{project.tracks.length}</span>
              {project.tracks[activeTrackIndex]?.title || 'No Track'} — {project.tracks[activeTrackIndex]?.artist || ''}
            </div>
            <div className="font-mono text-zinc-400">
              {formatTimeSeconds(currentTime)} / {formatTimeSeconds(getCalculatedMasterDuration())}
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={getCalculatedMasterDuration()}
            step={0.1}
            value={currentTime}
            onChange={(e) => handleSeek(parseFloat(e.target.value))}
            className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
          />
        </div>

        {/* Control Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={goToPrevTrack}
              disabled={project.tracks.length === 0}
              className="p-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 transition text-zinc-200 cursor-pointer"
              title="이전 곡 (<)"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              onClick={togglePlay}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 transition text-white font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/30 cursor-pointer"
              title={isPlaying ? "일시정지" : "미리보기 재생"}
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              <span>{isPlaying ? '일시정지' : '미리보기 재생'}</span>
            </button>

            <button
              onClick={handleStop}
              className="p-2.5 rounded-lg bg-zinc-800 hover:bg-red-900/60 hover:text-red-300 transition text-zinc-300 border border-zinc-700/50 cursor-pointer"
              title="정지 (처음 위치로 이동)"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>

            <button
              onClick={goToNextTrack}
              disabled={project.tracks.length === 0}
              className="p-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 transition text-zinc-200 cursor-pointer"
              title="다음 곡 (>)"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Action Buttons Right Side */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadThumbnail}
              className="px-3 py-2 text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl flex items-center gap-1.5 transition border border-zinc-700/50 cursor-pointer"
              title="현재 미리보기 화면을 1080p 고화질 썸네일 이미지(PNG)로 다운로드"
            >
              <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
              <span>지금 화면 썸네일 저장</span>
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl transition border border-zinc-700/50 cursor-pointer"
              title={isFullscreen ? "전체화면 해제" : "전체화면 보기"}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4 text-indigo-400" /> : <Maximize2 className="w-4 h-4 text-indigo-400" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
