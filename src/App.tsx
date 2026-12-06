import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Heart,
  History,
  LockOpen,
  Moon,
  Search,
  Timer,
  Tv,
  X,
  RotateCcw,
  Power,
} from 'lucide-react';
import type {
  ActiveTab,
  FavoriteEntry,
  HistoryEntry,
  SleepEndAction,
  SleepSettings,
  VideoItem,
} from './types';
import { useLocalStorage } from './hooks/useLocalStorage';
import { formatCountdown } from './utils/format';
import { backgroundAudio } from './utils/backgroundAudio';
import {
  fetchDiscoverViaOembedFallback,
  lookupDirectYouTubeUrl,
  normalizeVietnameseText,
  safeFetchApiJson,
} from './utils/youtubeClient';
import { YouTubePlayer } from './components/YouTubePlayer';
import { SleepPanel } from './components/SleepPanel';
import { ScreenOffOverlay } from './components/ScreenOffOverlay';
import { VideoCard } from './components/VideoCard';
import { VideoThumbnail } from './components/VideoThumbnail';
import { FavoritesView, HistoryView } from './components/LibraryView';

const TOPIC_TABS = [
  { id: 'all', label: 'Đề xuất' },
  { id: 'sleep', label: 'Dễ ngủ' },
  { id: 'lofi', label: 'Lofi Chill' },
  { id: 'nature', label: 'Thiên nhiên' },
  { id: 'podcast', label: 'Podcast đêm' },
  { id: 'acoustic', label: 'Acoustic' },
];

