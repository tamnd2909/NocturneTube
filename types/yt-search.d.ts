declare module 'yt-search' {
  namespace yts {
    export interface Author {
      name: string;
      url: string;
    }

    export interface VideoSearchResult {
      videoId: string;
      url: string;
      title: string;
      description?: string;
      image?: string;
      thumbnail: string;
      seconds: number;
      timestamp: string;
      duration?: {
        seconds: number;
        timestamp: string;
      };
      ago: string;
      views: number;
      author: Author;
    }

    export interface VideoMetadataResult {
      videoId: string;
      url: string;
      title: string;
      description?: string;
      image?: string;
      thumbnail: string;
      seconds: number;
      timestamp: string;
      ago?: string;
      views: number;
      author: Author;
    }

    export interface SearchResult {
      videos: VideoSearchResult[];
    }
  }

  function yts(query: string): Promise<yts.SearchResult>;
  function yts(options: { videoId: string }): Promise<yts.VideoMetadataResult>;
  function yts(options: { query: string }): Promise<yts.SearchResult>;

  export default yts;
}
