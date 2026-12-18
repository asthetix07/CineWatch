import {redirect} from "next/navigation";
import {Suspense} from "react";
import Link from "next/link";
import {ArrowUpRight,FlaskConical} from "lucide-react";
import {get} from "./api";
import Skeleton from "./skeleton";
import {Hero,Shelf,Personalized} from "./ui";
import {absolute,pageMetadata} from "./seo";
import JsonLd from "./json-ld";

export const metadata = pageMetadata("/", "Movie Recommendations by Mood",
  "Find a movie for tonight. Take the mood quiz solo or with a friend, explore hidden gems, or get recommendations based on a film you love.");

async function Feed({category,title}) {
  try {
    const movies = await get("/home",{category,limit:18});
    return <Shelf title={movies[0]?.source==="catalog" && category==="trending"?"Popular in the catalog":title}
      movies={movies} href={category==="trending"?"/discover":"/discover?category="+category}/>;
  } catch {
    return <p className="notice" role="status">Couldn’t load {title.toLowerCase()}. <a className="accent" href="/">Retry</a> · <Link href="/discover">Browse movies</Link></p>;
  }
}
export default async function Home({searchParams}) {
  const {q,category,id,view}=await searchParams;
  if(view==="details" && /^\d+$/.test(id)) redirect("/movie/"+id);
  if(q) redirect("/search?q="+encodeURIComponent(q));
  if(category) redirect("/discover?category="+encodeURIComponent(category));
  return <>
    <Hero/><Personalized/>
    <Suspense fallback={<Skeleton/>}><Feed category="trending" title="Trending this week"/></Suspense>
    <Suspense fallback={<Skeleton/>}><Feed category="gems" title="Hidden gems"/></Suspense>
    <Link href="/compare" className="panel row spread callout"><FlaskConical/><div><h2>Recommendation Lab</h2>
      <p>See how story, mood and AI change the order of your picks.</p></div><ArrowUpRight/></Link>
    <JsonLd data={{"@type":"WebSite", name:"Cinewatch", url:absolute("/"), description:metadata.description}}/>
  </>;
}
