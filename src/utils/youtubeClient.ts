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
  const res = await fetch(oembedUrl);
  if (!res.ok) return null;
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return null;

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

export async function safeFetchApiJson<T>(url: string, retries = 1): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    // Read text to check if server returned HTML (e.g., during server restart)
    const bodyText = await res.text();
    if (retries > 0 && bodyText.trimStart().toLowerCase().startsWith('<!doctype')) {
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      return safeFetchApiJson<T>(url, retries - 1);
    }
    throw new Error('Máy chủ kết nối YouTube đang khởi động hoặc tạm thời trả về dữ liệu không hợp lệ. Vui lòng nhấn Thử lại.');
  }

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Yêu cầu thất bại (${res.status}).`);
  }
  return data;
}
