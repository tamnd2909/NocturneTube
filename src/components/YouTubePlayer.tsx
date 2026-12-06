import { useEffect, useRef, useState } from 'react';
import {
  Heart,
  Moon,
  Pause,
  Play,
  SkipForward,
  Timer,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  ExternalLink,
  SunMoon,
  Power,
} from 'lucide-react';
import type { SleepEndAction, SleepSettings, VideoItem } from '../types';
import {
  formatCountdown,
  formatDurationSeconds,
  formatViewCount,
} from '../utils/format';
import { backgroundAudio } from '../utils/backgroundAudio';

interface YTPlayerInstance {
  destroy: () => void;
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getPlayerState: () => number;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement | string,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeAPI(): Promise<YTNamespace> {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    const timeout = window.setTimeout(() => {
      reject(new Error('YouTube IFrame API load timeout'));
    }, 8000);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (prevReady) prevReady();
      if (window.YT) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube API unavailable'));
      }
    };

    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

interface YouTubePlayerProps {
  video: VideoItem;
  startAtSeconds?: number;
  isFavorite: boolean;
  onToggleFavorite: (video: VideoItem) => void;
  onVideoEnded: () => void;
  onProgressUpdate?: (videoId: string, seconds: number) => void;
  sleepSettings: SleepSettings;
  onUpdateSleepSettings: (patch: Partial<SleepSettings>) => void;
  timerRemainingSeconds: number | null;
  timerMode: 'minutes' | 'after_video' | null;
  timerEndAction: SleepEndAction;
  onOpenSleepPanel: () => void;
  hasNextVideo: boolean;
  onPlayNext: () => void;
  externalPauseSignal: number;
  externalTogglePlaySignal?: number;
  volumeMultiplier: number; // 0.0 to 1.0 (used for smooth sleep fade-out)
  onTurnScreenOff: () => void;
  onPlaybackChange?: (playing: boolean) => void;
}

