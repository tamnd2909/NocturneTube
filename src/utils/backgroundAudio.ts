import type { VideoItem } from '../types';

// Generates a tiny 1-second silent PCM WAV Blob URL so the browser keeps
// the top-level tab's media session alive when the screen turns off or tab is hidden.
function createSilentWavBlobUrl(): string {
  const sampleRate = 8000;
  const numSamples = sampleRate; // 1 second
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

class BackgroundAudioController {
  private audioEl: HTMLAudioElement | null = null;
  private blobUrl: string | null = null;
  private wakeLock: WakeLockSentinel | null = null;

  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioEl) {
      this.blobUrl = createSilentWavBlobUrl();
      const audio = new Audio(this.blobUrl);
      audio.loop = true;
      audio.volume = 0.001;
      audio.setAttribute('playsinline', 'true');
      this.audioEl = audio;
    }
    return this.audioEl;
  }

  public async startKeepAlive(): Promise<void> {
    const audio = this.ensureAudioElement();
    if (!audio) return;
    try {
      if (audio.paused) {
        await audio.play();
      }
    } catch {
      // Autoplay policy may block until next user interaction
    }
  }

  public stopKeepAlive(): void {
    if (this.audioEl && !this.audioEl.paused) {
      try {
        this.audioEl.pause();
      } catch {
        // ignore
      }
    }
  }

  public updateMediaSessionMetadata(
    video: VideoItem,
    handlers: {
      onPlay: () => void;
      onPause: () => void;
      onNext?: () => void;
      onSeekBackward?: () => void;
      onSeekForward?: () => void;
      onSeekTo?: (time: number) => void;
    }
  ): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: video.title,
        artist: video.channelName,
        album: 'NocturneTube',
        artwork: [
          { src: video.thumbnail, sizes: '480x360', type: 'image/jpeg' },
          { src: `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' },
        ],
      });

      navigator.mediaSession.setActionHandler('play', handlers.onPlay);
      navigator.mediaSession.setActionHandler('pause', handlers.onPause);
      navigator.mediaSession.setActionHandler('nexttrack', handlers.onNext ?? null);
      navigator.mediaSession.setActionHandler('seekbackward', handlers.onSeekBackward ?? null);
      navigator.mediaSession.setActionHandler('seekforward', handlers.onSeekForward ?? null);
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number' && handlers.onSeekTo) {
          handlers.onSeekTo(details.seekTime);
        }
      });
    } catch {
      // MediaSession partially supported or restricted
    }
  }

  public setPlaybackState(state: 'playing' | 'paused' | 'none'): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // ignore
    }
  }

  public setPositionState(duration: number, position: number): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: 1,
        position: Math.max(0, Math.min(duration, position)),
      });
    } catch {
      // ignore
    }
  }

  public async acquireWakeLock(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return false;
    try {
      if (this.wakeLock && !this.wakeLock.released) {
        return true;
      }
      this.wakeLock = await navigator.wakeLock.request('screen');
      this.wakeLock.addEventListener('release', () => {
        this.wakeLock = null;
      });
      return true;
    } catch {
      return false;
    }
  }

  public async releaseWakeLock(): Promise<void> {
    if (this.wakeLock) {
      try {
        await this.wakeLock.release();
      } catch {
        // ignore
      }
      this.wakeLock = null;
    }
  }
}

export const backgroundAudio = new BackgroundAudioController();
