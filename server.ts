import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import yts from 'yt-search';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface NormalizedVideo {
  id: string;
  title: string;
  channelName: string;
  channelUrl: string;
  durationSeconds: number;
  durationText: string;
  views: number;
  uploadedAgo: string;
  thumbnail: string;
  url: string;
}

interface CacheEntry {
  expiresAt: number;
  data: NormalizedVideo[];
}

const searchCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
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
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx !== -1 && parts[embedIdx + 1]) {
        const candidate = parts[embedIdx + 1].slice(0, 11);
        return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
      }
    }
  } catch {
    // Not a URL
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

function parseViewCountText(text: string): number {
  if (!text) return 0;
  const digits = text.replace(/[^\d]/g, '');
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function readTextField(field: unknown): string {
  if (!field || typeof field !== 'object') return '';
  const obj = field as Record<string, unknown>;
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) => (r && typeof r === 'object' && typeof (r as Record<string, unknown>).text === 'string' ? (r as Record<string, unknown>).text : ''))
      .join('');
  }
  return '';
}

function collectVideoRenderers(node: unknown, out: NormalizedVideo[], seen: Set<string>, limit: number) {
  if (!node || typeof node !== 'object' || out.length >= limit) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      if (out.length >= limit) break;
      collectVideoRenderers(item, out, seen, limit);
    }
    return;
  }

  const record = node as Record<string, unknown>;
  if (record.videoRenderer && typeof record.videoRenderer === 'object') {
    const vr = record.videoRenderer as Record<string, unknown>;
    const videoId = typeof vr.videoId === 'string' ? vr.videoId : '';
    if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
      const title = readTextField(vr.title).trim();
      if (title) {
        seen.add(videoId);
        const channelName =
          readTextField(vr.ownerText).trim() ||
          readTextField(vr.longBylineText).trim() ||
          readTextField(vr.shortBylineText).trim() ||
          'YouTube Channel';
        const durationText = readTextField(vr.lengthText).trim() || '0:00';
        const viewText = readTextField(vr.viewCountText) || readTextField(vr.shortViewCountText);
        const uploadedAgo = readTextField(vr.publishedTimeText).trim();

        let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        const thumbObj = vr.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined;
        if (thumbObj?.thumbnails && thumbObj.thumbnails.length > 0) {
          const lastThumb = thumbObj.thumbnails[thumbObj.thumbnails.length - 1]?.url;
          if (typeof lastThumb === 'string' && lastThumb.startsWith('http')) {
            thumbnail = lastThumb;
          }
        }

        out.push({
          id: videoId,
          title,
          channelName,
          channelUrl: '',
          durationSeconds: parseDurationToSeconds(durationText),
          durationText,
          views: parseViewCountText(viewText),
          uploadedAgo,
          thumbnail,
          url: `https://www.youtube.com/watch?v=${videoId}`,
        });
      }
    }
    return;
  }

  for (const key of Object.keys(record)) {
    if (out.length >= limit) break;
    collectVideoRenderers(record[key], out, seen, limit);
  }
}

