import Picks from "../picks";
import {pageMetadata} from "../seo";

export const metadata = pageMetadata("/compare", "Compare Movie Recommendations",
  "Compare movie picks by story, genre and mood in the Recommendation Lab. Adjust the weights to see which films move up your list.");

export default function Page(){ return <Picks lab/>; }