const DEFAULT_SLEEP_SETTINGS: SleepSettings = {
  enabled: false,
  dimLevel: 55,
  warmTint: true,
  hideVideoVisuals: false,
  lockScreenTap: false,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('discover');
  const [topic, setTopic] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState<string | null>(null);

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [startAtSeconds, setStartAtSeconds] = useState(0);
  const [upNext, setUpNext] = useState<VideoItem[]>([]);
  const [autoPlayNext, setAutoPlayNext] = useState(true);

  const [favorites, setFavorites] = useLocalStorage<FavoriteEntry[]>('nocturnetube_favorites', []);
  const [history, setHistory] = useLocalStorage<HistoryEntry[]>('nocturnetube_history', []);
  const [sleepSettings, setSleepSettings] = useLocalStorage<SleepSettings>(
    'nocturnetube_sleep_settings',
    DEFAULT_SLEEP_SETTINGS
  );

  const [isSleepPanelOpen, setIsSleepPanelOpen] = useState(false);
  const [isScreenOff, setIsScreenOff] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [timerMode, setTimerMode] = useState<'minutes' | 'after_video' | null>(null);
  const [timerRemainingSeconds, setTimerRemainingSeconds] = useState<number | null>(null);
  const [timerEndAction, setTimerEndAction] = useState<SleepEndAction>('fade_pause');
  const [externalPauseSignal, setExternalPauseSignal] = useState(0);
  const [externalTogglePlaySignal, setExternalTogglePlaySignal] = useState(0);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const noticeTimeoutRef = useRef<number | null>(null);
  const sleepDeadlineRef = useRef<number | null>(null);
  const lastSavedProgressRef = useRef<Record<string, number>>({});
  const resultsSectionRef = useRef<HTMLElement | null>(null);

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.id)), [favorites]);

  const showNotice = useCallback((message: string) => {
    setStatusNotice(message);
    if (noticeTimeoutRef.current) {
      window.clearTimeout(noticeTimeoutRef.current);
    }
    noticeTimeoutRef.current = window.setTimeout(() => {
      setStatusNotice(null);
    }, 4500);
  }, []);

  // Load discovery or search results from backend YouTube route
  const loadDiscoverTopic = useCallback(async (selectedTopic: string) => {
    setLoadingVideos(true);
    setFetchError(null);
    try {
      const data = await safeFetchApiJson<{ videos?: VideoItem[] }>(
        `/api/youtube/discover?topic=${encodeURIComponent(selectedTopic)}`
      );
      setVideos(data.videos || []);
    } catch (err) {
      try {
        const fallbackVideos = await fetchDiscoverViaOembedFallback(selectedTopic);
        if (fallbackVideos.length > 0) {
          setVideos(fallbackVideos);
          setFetchError(null);
          return;
        }
      } catch {
        // ignore fallback failure
      }
      setFetchError(err instanceof Error ? err.message : 'Lỗi kết nối YouTube.');
    } finally {
      setLoadingVideos(false);
    }
  }, []);

  const executeSearch = useCallback(
    async (query: string) => {
      const trimmed = query.trim();
      setActiveTab('discover');
      if (!trimmed) {
        setActiveQuery(null);
        showNotice('Hãy nhập từ khóa hoặc dán link YouTube vào ô tìm kiếm.');
        return;
      }
      setActiveQuery(trimmed);
      setLoadingVideos(true);
      setFetchError(null);

      // Scroll results into view if user is currently watching a video above the fold
      window.setTimeout(() => {
        resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);

      try {
        const data = await safeFetchApiJson<{ videos?: VideoItem[] }>(
          `/api/youtube/search?q=${encodeURIComponent(trimmed)}`
        );
        setVideos(data.videos || []);
      } catch (err) {
        try {
          const directVideo = await lookupDirectYouTubeUrl(trimmed);
          if (directVideo) {
            setVideos([directVideo]);
            setFetchError(null);
            return;
          }

          // If backend search API is unavailable (e.g. static preview), search across all oEmbed-fetched videos + library
          if (err instanceof Error && err.message === 'STATIC_HTML_FALLBACK') {
            const seedBatches = await Promise.all(
              ['all', 'sleep', 'lofi', 'nature', 'acoustic'].map((t) =>
                fetchDiscoverViaOembedFallback(t)
              )
            );
            const poolMap = new Map<string, VideoItem>();
            for (const item of [...favorites, ...history, ...videos, ...seedBatches.flat()]) {
              if (!poolMap.has(item.id)) poolMap.set(item.id, item);
            }
            const needle = normalizeVietnameseText(trimmed);
            const tokens = needle.split(/\s+/).filter(Boolean);
            const matched = Array.from(poolMap.values()).filter((item) => {
              const hay = normalizeVietnameseText(`${item.title} ${item.channelName}`);
              return tokens.every((tok) => hay.includes(tok));
            });
            if (matched.length > 0) {
              setVideos(matched);
              setFetchError(null);
              return;
            }
            setFetchError(
              'Môi trường xem trước hiện chưa kết nối máy chủ tìm kiếm YouTube. Bạn có thể dán trực tiếp link hoặc mã video YouTube vào ô tìm kiếm để xem ngay.'
            );
            return;
          }
        } catch {
          // ignore fallback error
        }
        setFetchError(err instanceof Error ? err.message : 'Lỗi kết nối khi tìm kiếm YouTube.');
      } finally {
        setLoadingVideos(false);
      }
    },
    [favorites, history, videos]
  );

  useEffect(() => {
    if (activeQuery === null) {
      loadDiscoverTopic(topic);
    }
  }, [topic, activeQuery, loadDiscoverTopic]);

  // Wall-clock accurate Sleep Timer (stays accurate even if browser throttles background intervals)
  useEffect(() => {
    if (timerMode !== 'minutes' || sleepDeadlineRef.current === null) return;

    const syncRemaining = () => {
      const deadline = sleepDeadlineRef.current;
      if (deadline === null) return;
      const remaining = Math.ceil((deadline - Date.now()) / 1000);
      if (remaining <= 0) {
        sleepDeadlineRef.current = null;
        setTimerMode(null);
        setTimerRemainingSeconds(null);
        setExternalPauseSignal((s) => s + 1);
        backgroundAudio.releaseWakeLock();
        showNotice('Đã tạm dừng phát video theo hẹn giờ ngủ.');
      } else {
        setTimerRemainingSeconds(remaining);
      }
    };

    syncRemaining();
    const interval = window.setInterval(syncRemaining, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncRemaining();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timerMode, showNotice]);

  // Manage Screen Wake Lock during Screen-Off blackout listening so OS/browser never kills YouTube audio
  useEffect(() => {
    if (isScreenOff && isVideoPlaying) {
      backgroundAudio.acquireWakeLock();
    } else {
      backgroundAudio.releaseWakeLock();
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isScreenOff && isVideoPlaying) {
        backgroundAudio.acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isScreenOff, isVideoPlaying]);

  // Calculate gentle fade-out volume multiplier during final 12 seconds
  const volumeMultiplier = useMemo(() => {
    if (
      timerMode === 'minutes' &&
      timerEndAction === 'fade_pause' &&
      timerRemainingSeconds !== null &&
      timerRemainingSeconds <= 12
    ) {
      return Math.max(0.05, timerRemainingSeconds / 12);
    }
    return 1;
  }, [timerMode, timerEndAction, timerRemainingSeconds]);

  const recordHistory = useCallback(
    (video: VideoItem, resumeSec = 0) => {
      setHistory((prev) => {
        const existing = prev.find((h) => h.id === video.id);
        const filtered = prev.filter((h) => h.id !== video.id);
        const nextEntry: HistoryEntry = {
          ...video,
          watchedAt: Date.now(),
          lastPositionSeconds: resumeSec || existing?.lastPositionSeconds || 0,
        };
        return [nextEntry, ...filtered].slice(0, 100);
      });
    },
    [setHistory]
  );

  const handlePlayVideo = useCallback(
    async (video: VideoItem, resumeSeconds = 0, customQueue?: VideoItem[]) => {
      setActiveVideo(video);
      setStartAtSeconds(resumeSeconds);
      recordHistory(video, resumeSeconds);

      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (customQueue) {
        setUpNext(customQueue.filter((item) => item.id !== video.id));
        return;
      }

      // Immediately populate upNext from current visible list, then enrich from YouTube related endpoint
      const localCandidates = videos.filter((v) => v.id !== video.id).slice(0, 8);
      setUpNext(localCandidates);

      try {
        const data = await safeFetchApiJson<{ related?: VideoItem[] }>(
          `/api/youtube/video/${encodeURIComponent(video.id)}`,
          0
        );
        if (Array.isArray(data.related) && data.related.length > 0) {
          setUpNext(data.related);
        }
      } catch {
        // Keep localCandidates silently if related lookup fails
      }
    },
    [recordHistory, videos]
  );

  const handleProgressUpdate = useCallback(
    (videoId: string, seconds: number) => {
      const prevSaved = lastSavedProgressRef.current[videoId] || 0;
      if (Math.abs(seconds - prevSaved) < 5) return;
      lastSavedProgressRef.current[videoId] = seconds;
      setHistory((prev) =>
        prev.map((entry) =>
          entry.id === videoId ? { ...entry, lastPositionSeconds: seconds } : entry
        )
      );
    },
    [setHistory]
  );

  const handleToggleFavorite = useCallback(
    (video: VideoItem) => {
      setFavorites((prev) => {
        const exists = prev.some((f) => f.id === video.id);
        if (exists) {
          showNotice('Đã bỏ video khỏi mục yêu thích.');
          return prev.filter((f) => f.id !== video.id);
        }
        showNotice('Đã lưu video vào mục yêu thích.');
        const entry: FavoriteEntry = { ...video, savedAt: Date.now() };
        return [entry, ...prev];
      });
    },
    [setFavorites, showNotice]
  );

  const handlePlayNext = useCallback(() => {
    if (upNext.length === 0) return;
    const [nextVideo, ...rest] = upNext;
    handlePlayVideo(nextVideo, 0, rest.length > 0 ? rest : undefined);
  }, [upNext, handlePlayVideo]);

  const handleVideoEnded = useCallback(() => {
    if (timerMode === 'after_video') {
      setTimerMode(null);
      setTimerRemainingSeconds(null);
      showNotice('Video đã kết thúc — đã dừng phát theo hẹn giờ.');
      return;
    }
    if (autoPlayNext && upNext.length > 0) {
      handlePlayNext();
    }
  }, [timerMode, autoPlayNext, upNext.length, handlePlayNext, showNotice]);

  const handleUpdateSleepSettings = useCallback(
    (patch: Partial<SleepSettings>) => {
      setSleepSettings((prev) => ({ ...prev, ...patch }));
    },
    [setSleepSettings]
  );

  const handleStartMinuteTimer = useCallback(
    (minutes: number) => {
      const totalMs = minutes * 60 * 1000;
      sleepDeadlineRef.current = Date.now() + totalMs;
      setTimerMode('minutes');
      setTimerRemainingSeconds(minutes * 60);
      showNotice(`Đã hẹn giờ tắt sau ${minutes} phút.`);
    },
    [showNotice]
  );

  const handleStartAfterVideoTimer = useCallback(() => {
    sleepDeadlineRef.current = null;
    setTimerMode('after_video');
    setTimerRemainingSeconds(null);
    showNotice('Sẽ tự động dừng khi hết video đang phát.');
  }, [showNotice]);

  const handleExtendTimer = useCallback((extraMinutes: number) => {
    const extraMs = extraMinutes * 60 * 1000;
    const base = sleepDeadlineRef.current ?? Date.now();
    sleepDeadlineRef.current = base + extraMs;
    setTimerRemainingSeconds(Math.ceil((sleepDeadlineRef.current - Date.now()) / 1000));
  }, []);

  const handleCancelTimer = useCallback(() => {
    sleepDeadlineRef.current = null;
    setTimerMode(null);
    setTimerRemainingSeconds(null);
    showNotice('Đã hủy hẹn giờ tắt.');
  }, [showNotice]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(searchInput);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setActiveQuery(null);
  };

  return (
    <div
      className={`min-h-screen transition-colors duration-300 ${
        sleepSettings.enabled
          ? 'bg-[#07080C] text-slate-200'
          : 'bg-[#0B0D12] text-slate-100'
      }`}
    >
      <div className="flex min-h-screen flex-col lg:flex-row">
        {/* Desktop Sidebar Navigation */}
        <aside className="hidden w-[248px] shrink-0 flex-col justify-between border-r border-white/[0.07] bg-[#0E1118] p-4 lg:sticky lg:top-0 lg:flex lg:h-screen">
          <div className="space-y-6">
            {/* Brand Wordmark (single-line, zero clutter) */}
            <div className="px-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('discover');
                  handleClearSearch();
                }}
                className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
                  <Tv className="h-4 w-4" />
                </span>
                <span className="font-display text-lg font-bold tracking-tight text-slate-100">
                  NocturneTube
                </span>
              </button>
            </div>

            {/* Primary Navigation Links */}
            <nav aria-label="Điều hướng chính" className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveTab('discover')}
                className={`flex min-h-[42px] w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'discover'
                    ? 'bg-white/[0.08] text-amber-300'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Compass className="h-4 w-4 shrink-0" />
                  <span>Khám phá YouTube</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('favorites')}
                className={`flex min-h-[42px] w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'favorites'
                    ? 'bg-white/[0.08] text-amber-300'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Heart className="h-4 w-4 shrink-0" />
                  <span>Yêu thích</span>
                </span>
                <span className="font-mono-nums text-xs text-slate-400">
                  {favorites.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`flex min-h-[42px] w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'history'
                    ? 'bg-white/[0.08] text-amber-300'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <History className="h-4 w-4 shrink-0" />
                  <span>Lịch sử xem</span>
                </span>
                <span className="font-mono-nums text-xs text-slate-400">
                  {history.length}
                </span>
              </button>
            </nav>
          </div>

          {/* Sidebar Bottom Sleep Sanctuary Controls */}
          <div className="space-y-2 border-t border-white/[0.07] pt-4">
            {activeVideo && (
              <button
                type="button"
                onClick={() => setIsScreenOff(true)}
                className="flex min-h-[40px] w-full items-center justify-between rounded-lg border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <Power className="h-4 w-4 text-amber-400" />
                  <span>Tắt màn hình</span>
                </span>
                <span className="text-[11px] font-semibold">Nghe nền</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleUpdateSleepSettings({ enabled: !sleepSettings.enabled })}
              className={`flex min-h-[40px] w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                sleepSettings.enabled
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                  : 'border-white/[0.08] bg-[#141822] text-slate-300 hover:bg-[#1B202E]'
              }`}
            >
              <span className="flex items-center gap-2 whitespace-nowrap">
                <Moon className="h-4 w-4 text-amber-400" />
                <span>Chế độ ngủ</span>
              </span>
              <span className="text-[11px] font-semibold">
                {sleepSettings.enabled ? 'Đang bật' : 'Tắt'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsSleepPanelOpen(true)}
              className={`flex min-h-[40px] w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                timerRemainingSeconds !== null || timerMode === 'after_video'
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                  : 'border-white/[0.08] bg-[#141822] text-slate-300 hover:bg-[#1B202E]'
              }`}
            >
              <span className="flex items-center gap-2 whitespace-nowrap">
                <Timer className="h-4 w-4 text-amber-400" />
                <span>Hẹn giờ tắt</span>
              </span>
              <span className="font-mono-nums text-[11px] font-semibold">
                {timerMode === 'after_video'
                  ? 'Hết video'
                  : timerRemainingSeconds !== null
                  ? formatCountdown(timerRemainingSeconds)
                  : 'Cài đặt'}
              </span>
            </button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
          {/* Top Search & Action Bar */}
          <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0B0D12]/92 backdrop-blur-md">
            <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
              {/* Mobile Brand Mark */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('discover');
                  handleClearSearch();
                }}
                className="flex items-center gap-2 whitespace-nowrap shrink-0 lg:hidden"
                aria-label="Trang chủ NocturneTube"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
                  <Tv className="h-4 w-4" />
                </span>
                <span className="font-display hidden text-base font-bold text-slate-100 sm:inline">
                  NocturneTube
                </span>
              </button>

              {/* YouTube Search Input */}
              <form
                onSubmit={handleSearchSubmit}
                className="flex min-w-0 max-w-2xl flex-1 items-center gap-2"
              >
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    enterKeyHint="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Tìm kiếm video YouTube hoặc dán link YouTube..."
                    aria-label="Tìm kiếm video YouTube"
                    className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#131722] pr-9 pl-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={loadingVideos && activeQuery !== null}
                  className="h-10 rounded-lg bg-amber-500 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {loadingVideos && activeQuery !== null ? 'Đang tìm...' : 'Tìm kiếm'}
                </button>
              </form>

              {/* Primary Header Sleep/Timer Action */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsSleepPanelOpen(true)}
                  className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    sleepSettings.enabled ||
                    timerRemainingSeconds !== null ||
                    timerMode === 'after_video'
                      ? 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                      : 'border-white/[0.1] bg-[#131722] text-slate-200 hover:bg-[#1B202E]'
                  }`}
                >
                  <Moon className="h-4 w-4 text-amber-400" />
                  {timerMode === 'after_video' ? (
                    <span className="hidden sm:inline">Tắt hết video</span>
                  ) : timerRemainingSeconds !== null ? (
                    <span className="font-mono-nums">{formatCountdown(timerRemainingSeconds)}</span>
                  ) : (
                    <span className="hidden sm:inline">Chế độ ngủ</span>
                  )}
                </button>
              </div>
            </div>
          </header>

          {/* Main Workspace Container */}
          <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-8 px-4 py-6 sm:px-6">
            {/* Active YouTube Theater Player + Up Next Queue */}
            {activeVideo && (
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <div className="xl:col-span-8">
                  <YouTubePlayer
                    video={activeVideo}
                    startAtSeconds={startAtSeconds}
                    isFavorite={favoriteIds.has(activeVideo.id)}
                    onToggleFavorite={handleToggleFavorite}
                    onVideoEnded={handleVideoEnded}
                    onProgressUpdate={handleProgressUpdate}
                    sleepSettings={sleepSettings}
                    onUpdateSleepSettings={handleUpdateSleepSettings}
                    timerRemainingSeconds={timerRemainingSeconds}
                    timerMode={timerMode}
                    timerEndAction={timerEndAction}
                    onOpenSleepPanel={() => setIsSleepPanelOpen(true)}
                    hasNextVideo={upNext.length > 0}
                    onPlayNext={handlePlayNext}
                    externalPauseSignal={externalPauseSignal}
                    externalTogglePlaySignal={externalTogglePlaySignal}
                    volumeMultiplier={volumeMultiplier}
                    onTurnScreenOff={() => setIsScreenOff(true)}
                    onPlaybackChange={setIsVideoPlaying}
                  />
                </div>

                {/* Up Next Queue */}
                <aside
                  aria-label="Danh sách phát tiếp theo"
                  className="flex flex-col rounded-xl border border-white/[0.07] bg-[#10131B] p-4 xl:col-span-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                    <h2 className="font-display text-sm font-semibold text-slate-100">
                      Video tiếp theo
                    </h2>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-400">
                      <span>Tự động phát</span>
                      <input
                        type="checkbox"
                        checked={autoPlayNext}
                        onChange={(e) => setAutoPlayNext(e.target.checked)}
                        className="h-4 w-4 accent-amber-500"
                      />
                    </label>
                  </div>

                  {upNext.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      Chưa có video tiếp theo trong hàng đợi.
                    </p>
                  ) : (
                    <div className="max-h-[460px] space-y-2.5 overflow-y-auto pr-1">
                      {upNext.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handlePlayVideo(item)}
                          className="group flex w-full items-start gap-3 rounded-lg p-1.5 text-left transition-colors hover:bg-white/[0.05]"
                        >
                          <div className="w-32 shrink-0 overflow-hidden rounded-md">
                            <VideoThumbnail
                              src={item.thumbnail}
                              alt={item.title}
                              durationText={item.durationText}
                            />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="font-display line-clamp-2 text-xs font-semibold leading-snug text-slate-200 group-hover:text-amber-200">
                              {item.title}
                            </p>
                            <p className="truncate text-[11px] text-slate-400">
                              {item.channelName}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </aside>
              </div>
            )}

            {/* Tab Views */}
            {activeTab === 'discover' && (
              <section
                ref={resultsSectionRef}
                aria-label="Tìm kiếm và khám phá video YouTube"
                className="scroll-mt-20 space-y-5"
              >
                {/* Topic Segmented Tabs OR Search Result Title */}
                {activeQuery ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-slate-100">
                        Kết quả YouTube cho &ldquo;{activeQuery}&rdquo;
                      </h2>
                      <p className="text-xs text-slate-400">
                        <span className="font-mono-nums">{videos.length}</span> video được tìm thấy
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#131722] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#1B202E] hover:text-white whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Quay lại đề xuất</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {TOPIC_TABS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTopic(item.id)}
                        className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                          topic === item.id
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'border border-white/[0.08] bg-[#131722] text-slate-300 hover:bg-[#1B202E] hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Loading / Error / Video Grid */}
                {loadingVideos ? (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {Array.from({ length: 8 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="overflow-hidden rounded-xl border border-white/[0.06] bg-[#12151E]"
                      >
                        <div className="aspect-video w-full animate-pulse bg-white/[0.05]" />
                        <div className="space-y-2.5 p-3.5">
                          <div className="h-4 w-5/6 animate-pulse rounded bg-white/[0.06]" />
                          <div className="h-4 w-3/5 animate-pulse rounded bg-white/[0.05]" />
                          <div className="h-3 w-2/5 animate-pulse rounded bg-white/[0.04]" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : fetchError ? (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
                    <p className="text-sm text-rose-200">{fetchError}</p>
                    <button
                      type="button"
                      onClick={() =>
                        activeQuery ? executeSearch(activeQuery) : loadDiscoverTopic(topic)
                      }
                      className="mt-4 inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                    >
                      Thử lại
                    </button>
                  </div>
                ) : videos.length === 0 ? (
                  <div className="rounded-xl border border-white/[0.08] bg-[#10131B] p-12 text-center">
                    <p className="text-sm text-slate-400">
                      Không tìm thấy video YouTube phù hợp. Hãy thử từ khóa khác hoặc dán trực tiếp link YouTube.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {videos.map((video) => (
                      <VideoCard
                        key={video.id}
                        video={video}
                        isActive={video.id === activeVideo?.id}
                        isFavorite={favoriteIds.has(video.id)}
                        onPlay={(v) => handlePlayVideo(v)}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab === 'favorites' && (
              <FavoritesView
                favorites={favorites}
                activeVideoId={activeVideo?.id}
                onPlay={(v) => handlePlayVideo(v)}
                onPlayAll={() => {
                  if (favorites.length > 0) {
                    handlePlayVideo(favorites[0], 0, favorites);
                  }
                }}
                onToggleFavorite={handleToggleFavorite}
                onClearAll={() => {
                  setFavorites([]);
                  showNotice('Đã xóa toàn bộ danh sách yêu thích.');
                }}
                onGoDiscover={() => setActiveTab('discover')}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                history={history}
                favoriteIds={favoriteIds}
                activeVideoId={activeVideo?.id}
                onPlay={(entry) =>
                  handlePlayVideo(entry, entry.lastPositionSeconds || 0)
                }
                onToggleFavorite={handleToggleFavorite}
                onRemoveEntry={(videoId) => {
                  setHistory((prev) => prev.filter((item) => item.id !== videoId));
                }}
                onClearAll={() => {
                  setHistory([]);
                  showNotice('Đã xóa toàn bộ lịch sử xem.');
                }}
                onGoDiscover={() => setActiveTab('discover')}
              />
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar (kept <= 56px to respect 15% mobile sticky cap) */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-white/[0.08] bg-[#0E1118]/95 backdrop-blur-md lg:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab('discover')}
          className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeTab === 'discover' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <Compass className="h-4 w-4" />
          <span>Khám phá</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('favorites')}
          className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeTab === 'favorites' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <Heart className="h-4 w-4" />
          <span>Yêu thích ({favorites.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeTab === 'history' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <History className="h-4 w-4" />
          <span>Lịch sử ({history.length})</span>
        </button>
      </nav>

      {/* Sleep Mode Screen Dimming & Warm Eye-Care Overlay */}
      {sleepSettings.enabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 transition-all duration-300"
          style={{
            backgroundColor: sleepSettings.warmTint
              ? `rgba(24, 13, 4, ${(sleepSettings.dimLevel / 100) * 0.78})`
              : `rgba(3, 5, 9, ${(sleepSettings.dimLevel / 100) * 0.82})`,
          }}
        />
      )}

      {/* Sleep Mode Tap-Lock Shield */}
      {sleepSettings.enabled && sleepSettings.lockScreenTap && (
        <div className="fixed inset-0 z-[45] flex items-end justify-center bg-transparent p-6">
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-[#0D1017]/95 px-4 py-3 shadow-xl">
            <span className="text-xs text-slate-300">
              Màn hình đang khóa chạm khi ngủ
              {timerRemainingSeconds !== null && (
                <span className="font-mono-nums ml-2 text-amber-300">
                  ({formatCountdown(timerRemainingSeconds)})
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => handleUpdateSleepSettings({ lockScreenTap: false })}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
            >
              <LockOpen className="h-3.5 w-3.5" />
              <span>Mở khóa</span>
            </button>
          </div>
        </div>
      )}

      {/* Sleep Timer & Sleep Mode Settings Modal */}
      <SleepPanel
        isOpen={isSleepPanelOpen}
        onClose={() => setIsSleepPanelOpen(false)}
        sleepSettings={sleepSettings}
        onUpdateSleepSettings={handleUpdateSleepSettings}
        timerRemainingSeconds={timerRemainingSeconds}
        timerMode={timerMode}
        timerEndAction={timerEndAction}
        onChangeEndAction={setTimerEndAction}
        onStartMinuteTimer={handleStartMinuteTimer}
        onStartAfterVideoTimer={handleStartAfterVideoTimer}
        onExtendTimer={handleExtendTimer}
        onCancelTimer={handleCancelTimer}
        hasActiveVideo={Boolean(activeVideo)}
        onTurnScreenOff={() => setIsScreenOff(true)}
      />

      {/* Pure Black Screen-Off Listening Overlay */}
      <ScreenOffOverlay
        isOpen={isScreenOff}
        video={activeVideo}
        isPlaying={isVideoPlaying}
        timerRemainingSeconds={timerRemainingSeconds}
        timerMode={timerMode}
        onTogglePlayPause={() => setExternalTogglePlaySignal((s) => s + 1)}
        onWakeScreen={() => setIsScreenOff(false)}
      />

      {/* Non-intrusive Status Notification */}
      {statusNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-16 z-50 flex items-center gap-3 rounded-lg border border-white/10 bg-[#181C28] px-4 py-2.5 text-xs font-medium text-slate-100 shadow-lg lg:bottom-5"
        >
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-slate-400 hover:text-white"
            aria-label="Đóng thông báo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