async function fetchYouTubeSearchHtml(query: string, limit: number): Promise<NormalizedVideo[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=vi&gl=VN`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
      Cookie: 'SOCS=CAI',
    },
  });

  if (!response.ok) {
    throw new Error(`YouTube HTTP ${response.status}`);
  }

  const html = await response.text();
  const match =
    html.match(/var ytInitialData\s*=\s*(\{.+?\});<\/script>/s) ||
    html.match(/window\["ytInitialData"\]\s*=\s*(\{.+?\});/s);

  if (!match || !match[1]) {
    throw new Error('Could not locate ytInitialData');
  }

  const data = JSON.parse(match[1]) as unknown;
  const results: NormalizedVideo[] = [];
  collectVideoRenderers(data, results, new Set<string>(), limit);
  return results;
}

async function fetchPipedSearchServer(query: string, limit: number): Promise<NormalizedVideo[]> {
  const url = `https://api.piped.private.coffee/search?q=${encodeURIComponent(query)}&filter=videos`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Piped HTTP ${response.status}`);
  }
  const data = (await response.json()) as {
    items?: Array<{
      url?: string;
      type?: string;
      title?: string;
      uploaderName?: string;
      uploaderUrl?: string;
      uploadedDate?: string;
      duration?: number;
      views?: number;
      isShort?: boolean;
    }>;
  };
  const out: NormalizedVideo[] = [];
  const seen = new Set<string>();
  for (const item of data.items || []) {
    if (out.length >= limit) break;
    if (item.type && item.type !== 'stream') continue;
    if (item.isShort) continue;
    const urlStr = item.url || '';
    const vMatch = urlStr.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    const id = vMatch?.[1];
    if (!id || seen.has(id) || !item.title) continue;
    seen.add(id);
    const durSec = typeof item.duration === 'number' && item.duration > 0 ? Math.floor(item.duration) : 0;
    const hrs = Math.floor(durSec / 3600);
    const mins = Math.floor((durSec % 3600) / 60);
    const secs = durSec % 60;
    const durationText =
      durSec <= 0
        ? '0:00'
        : hrs > 0
        ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${mins}:${String(secs).padStart(2, '0')}`;

    out.push({
      id,
      title: item.title,
      channelName: item.uploaderName || 'YouTube Channel',
      channelUrl: '',
      durationSeconds: durSec,
      durationText,
      views: typeof item.views === 'number' && item.views >= 0 ? item.views : 0,
      uploadedAgo: item.uploadedDate || '',
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${id}`,
    });
  }
  return out;
}

function normalizeSearchVideo(video: yts.VideoSearchResult): NormalizedVideo {
  return {
    id: video.videoId,
    title: typeof video.title === 'string' ? video.title : 'Video YouTube',
    channelName: video.author?.name || 'YouTube Channel',
    channelUrl: '',
    durationSeconds: video.seconds || 0,
    durationText: video.timestamp || '0:00',
    views: video.views || 0,
    uploadedAgo: video.ago || '',
    thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
    url: video.url || `https://www.youtube.com/watch?v=${video.videoId}`,
  };
}

function normalizeMetadataVideo(video: yts.VideoMetadataResult): NormalizedVideo {
  return {
    id: video.videoId,
    title: typeof video.title === 'string' ? video.title : 'Video YouTube',
    channelName: video.author?.name || 'YouTube Channel',
    channelUrl: '',
    durationSeconds: video.seconds || 0,
    durationText: video.timestamp || '0:00',
    views: video.views || 0,
    uploadedAgo: video.ago || '',
    thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
    url: video.url || `https://www.youtube.com/watch?v=${video.videoId}`,
  };
}

