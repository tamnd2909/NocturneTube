import { Heart, Trash2 } from 'lucide-react';
import type { VideoItem } from '../types';
import { formatViewCount } from '../utils/format';
import { VideoThumbnail } from './VideoThumbnail';

interface VideoCardProps {
  video: VideoItem;
  isActive?: boolean;
  isFavorite: boolean;
  extraMeta?: string;
  onPlay: (video: VideoItem) => void;
  onToggleFavorite: (video: VideoItem) => void;
  onRemove?: (videoId: string) => void;
}

export function VideoCard({
  video,
  isActive = false,
  isFavorite,
  extraMeta,
  onPlay,
  onToggleFavorite,
  onRemove,
}: VideoCardProps) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-white/[0.07] bg-[#12151E] transition-colors duration-200 hover:border-white/[0.15] hover:bg-[#161A25]">
      <button
        type="button"
        onClick={() => onPlay(video)}
        className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        <VideoThumbnail
          src={video.thumbnail}
          alt={video.title}
          durationText={video.durationText}
          isActive={isActive}
        />
      </button>

      <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
        <button
          type="button"
          onClick={() => onPlay(video)}
          className="text-left focus-visible:outline-none"
        >
          <h3 className="font-display line-clamp-2 text-sm font-semibold leading-snug text-slate-100 transition-colors group-hover:text-amber-200">
            {video.title}
          </h3>
        </button>

        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-0.5 text-xs text-slate-400">
            <p className="truncate font-medium text-slate-300">{video.channelName}</p>
            <p className="truncate">
              {extraMeta ? (
                <span>{extraMeta}</span>
              ) : (
                <>
                  {video.views > 0 && (
                    <span className="font-mono-nums">{formatViewCount(video.views)}</span>
                  )}
                  {video.views > 0 && video.uploadedAgo && <span aria-hidden="true"> · </span>}
                  {video.uploadedAgo && <span>{video.uploadedAgo}</span>}
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(video)}
              aria-label={isFavorite ? 'Bỏ khỏi mục yêu thích' : 'Lưu vào mục yêu thích'}
              title={isFavorite ? 'Bỏ yêu thích' : 'Lưu vào yêu thích'}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                isFavorite
                  ? 'bg-rose-500/15 text-rose-400 hover:bg-rose-500/25'
                  : 'text-slate-400 hover:bg-white/[0.07] hover:text-slate-100'
              }`}
            >
              <Heart className={`h-4 w-4 ${isFavorite ? 'fill-rose-400' : ''}`} />
            </button>

            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(video.id)}
                aria-label="Xóa khỏi danh sách"
                title="Xóa"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
