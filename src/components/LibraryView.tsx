import { useMemo, useState } from 'react';
import { Heart, History, Play, Search, Trash2 } from 'lucide-react';
import type { FavoriteEntry, HistoryEntry, VideoItem } from '../types';
import { formatDurationSeconds, formatRelativeWatchedAt } from '../utils/format';
import { VideoCard } from './VideoCard';

interface FavoritesViewProps {
  favorites: FavoriteEntry[];
  activeVideoId?: string;
  onPlay: (video: VideoItem) => void;
  onPlayAll: () => void;
  onToggleFavorite: (video: VideoItem) => void;
  onClearAll: () => void;
  onGoDiscover: () => void;
}

export function FavoritesView({
  favorites,
  activeVideoId,
  onPlay,
  onPlayAll,
  onToggleFavorite,
  onClearAll,
  onGoDiscover,
}: FavoritesViewProps) {
  const [filterText, setFilterText] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return favorites;
    return favorites.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.channelName.toLowerCase().includes(q)
    );
  }, [favorites, filterText]);

  return (
    <section aria-label="Video yêu thích" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-100">
            Danh sách yêu thích
          </h2>
          <p className="text-sm text-slate-400">
            <span className="font-mono-nums">{favorites.length}</span> video đã lưu để xem lại bất cứ lúc nào
          </p>
        </div>

        {favorites.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Lọc trong yêu thích..."
                className="h-10 w-52 rounded-lg border border-white/[0.09] bg-[#12151E] pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500/50 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={onPlayAll}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Phát tất cả</span>
            </button>

            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[40px] rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                >
                  Xác nhận xóa hết
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/[0.06] whitespace-nowrap"
                >
                  Hủy
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#12151E] px-3.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:border-rose-500/40 hover:text-rose-300 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-4 w-4" />
                <span>Xóa tất cả</span>
              </button>
            )}
          </div>
        )}
      </div>

      {favorites.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-[#10131B] px-6 py-16 text-center">
          <Heart className="h-10 w-10 text-slate-600" />
          <h3 className="font-display mt-4 text-base font-semibold text-slate-200">
            Chưa có video yêu thích nào
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-400">
            Nhấn biểu tượng trái tim trên bất kỳ video YouTube nào để lưu vào đây cho những buổi tối thư giãn.
          </p>
          <button
            type="button"
            onClick={onGoDiscover}
            className="mt-5 inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
          >
            Tìm video ngay
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#10131B] p-10 text-center text-sm text-slate-400">
          Không tìm thấy video yêu thích nào khớp với &ldquo;{filterText}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              isActive={video.id === activeVideoId}
              isFavorite={true}
              extraMeta={`Đã lưu ${formatRelativeWatchedAt(video.savedAt)}`}
              onPlay={onPlay}
              onToggleFavorite={onToggleFavorite}
            />
          ))}
        </div>
      )}
    </section>
  );
}

interface HistoryViewProps {
  history: HistoryEntry[];
  favoriteIds: Set<string>;
  activeVideoId?: string;
  onPlay: (video: HistoryEntry) => void;
  onToggleFavorite: (video: VideoItem) => void;
  onRemoveEntry: (videoId: string) => void;
  onClearAll: () => void;
  onGoDiscover: () => void;
}

export function HistoryView({
  history,
  favoriteIds,
  activeVideoId,
  onPlay,
  onToggleFavorite,
  onRemoveEntry,
  onClearAll,
  onGoDiscover,
}: HistoryViewProps) {
  const [filterText, setFilterText] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.channelName.toLowerCase().includes(q)
    );
  }, [history, filterText]);

  return (
    <section aria-label="Lịch sử xem video" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-100">
            Lịch sử xem
          </h2>
          <p className="text-sm text-slate-400">
            <span className="font-mono-nums">{history.length}</span> video đã phát gần đây, tự động lưu vị trí xem dở
          </p>
        </div>

        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Tìm trong lịch sử..."
                className="h-10 w-52 rounded-lg border border-white/[0.09] bg-[#12151E] pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500/50 focus:outline-none"
              />
            </div>

            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[40px] rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                >
                  Xác nhận xóa lịch sử
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/[0.06] whitespace-nowrap"
                >
                  Hủy
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#12151E] px-3.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:border-rose-500/40 hover:text-rose-300 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-4 w-4" />
                <span>Xóa lịch sử</span>
              </button>
            )}
          </div>
        )}
      </div>

      {history.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-[#10131B] px-6 py-16 text-center">
          <History className="h-10 w-10 text-slate-600" />
          <h3 className="font-display mt-4 text-base font-semibold text-slate-200">
            Lịch sử xem đang trống
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-400">
            Các video YouTube bạn mở xem sẽ được lưu tại đây để bạn dễ dàng tiếp tục xem lại bất kỳ lúc nào.
          </p>
          <button
            type="button"
            onClick={onGoDiscover}
            className="mt-5 inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
          >
            Khám phá video
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#10131B] p-10 text-center text-sm text-slate-400">
          Không có video nào trong lịch sử khớp với &ldquo;{filterText}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((entry) => {
            const resumePart =
              entry.lastPositionSeconds && entry.lastPositionSeconds > 10
                ? ` · Đã xem ${formatDurationSeconds(entry.lastPositionSeconds)}`
                : '';
            return (
              <VideoCard
                key={entry.id}
                video={entry}
                isActive={entry.id === activeVideoId}
                isFavorite={favoriteIds.has(entry.id)}
                extraMeta={`${formatRelativeWatchedAt(entry.watchedAt)}${resumePart}`}
                onPlay={() => onPlay(entry)}
                onToggleFavorite={onToggleFavorite}
                onRemove={onRemoveEntry}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