async function lookupOembedVideo(videoId: string): Promise<NormalizedVideo | null> {
  try {
    const oembedRes = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!oembedRes.ok) return null;
    const oembed = (await oembedRes.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    return {
      id: videoId,
      title: oembed.title || 'Video YouTube',
      channelName: oembed.author_name || 'YouTube Channel',
      channelUrl: '',
      durationSeconds: 0,
      durationText: '0:00',
      views: 0,
      uploadedAgo: '',
      thumbnail: oembed.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${videoId}`,
    };
  } catch {
    return null;
  }
}

async function performYouTubeSearch(query: string, limit = 24): Promise<NormalizedVideo[]> {
  const cacheKey = `${query.toLowerCase()}::${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const directId = extractYouTubeId(query);
  if (directId) {
    try {
      const meta = await yts({ videoId: directId });
      if (meta && meta.videoId) {
        const item = normalizeMetadataVideo(meta);
        const result = [item];
        searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
        return result;
      }
    } catch {
      const oembedItem = await lookupOembedVideo(directId);
      if (oembedItem) {
        const result = [oembedItem];
        searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
        return result;
      }
    }
  }

  let videos: NormalizedVideo[] = [];
  try {
    videos = await fetchYouTubeSearchHtml(query, limit);
  } catch (err) {
    console.warn('Primary YouTube HTML search failed, falling back to Piped:', err);
  }

  if (videos.length === 0) {
    try {
      videos = await fetchPipedSearchServer(query, limit);
    } catch (err) {
      console.warn('Piped search fallback failed, falling back to yt-search:', err);
    }
  }

  if (videos.length === 0) {
    try {
      const res = await yts(query);
      videos = (res.videos || []).slice(0, limit).map(normalizeSearchVideo);
    } catch (err) {
      console.warn('yt-search fallback failed:', err);
    }
  }

  if (videos.length > 0) {
    searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: videos });
  }
  return videos;
}

const DISCOVER_TOPICS: Record<string, string> = {
  all: 'nhạc thư giãn lofi chill nhẹ nhàng',
  sleep: 'nhạc ngủ sâu tiếng mưa rơi thư giãn',
  lofi: 'lofi hip hop chill beats relax study',
  nature: 'tiếng mưa rơi thiên nhiên rừng đêm 4k',
  podcast: 'podcast kể chuyện đêm khuya chữa lành',
  acoustic: 'nhạc acoustic việt nam nhẹ nhàng buổi tối',
};

async function startServer() {
  const app = express();
  app.use(express.json());

  app.use('/api', (_req: Request, res: Response, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/youtube/search', async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) {
        res.status(400).json({ error: 'Vui lòng nhập từ khóa tìm kiếm.' });
        return;
      }
      const videos = await performYouTubeSearch(q, 24);
      res.json({ videos, query: q });
    } catch (error) {
      console.error('YouTube search error:', error);
      res.status(500).json({ error: 'Không thể kết nối tới YouTube lúc này. Vui lòng thử lại.' });
    }
  });

  app.get('/api/youtube/discover', async (req: Request, res: Response) => {
    try {
      const topic = typeof req.query.topic === 'string' ? req.query.topic : 'all';
      const query = DISCOVER_TOPICS[topic] || DISCOVER_TOPICS.all;
      const videos = await performYouTubeSearch(query, 20);
      res.json({ videos, topic });
    } catch (error) {
      console.error('YouTube discover error:', error);
      res.status(500).json({ error: 'Không thể tải danh sách video đề xuất từ YouTube.' });
    }
  });

  app.get('/api/youtube/video/:id', async (req: Request, res: Response) => {
    try {
      const videoId = String(req.params.id || '').trim();
      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        res.status(400).json({ error: 'Mã video YouTube không hợp lệ.' });
        return;
      }

      let video: NormalizedVideo | null = null;
      let seedTerms = '';
      try {
        const meta = await yts({ videoId });
        video = normalizeMetadataVideo(meta);
        seedTerms = `${meta.author?.name || ''} ${meta.title.split(' ').slice(0, 4).join(' ')}`.trim();
      } catch {
        video = await lookupOembedVideo(videoId);
        if (video) {
          seedTerms = `${video.channelName} ${video.title.split(' ').slice(0, 4).join(' ')}`.trim();
        }
      }

      if (!video) {
        res.status(404).json({ error: 'Không tìm thấy thông tin video.' });
        return;
      }

      let related: NormalizedVideo[] = [];
      if (seedTerms) {
        const candidates = await performYouTubeSearch(seedTerms, 12);
        related = candidates.filter((v) => v.id !== videoId).slice(0, 8);
      }

      res.json({ video, related });
    } catch (error) {
      console.error('YouTube video lookup error:', error);
      res.status(500).json({ error: 'Không thể tải thông tin chi tiết video.' });
    }
  });

  // Ensure unmatched /api/* routes always return JSON, never HTML index.html
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Đường dẫn API không tồn tại.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: (err?: unknown) => void) => {
    if (req.path.startsWith('/api')) {
      console.error('API middleware error:', err);
      res.status(500).json({ error: 'Lỗi xử lý máy chủ YouTube.' });
      return;
    }
    next(err);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    let viteMiddleware: ((req: Request, res: Response, next: (err?: unknown) => void) => void) | null = null;
    const viteReady = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      })
      .catch((err) => {
        console.error('Failed to initialize Vite dev middleware:', err);
      });

    app.use(async (req: Request, res: Response, next: (err?: unknown) => void) => {
      if (!viteMiddleware) {
        await viteReady;
      }
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
      } else {
        next();
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
