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

// Verified real YouTube video IDs per topic used ONLY as a live oEmbed fallback
// when the backend Express server is unavailable (e.g., static-only preview).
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

export function normalizeVietnameseText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export async function safeFetchApiJson<T>(url: string, retries = 2): Promise<T> {
  const delays = [700, 1400];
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

      // If a static SPA server returned 200 text/html (index.html), don't waste 4s retrying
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
      const waitMs = delays[attempt] ?? 1200;
      await new Promise((resolve) => window.setTimeout(resolve, waitMs));
    }
  }

  throw new Error(lastErrorMessage);
}
