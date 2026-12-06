import type { VideoItem } from '../types';

function extractDirectYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const idx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (idx !== -1 && parts[idx + 1]) {
        const id = parts[idx + 1].slice(0, 11);
        return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
    }
  } catch {
    // not a URL
  }
  return null;
}

function parseDurationToSeconds(text: string): number {
  if (!text) return 0;
  const parts = text.split(':').map((p) => parseInt(p.replace(/\D/g, ''), 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

function parseCompactViews(text?: string): number {
  if (!text) return 0;
  const cleaned = text.trim().toUpperCase().replace(/,/g, '');
  const match = cleaned.match(/^([\d.]+)\s*([KMB])?$/);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  if (!Number.isFinite(num)) return 0;
  const suffix = match[2];
  if (suffix === 'B') return Math.round(num * 1_000_000_000);
  if (suffix === 'M') return Math.round(num * 1_000_000);
  if (suffix === 'K') return Math.round(num * 1_000);
  return Math.round(num);
}

export async function lookupDirectYouTubeUrl(input: string): Promise<VideoItem | null> {
  const videoId = extractDirectYouTubeId(input);
  if (!videoId) return null;

  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${videoId}`
  )}&format=json`;

  try {
    const res = await fetch(oembedUrl);
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      return {
        id: videoId,
        title: data.title || 'Video YouTube',
        channelName: data.author_name || 'YouTube Channel',
        channelUrl: '',
        durationSeconds: 0,
        durationText: '0:00',
        views: 0,
        uploadedAgo: '',
        thumbnail: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      };
    }
  } catch {
    // Fallback to minimal playable entry if oEmbed fails
  }

  return {
    id: videoId,
    title: `Video YouTube (${videoId})`,
    channelName: 'YouTube',
    channelUrl: '',
    durationSeconds: 0,
    durationText: '0:00',
    views: 0,
    uploadedAgo: '',
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    url: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

function formatDurationFromSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0:00';
  const s = Math.floor(totalSeconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

async function searchYouTubeViaPiped(query: string): Promise<VideoItem[]> {
  const endpoint = `https://api.piped.private.coffee/search?q=${encodeURIComponent(query)}&filter=videos`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7500);

  try {
    const res = await fetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Piped HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      items?: Array<{
        url?: string;
        type?: string;
        title?: string;
        uploaderName?: string;
        uploadedDate?: string;
        duration?: number;
        views?: number;
        isShort?: boolean;
      }>;
    };

    const videos: VideoItem[] = [];
    const seen = new Set<string>();
    for (const item of data.items || []) {
      if (videos.length >= 24) break;
      if (item.type && item.type !== 'stream') continue;
      if (item.isShort) continue;
      const urlStr = item.url || '';
      const idMatch = urlStr.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
      const id = idMatch?.[1];
      if (!id || seen.has(id) || !item.title) continue;
      seen.add(id);

      const durSec = typeof item.duration === 'number' && item.duration > 0 ? Math.floor(item.duration) : 0;
      videos.push({
        id,
        title: item.title,
        channelName: item.uploaderName || 'YouTube',
        channelUrl: '',
        durationSeconds: durSec,
        durationText: formatDurationFromSeconds(durSec),
        views: typeof item.views === 'number' && item.views >= 0 ? item.views : 0,
        uploadedAgo: item.uploadedDate || '',
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${id}`,
      });
    }

    return videos;
  } finally {
    window.clearTimeout(timeout);
  }
}

// Live CORS-enabled fallback search for ANY YouTube keyword when running in a static-only preview
// where /api/youtube/* returns index.html instead of hitting Express server.ts.
export async function searchYouTubeViaClientMirror(query: string): Promise<VideoItem[]> {
  const targetUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const readerUrl = `https://r.jina.ai/${targetUrl}`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 14000);

  try {
    const res = await fetch(readerUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'text/plain',
      },
    });

    if (!res.ok) {
      throw new Error(`Không thể tìm kiếm YouTube (HTTP ${res.status}).`);
    }

    const text = await res.text();
    const videos: VideoItem[] = [];
    const seen = new Set<string>();
    const re = /###\s+\[([^\]]+)\]\(https:\/\/www\.youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})[^)]*\)/g;

    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null && videos.length < 24) {
      const title = match[1].trim();
      const id = match[2];
      if (!title || seen.has(id)) continue;
      seen.add(id);

      const before = text.slice(Math.max(0, match.index - 260), match.index);
      const after = text.slice(match.index + match[0].length, match.index + match[0].length + 420);

      const durMatch =
        before.match(/(\d{1,2}:\d{2}(?::\d{2})?)\s+\1\s+Now playing/i) ||
        before.match(/(\d{1,2}:\d{2}(?::\d{2})?)\s+Now playing/i) ||
        before.match(/(\d{1,2}:\d{2}(?::\d{2})?)\)/);
      const durationText = durMatch ? durMatch[1] : '0:00';

      const chanMatch = after.match(
        /\[([^\]]+)\]\(https:\/\/www\.youtube\.com\/(?:@[^)]+|channel\/[^)]+|c\/[^)]+|user\/[^)]+)\)/
      );
      const channelName = chanMatch ? chanMatch[1].trim() : 'YouTube';

      const metaMatch = after.match(/••\s*([0-9.,]+[KMB]?)\s+(\d+\s*[a-zA-Z]+\s+ago)/i);
      const views = parseCompactViews(metaMatch?.[1]);
      const uploadedAgo = metaMatch?.[2]?.trim() || '';

      videos.push({
        id,
        title,
        channelName,
        channelUrl: '',
        durationSeconds: parseDurationToSeconds(durationText),
        durationText,
        views,
        uploadedAgo,
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${id}`,
      });
    }

    return videos;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function searchYouTubeClientFallback(query: string): Promise<VideoItem[]> {
  const directVideo = await lookupDirectYouTubeUrl(query);
  if (directVideo) {
    return [directVideo];
  }

  let lastError: Error | null = null;
  try {
    const pipedVideos = await searchYouTubeViaPiped(query);
    if (pipedVideos.length > 0) {
      return pipedVideos;
    }
  } catch (err) {
    lastError = err instanceof Error ? err : new Error('Piped fallback failed');
  }

  try {
    const mirrorVideos = await searchYouTubeViaClientMirror(query);
    if (mirrorVideos.length > 0) {
      return mirrorVideos;
    }
    return [];
  } catch (err) {
    throw lastError || (err instanceof Error ? err : new Error('Không thể tìm kiếm YouTube lúc này.'));
  }
}

export const DISCOVER_TOPIC_QUERIES: Record<string, string> = {
  all: 'nhạc thư giãn lofi chill nhẹ nhàng',
  sleep: 'nhạc ngủ sâu tiếng mưa rơi thư giãn',
  lofi: 'lofi hip hop chill beats relax study',
  nature: 'tiếng mưa rơi thiên nhiên rừng đêm 4k',
  podcast: 'podcast kể chuyện đêm khuya chữa lành',
  acoustic: 'nhạc acoustic việt nam nhẹ nhàng buổi tối',
};

// Verified real YouTube video IDs per topic used ONLY as last-resort oEmbed fallback
const OEMBED_TOPIC_SEEDS: Record<string, string[]> = {
  all: ['jfKfPfyJRdk', 'eKO9BGdQ7Wk', 'l5WBwutn_qI', '4xDzrJKXOOY', 'AU4FGEt9yX4', 'm7Wya6Z-QdM'],
  sleep: ['eKO9BGdQ7Wk', 'l5WBwutn_qI', 'Bv0KQF3ZQNA', 'E69OzjqVWQc', 'D_twEhvSwHY', '2zqQqnDJ4ZY'],
  lofi: ['jfKfPfyJRdk', '4xDzrJKXOOY', 'rUxyKA_-grg', 'AU4FGEt9yX4', 'vYIYIVmOo3Q', 'plrqhgNHgHY'],
  nature: ['l5WBwutn_qI', 'q76bMs-NwRk', 'mPZkdNFkNps', 'Bv0KQF3ZQNA', 'oimZ07YLT24', '3ufUj_wehg0'],
  podcast: ['eKO9BGdQ7Wk', 'm7Wya6Z-QdM', 'plrqhgNHgHY', 'D_twEhvSwHY'],
  acoustic: ['m7Wya6Z-QdM', 'plrqhgNHgHY', 'm04-ows2eng', 'AU4FGEt9yX4', 'VzcQAVUFhzs'],
};

export async function fetchDiscoverViaOembedFallback(topic: string): Promise<VideoItem[]> {
  const ids = OEMBED_TOPIC_SEEDS[topic] || OEMBED_TOPIC_SEEDS.all;
  const results = await Promise.all(ids.map((id) => lookupDirectYouTubeUrl(id)));
  return results.filter((item): item is VideoItem => item !== null);
}

export async function safeFetchApiJson<T>(url: string, retries = 1): Promise<T> {
  const delays = [700];
  let lastErrorMessage = 'Máy chủ kết nối YouTube tạm thời chưa sẵn sàng.';

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
        },
        cache: 'no-store',
        credentials: 'same-origin',
      });

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as T & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `Yêu cầu thất bại (${res.status}).`);
        }
        return data;
      }

      const bodyText = await res.text();
      console.warn(
        `[NocturneTube] Non-JSON response (${res.status}, ${contentType}) from ${url}:`,
        bodyText.slice(0, 120)
      );

      if (res.status === 200 && contentType.includes('text/html')) {
        throw new Error('STATIC_HTML_FALLBACK');
      }

      lastErrorMessage = `Máy chủ trả về phản hồi không phải JSON (HTTP ${res.status}).`;
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'STATIC_HTML_FALLBACK') {
          throw err;
        }
        if (!err.message.includes('Failed to fetch') && !err.message.includes('không phải JSON')) {
          throw err;
        }
        if (err.message.includes('Failed to fetch')) {
          lastErrorMessage = 'Không thể kết nối tới máy chủ YouTube.';
        }
      }
    }

    if (attempt < retries) {
      const waitMs = delays[attempt] ?? 700;
      await new Promise((resolve) => window.setTimeout(resolve, waitMs));
    }
  }

  throw new Error(lastErrorMessage);
}

export function getFriendlyYouTubeError(err: unknown, defaultMessage = 'Không thể kết nối tới YouTube lúc này. Vui lòng thử lại.'): string {
  if (err instanceof Error) {
    if (err.message === 'STATIC_HTML_FALLBACK' || err.name === 'AbortError') {
      return defaultMessage;
    }
    return err.message || defaultMessage;
  }
  return defaultMessage;
}
