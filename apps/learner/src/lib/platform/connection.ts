/**
 * Whether there is a connection (decision 0594). A browser can say offline with the connection up, for two seconds or
 * for as long as the app is open (R602, R603). So an answer from Fluent's server counts for more than the browser's
 * word, until a request gets none or the browser reports a change.
 */
type Follower = (online: boolean) => void;

const followers = new Set<Follower>();
/** The server answered a request sent while the browser said offline */
let proven = false;
/** How many changes the browser reported so far */
let reports = 0;

const tell = () => {
  for (const follower of followers) follower(connection.online);
};

function prove(answered: boolean): void {
  if (navigator.onLine || proven === answered) return;
  proven = answered;
  tell();
}

const reported = () => {
  reports++;
  proven = false;
  tell();
};

export const connection = {
  get online(): boolean {
    return navigator.onLine || proven;
  },

  /** Follows the browser's own reports from now on */
  watch(): void {
    addEventListener('online', reported);
    addEventListener('offline', reported);
  },

  /** Tells `follower` each time the connection comes or goes, or turns out to have been there; returns how to stop */
  follow(follower: Follower): () => void {
    followers.add(follower);
    return () => followers.delete(follower);
  },

  /**
   * Call it as a request leaves for Fluent's server, and call what it returns with whether an answer came. An answer to
   * a request sent before the browser reported a change proves nothing: it may be the last thing to arrive.
   */
  asking(): (answered: boolean) => void {
    const at = navigator.onLine ? -1 : reports;
    return (answered) => {
      if (!answered || at === reports) prove(answered);
    };
  }
};
