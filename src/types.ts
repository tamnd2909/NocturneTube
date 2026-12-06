export interface VideoItem {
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

export interface HistoryEntry extends VideoItem {
  watchedAt: number;
  lastPositionSeconds?: number;
}

export interface FavoriteEntry extends VideoItem {
  savedAt: number;
}

export type ActiveTab = 'discover' | 'favorites' | 'history';

export type SleepEndAction = 'pause' | 'fade_pause' | 'after_video';

export interface SleepSettings {
  enabled: boolean;
  dimLevel: number; // 0 to 90 (%)
  warmTint: boolean;
  hideVideoVisuals: boolean; // Audio-focus veil over video frame
  lockScreenTap: boolean; // Prevent accidental taps in bed
}
