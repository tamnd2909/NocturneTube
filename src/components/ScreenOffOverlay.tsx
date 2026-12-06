import { useEffect, useRef, useState } from 'react';
import { Monitor, Pause, Play, Timer } from 'lucide-react';
import type { VideoItem } from '../types';
import { formatCountdown } from '../utils/format';

interface ScreenOffOverlayProps {
  isOpen: boolean;
  video: VideoItem | null;
  isPlaying: boolean;
  timerRemainingSeconds: number | null;
  timerMode: 'minutes' | 'after_video' | null;
  onTogglePlayPause: () => void;
  onWakeScreen: () => void;
}

export function ScreenOffOverlay({
  isOpen,
  video,
  isPlaying,
  timerRemainingSeconds,
  timerMode,
  onTogglePlayPause,
  onWakeScreen,
}: ScreenOffOverlayProps) {
  const [hudVisible, setHudVisible] = useState(true);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setHudVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setHudVisible(false);
    }, 3500);

    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const revealHudTemporarily = () => {
    setHudVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setHudVisible(false);
    }, 4000);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black px-6 text-center select-none"
      onClick={revealHudTemporarily}
      onDoubleClick={onWakeScreen}
      role="region"
      aria-label="Chế độ tắt màn hình vẫn phát âm thanh"
    >
      <div
        className={`flex max-w-md flex-col items-center gap-5 transition-opacity duration-300 ${
          hudVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <p className="text-xs font-medium text-amber-200/55">
          Màn hình đã tắt · Âm thanh vẫn đang phát
        </p>

        {video && (
          <div className="space-y-1">
            <p className="font-display line-clamp-2 text-sm font-semibold text-slate-200/75">
              {video.title}
            </p>
            <p className="text-xs text-slate-400/70">{video.channelName}</p>
          </div>
        )}

        {(timerRemainingSeconds !== null || timerMode === 'after_video') && (
          <div className="font-mono-nums inline-flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-1.5 text-xs text-amber-300/75">
            <Timer className="h-3.5 w-3.5" />
            {timerMode === 'after_video' ? (
              <span>Tự tắt sau khi hết video</span>
            ) : (
              <span>Tự tắt sau {formatCountdown(timerRemainingSeconds ?? 0)}</span>
            )}
          </div>
        )}

        <div
          className="flex flex-wrap items-center justify-center gap-3 pt-2"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              onTogglePlayPause();
              revealHudTemporarily();
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.12] whitespace-nowrap"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{isPlaying ? 'Tạm dừng' : 'Tiếp tục phát'}</span>
          </button>

          <button
            type="button"
            onClick={onWakeScreen}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
          >
            <Monitor className="h-4 w-4" />
            <span>Bật lại màn hình</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-500">
          Màn hình sẽ tự tối đen sau vài giây · Chạm 1 lần để hiện nút, chạm đúp để mở màn hình
        </p>
      </div>
    </div>
  );
}
