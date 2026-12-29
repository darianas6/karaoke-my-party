declare module 'yt-search' {
  interface YtsVideo {
    videoId: string;
    title: string;
    url: string;
    thumbnail: string;
    image: string;
    seconds: number;
    timestamp: string;
    views: number;
    author: {
      name: string;
      url?: string;
    };
  }

  interface YtsSearchOptions {
    query: string;
    pageStart?: number;
    pageEnd?: number;
  }

  interface YtsSearchResult {
    videos: YtsVideo[];
  }

  function yts(query: string | YtsSearchOptions): Promise<YtsSearchResult>;
  namespace yts {
    function search(query: string | YtsSearchOptions): Promise<YtsSearchResult>;
  }
  export default yts;
}
