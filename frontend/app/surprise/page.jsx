import Picks from "../picks";
import {pageMetadata} from "../seo";

export const metadata = pageMetadata("/surprise", "Random Movie Picker",
  "Let Cinewatch pick one movie for tonight based on your mood and preferences. Try again for another surprise or refine your choices.");

export default function Page(){ return <Picks surprise/>; }