export function YouTubePlayer({
  video,
  startAtSeconds = 0,
  isFavorite,
  onToggleFavorite,
  onVideoEnded,
  onProgressUpdate,
  sleepSettings,
  onUpdateSleepSettings,
  timerRemainingSeconds,
  timerMode,
  onOpenSleepPanel,
  hasNextVideo,
  onPlayNext,
  externalPauseSignal,
  externalTogglePlaySignal = 0,
  volumeMultiplier,
  onTurnScreenOff,
  onPlaybackChange,
}: YouTubePlayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const currentVideoIdRef = useRef<string>(video.id);
  const onVideoEndedRef = useRef(onVideoEnded);
  const onProgressRef = useRef(onProgressUpdate);
  const onPlayNextRef = useRef(onPlayNext);
  const onPlaybackChangeRef = useRef(onPlaybackChange);
  const manualPauseRef = useRef(false);

  const [apiFallback, setApiFallback] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [baseVolume, setBaseVolume] = useState(85);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(startAtSeconds);
  const [duration, setDuration] = useState(video.durationSeconds || 0);

  onVideoEndedRef.current = onVideoEnded;
  onProgressRef.current = onProgressUpdate;
  onPlayNextRef.current = onPlayNext;
  onPlaybackChangeRef.current = onPlaybackChange;

  // Initialize YT.Player once
  useEffect(() => {
    let cancelled = false;
    let instance: YTPlayerInstance | null = null;

    loadYouTubeIframeAPI()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.className = 'w-full h-full';
        hostRef.current.appendChild(mountNode);

        instance = new YT.Player(mountNode, {
          videoId: currentVideoIdRef.current,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            start: startAtSeconds > 5 ? Math.floor(startAtSeconds) : 0,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              playerRef.current = event.target;
              setPlayerReady(true);
              manualPauseRef.current = false;
              const d = event.target.getDuration();
              if (d > 0) setDuration(d);
              event.target.setVolume(Math.round(baseVolume * volumeMultiplier));
              backgroundAudio.startKeepAlive();
              backgroundAudio.setPlaybackState('playing');
              onPlaybackChangeRef.current?.(true);
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;
              if (state === 1) {
                manualPauseRef.current = false;
                setIsPlaying(true);
                const d = event.target.getDuration();
                if (d > 0) setDuration(d);
                backgroundAudio.startKeepAlive();
                backgroundAudio.setPlaybackState('playing');
                onPlaybackChangeRef.current?.(true);
              } else if (state === 2) {
                // If browser/YouTube embed auto-paused when screen turned off or tab hidden, attempt immediate resume
                if (document.visibilityState === 'hidden' && !manualPauseRef.current) {
                  try {
                    event.target.playVideo();
                    backgroundAudio.startKeepAlive();
                    return;
                  } catch {
                    // ignore
                  }
                }
                setIsPlaying(false);
                backgroundAudio.stopKeepAlive();
                backgroundAudio.setPlaybackState('paused');
                onPlaybackChangeRef.current?.(false);
              } else if (state === 0) {
                setIsPlaying(false);
                backgroundAudio.stopKeepAlive();
                backgroundAudio.setPlaybackState('none');
                onPlaybackChangeRef.current?.(false);
                onVideoEndedRef.current();
              }
            },
            onError: () => {
              if (!cancelled) {
                setApiFallback(true);
              }
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setApiFallback(true);
        }
      });

    return () => {
      cancelled = true;
      backgroundAudio.stopKeepAlive();
      backgroundAudio.setPlaybackState('none');
      onPlaybackChangeRef.current?.(false);
      if (instance) {
        try {
          instance.destroy();
        } catch {
          // ignore
        }
      }
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load new video when video.id changes
  useEffect(() => {
    if (currentVideoIdRef.current === video.id) return;
    currentVideoIdRef.current = video.id;
    setCurrentTime(startAtSeconds);
    setDuration(video.durationSeconds || 0);

    if (playerRef.current && playerReady && !apiFallback) {
      try {
        manualPauseRef.current = false;
        playerRef.current.loadVideoById(
          video.id,
          startAtSeconds > 5 ? Math.floor(startAtSeconds) : 0
        );
        playerRef.current.setVolume(Math.round(baseVolume * volumeMultiplier));
        setIsPlaying(true);
        backgroundAudio.startKeepAlive();
        onPlaybackChangeRef.current?.(true);
      } catch {
        setApiFallback(true);
      }
    }
  }, [video.id, video.durationSeconds, startAtSeconds, playerReady, apiFallback, baseVolume, volumeMultiplier]);

  // Register MediaSession metadata & lock-screen playback handlers
  useEffect(() => {
    backgroundAudio.updateMediaSessionMetadata(video, {
      onPlay: () => {
        manualPauseRef.current = false;
        playerRef.current?.playVideo();
        backgroundAudio.startKeepAlive();
      },
      onPause: () => {
        manualPauseRef.current = true;
        playerRef.current?.pauseVideo();
        backgroundAudio.stopKeepAlive();
      },
      onNext: hasNextVideo ? () => onPlayNextRef.current() : undefined,
      onSeekBackward: () => {
        if (!playerRef.current) return;
        const pos = playerRef.current.getCurrentTime();
        playerRef.current.seekTo(Math.max(0, pos - 10), true);
      },
      onSeekForward: () => {
        if (!playerRef.current) return;
        const pos = playerRef.current.getCurrentTime();
        playerRef.current.seekTo(pos + 10, true);
      },
      onSeekTo: (time) => {
        playerRef.current?.seekTo(time, true);
      },
    });
  }, [video, hasNextVideo]);

  // Keep audio playing when page becomes hidden / screen locks
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && !manualPauseRef.current) {
        backgroundAudio.startKeepAlive();
        window.setTimeout(() => {
          if (playerRef.current && !manualPauseRef.current) {
            try {
              const st = playerRef.current.getPlayerState();
              if (st === 2 || st === -1) {
                playerRef.current.playVideo();
              }
            } catch {
              // ignore
            }
          }
        }, 300);
        window.setTimeout(() => {
          if (playerRef.current && !manualPauseRef.current) {
            try {
              const st = playerRef.current.getPlayerState();
              if (st === 2) {
                playerRef.current.playVideo();
              }
            } catch {
              // ignore
            }
          }
        }, 900);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  // Apply volume & sleep fade multiplier
  useEffect(() => {
    if (!playerRef.current || !playerReady) return;
    try {
      if (isMuted) {
        playerRef.current.mute();
      } else {
        playerRef.current.unMute();
        playerRef.current.setVolume(Math.max(0, Math.min(100, Math.round(baseVolume * volumeMultiplier))));
      }
    } catch {
      // ignore
    }
  }, [baseVolume, volumeMultiplier, isMuted, playerReady]);

  // Pause immediately when sleep timer expires
  useEffect(() => {
    if (externalPauseSignal === 0) return;
    manualPauseRef.current = true;
    backgroundAudio.stopKeepAlive();
    backgroundAudio.setPlaybackState('paused');
    onPlaybackChangeRef.current?.(false);
    if (playerRef.current && playerReady) {
      try {
        playerRef.current.pauseVideo();
        setIsPlaying(false);
      } catch {
        // ignore
      }
    }
  }, [externalPauseSignal, playerReady]);

  // External Play/Pause toggle (e.g., from ScreenOffOverlay)
  useEffect(() => {
    if (externalTogglePlaySignal === 0) return;
    if (!playerRef.current || !playerReady) return;
    try {
      const state = playerRef.current.getPlayerState();
      if (state === 1) {
        manualPauseRef.current = true;
        playerRef.current.pauseVideo();
      } else {
        manualPauseRef.current = false;
        playerRef.current.playVideo();
        backgroundAudio.startKeepAlive();
      }
    } catch {
      // ignore
    }
  }, [externalTogglePlaySignal, playerReady]);

  // Poll playback progress every second
  useEffect(() => {
    if (!playerReady || apiFallback) return;
    const interval = window.setInterval(() => {
      if (!playerRef.current) return;
      try {
        const pos = playerRef.current.getCurrentTime();
        const dur = playerRef.current.getDuration();
        if (Number.isFinite(pos)) {
          setCurrentTime(pos);
          if (pos > 3 && onProgressRef.current) {
            onProgressRef.current(currentVideoIdRef.current, Math.floor(pos));
          }
          if (Number.isFinite(dur) && dur > 0) {
            backgroundAudio.setPositionState(dur, pos);
          }
        }
        if (Number.isFinite(dur) && dur > 0) {
          setDuration(dur);
        }
      } catch {
        // ignore
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [playerReady, apiFallback]);

  const togglePlayPause = () => {
    if (!playerRef.current || !playerReady) return;
    try {
      if (isPlaying) {
        manualPauseRef.current = true;
        playerRef.current.pauseVideo();
      } else {
        manualPauseRef.current = false;
        playerRef.current.playVideo();
        backgroundAudio.startKeepAlive();
      }
    } catch {
      // ignore
    }
  };

  const handleSeek = (seconds: number) => {
    if (!playerRef.current || !playerReady) return;
    try {
      playerRef.current.seekTo(seconds, true);
      setCurrentTime(seconds);
    } catch {
      // ignore
    }
  };

  const showAudioVeil = sleepSettings.enabled && sleepSettings.hideVideoVisuals;
  const effectiveDuration = duration > 0 ? duration : video.durationSeconds || 0;
  const progressPercent =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  return (
    <section aria-label="Trình phát video YouTube" className="w-full">
      {/* Video Frame Container */}
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/[0.08] bg-black">
        {apiFallback ? (
          <iframe
            key={video.id}
            src={`https://www.youtube.com/embed/${video.id}?autoplay=1&rel=0`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        ) : (
          <div ref={hostRef} className="h-full w-full" />
        )}

        {/* Sleep Mode Visual Dimming Layer over video if enabled without hiding completely */}
        {sleepSettings.enabled && !showAudioVeil && (
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              backgroundColor: sleepSettings.warmTint
                ? `rgba(28, 16, 6, ${Math.min(0.85, sleepSettings.dimLevel / 100)})`
                : `rgba(5, 7, 11, ${Math.min(0.85, sleepSettings.dimLevel / 100)})`,
            }}
          />
        )}

        {/* Audio-Focus Nocturnal Veil when Sleep Mode hides bright video visuals */}
        {showAudioVeil && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-between bg-[#07080D]/98 px-6 py-8 text-center">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-300/80">
              <SunMoon className="h-4 w-4" />
              <span>Chế độ ngủ · Chỉ phát âm thanh để bảo vệ mắt</span>
            </div>

            <div className="max-w-xl space-y-3">
              <h2 className="font-display text-lg font-semibold text-amber-50/90 sm:text-xl line-clamp-2">
                {video.title}
              </h2>
              <p className="text-sm text-slate-400">{video.channelName}</p>

              {(timerRemainingSeconds !== null || timerMode === 'after_video') && (
                <div className="pt-2">
                  <span className="font-mono-nums inline-flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-sm font-medium text-amber-300">
                    <Timer className="h-4 w-4" />
                    {timerMode === 'after_video'
                      ? 'Sẽ tắt sau khi hết video này'
                      : `Tự động tắt sau ${formatCountdown(timerRemainingSeconds ?? 0)}`}
                  </span>
                </div>
              )}
            </div>

            <div className="flex w-full max-w-md flex-col gap-3">
              {!apiFallback && effectiveDuration > 0 && (
                <div className="flex items-center gap-3 text-xs text-slate-400 font-mono-nums">
                  <span>{formatDurationSeconds(currentTime)}</span>
                  <input
                    type="range"
                    min={0}
                    max={effectiveDuration}
                    value={currentTime}
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    aria-label="Tua thời gian video"
                    className="h-1.5 flex-1 cursor-pointer accent-amber-400"
                  />
                  <span>{formatDurationSeconds(effectiveDuration)}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3">
                {!apiFallback && (
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/10 bg-white/[0.06] px-4 py-2 text-sm font-medium text-amber-100 transition-colors hover:bg-white/[0.12] whitespace-nowrap shrink-0"
                  >
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    <span>{isPlaying ? 'Tạm dừng' : 'Tiếp tục phát'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onUpdateSleepSettings({ hideVideoVisuals: false })}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/10 bg-transparent px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                >
                  <Eye className="h-4 w-4" />
                  <span>Hiện lại hình ảnh</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Video Metadata & Controls Row */}
      <div className="mt-4 flex flex-col gap-4 border-b border-white/[0.07] pb-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-1.5">
            <h1 className="font-display text-lg font-semibold leading-snug text-slate-100 sm:text-xl text-balance">
              {video.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-400">
              <span className="font-medium text-slate-200">{video.channelName}</span>
              {video.views > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-nums">{formatViewCount(video.views)}</span>
                </>
              )}
              {video.uploadedAgo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{video.uploadedAgo}</span>
                </>
              )}
              {video.durationText && video.durationText !== '0:00' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-nums">{video.durationText}</span>
                </>
              )}
            </div>
          </div>

          {/* Primary Video Action Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(video)}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isFavorite
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                  : 'border-white/[0.09] bg-[#141822] text-slate-200 hover:bg-[#1C2130]'
              }`}
            >
              <Heart className={`h-4 w-4 ${isFavorite ? 'fill-rose-400 text-rose-400' : ''}`} />
              <span>{isFavorite ? 'Đã thích' : 'Yêu thích'}</span>
            </button>

            <button
              type="button"
              onClick={onTurnScreenOff}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/12 px-3.5 py-2 text-sm font-medium text-amber-200 transition-colors hover:bg-amber-500/20 whitespace-nowrap shrink-0"
              title="Tắt đen màn hình mà vẫn nghe tiếng liên tục"
            >
              <Power className="h-4 w-4 text-amber-400" />
              <span>Tắt màn hình</span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateSleepSettings({ enabled: !sleepSettings.enabled })}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                sleepSettings.enabled
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'border-white/[0.09] bg-[#141822] text-slate-200 hover:bg-[#1C2130]'
              }`}
            >
              <Moon className="h-4 w-4" />
              <span>{sleepSettings.enabled ? 'Đang bật chế độ ngủ' : 'Chế độ ngủ'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenSleepPanel}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                timerRemainingSeconds !== null || timerMode === 'after_video'
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'border-white/[0.09] bg-[#141822] text-slate-200 hover:bg-[#1C2130]'
              }`}
            >
              <Timer className="h-4 w-4" />
              {timerMode === 'after_video' ? (
                <span>Tắt hết video</span>
              ) : timerRemainingSeconds !== null ? (
                <span className="font-mono-nums">{formatCountdown(timerRemainingSeconds)}</span>
              ) : (
                <span>Hẹn giờ tắt</span>
              )}
            </button>

            {hasNextVideo && (
              <button
                type="button"
                onClick={onPlayNext}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#141822] px-3.5 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-[#1C2130] whitespace-nowrap shrink-0"
                title="Phát video tiếp theo"
              >
                <SkipForward className="h-4 w-4" />
                <span>Tiếp theo</span>
              </button>
            )}

            <a
              href={video.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#141822] px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-[#1C2130] hover:text-white whitespace-nowrap shrink-0"
              title="Mở video trên trang gốc YouTube"
            >
              <ExternalLink className="h-4 w-4" />
              <span className="hidden sm:inline">YouTube</span>
            </a>
          </div>
        </div>

        {/* Fine Playback & Volume Bar */}
        {!apiFallback && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-white/[0.06] bg-[#11141D] px-4 py-2.5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={togglePlayPause}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-white/[0.08] text-slate-100 transition-colors hover:bg-white/[0.15]"
                aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <span className="font-mono-nums text-xs text-slate-400">
                {formatDurationSeconds(currentTime)} / {formatDurationSeconds(effectiveDuration)}
              </span>
              <div className="hidden h-1 w-28 overflow-hidden rounded-full bg-white/[0.08] sm:block">
                <div
                  className="h-full bg-amber-400/80 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-4">
              {sleepSettings.enabled && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSleepSettings({ hideVideoVisuals: !sleepSettings.hideVideoVisuals })
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300/90 hover:text-amber-200 whitespace-nowrap shrink-0"
                >
                  {sleepSettings.hideVideoVisuals ? (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      <span>Hiện hình</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Chỉ nghe âm thanh</span>
                    </>
                  )}
                </button>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsMuted((prev) => !prev)}
                  className="text-slate-300 hover:text-white"
                  aria-label={isMuted ? 'Bật tiếng' : 'Tắt tiếng'}
                >
                  {isMuted || baseVolume === 0 ? (
                    <VolumeX className="h-4 w-4 text-slate-400" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={isMuted ? 0 : baseVolume}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBaseVolume(val);
                    if (val > 0 && isMuted) setIsMuted(false);
                  }}
                  aria-label="Âm lượng"
                  className="h-1.5 w-24 cursor-pointer accent-amber-400"
                />
                <span className="font-mono-nums w-9 text-right text-xs text-slate-400">
                  {isMuted ? 0 : Math.round(baseVolume * volumeMultiplier)}%
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
