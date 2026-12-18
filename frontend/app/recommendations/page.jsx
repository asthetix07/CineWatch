import Picks from "../picks";
import {pageMetadata} from "../seo";

export const metadata = pageMetadata("/recommendations", "Your Movie Recommendations",
  "Review your personal movie picks and refine them by mood, language and runtime.", {index:false});

export default function Page(){ return <Picks />; }
