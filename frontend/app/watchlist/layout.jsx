import {pageMetadata} from "../seo";

export const metadata = pageMetadata("/watchlist", "My Movies and Watchlist",
  "Organize your saved movies, favorites and viewing history in this browser.", {index:false});

export default function WatchlistLayout({children}) {
  return children;
}
