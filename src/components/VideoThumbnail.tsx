import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';

interface VideoThumbnailProps {
  src: string;
  alt: string;
  durationText?: string;
  isActive?: boolean;
  className?: string;
}

export function VideoThumbnail({
  src,
  alt,
  durationText,
  isActive = false,
  className = '',
}: VideoThumbnailProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden bg-[#161923] ${className}`}
    >
      {!hasError && src ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setHasError(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#191D2B] to-[#0E1118] text-slate-500">
          <Play className="h-7 w-7 opacity-60" />
        </div>
      )}

      {/* Subtle bottom scrim for duration legibility */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />

      {durationText && durationText !== '0:00' && (
        <span className="font-mono-nums pointer-events-none absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-100">
          {durationText}
        </span>
      )}

      {isActive && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45">
          <span className="rounded bg-amber-500/95 px-2.5 py-1 text-xs font-semibold text-slate-950">
            Đang phát
          </span>
        </div>
      )}
    </div>
  );
}
