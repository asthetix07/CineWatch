import {redirect} from "next/navigation";
import Link from "next/link";
import {ArrowUpRight,FlaskConical} from "lucide-react";
import {get} from "./api";
import HomeShelves from "./home-shelves";
import {absolute,pageMetadata} from "./seo";
import JsonLd from "./json-ld";

export const metadata = pageMetadata("/", "Movie Recommendations by Mood",
  "Find a movie for tonight. Take the mood quiz solo or with a friend, explore hidden gems, or get recommendations based on a film you love.");

function LabWave() {
  // Three identical periods let the strip move one full cycle without a seam.
  return <span className="lab-wave" aria-hidden="true">
    <svg viewBox="0 0 1800 160" preserveAspectRatio="none" fill="none" stroke="currentColor">
      {Array.from({length:13},(_,i)=>{
        const offset=(i-6)*9;
        const bend=36-(i-6)**2/3;
        const cycle=`c100 ${-bend} 200 ${-2*offset-bend} 300 ${-2*offset} s200 ${2*offset+bend} 300 ${2*offset}`;
        return <path key={i} d={`M0 ${80+offset}`+cycle.repeat(3)} vectorEffect="non-scaling-stroke"/>;
      })}
    </svg>
  </span>;
}

export default async function Home({searchParams}) {
  const {q,category,id,view}=await searchParams;
  if(view==="details" && /^\d+$/.test(id)) redirect("/movie/"+id);
  if(q) redirect("/search?q="+encodeURIComponent(q));
  if(category) redirect("/discover?category="+encodeURIComponent(category));
  const feeds={
    trending:get("/home",{category:"trending",limit:20}).catch(()=>null),
    top:get("/home",{category:"top_rated",candidates:true}).catch(()=>null),
    gems:get("/home",{category:"gems",candidates:true}).catch(()=>null)
  };
  return <>
    <HomeShelves initialTime={Date.now()} feeds={feeds}/>
    <Link href="/compare" className="panel row spread callout"><FlaskConical/><div><h2>Recommendation Lab</h2>
      <p>Compare your picks by mood or find stories like a movie you love.</p></div>
      <LabWave/><ArrowUpRight/></Link>
    <JsonLd data={{"@type":"WebSite", name:"Cinewatch", url:absolute("/"), description:metadata.description}}/>
  </>;
}
