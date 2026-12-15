import {notFound} from "next/navigation";
import Link from "next/link";
import {get} from "../../api";
import {Meta,Poster,ReferenceActions,Shelf} from "../../ui";
import {Artwork} from "../../artwork";
import {Star,Play} from "lucide-react";
import Providers from "./providers";
export default async function Movie({params}) {
  const {id}=await params;
  if (!/^\d+$/.test(id)) notFound();
  const result=await get("/movie/search",{query:"details",tmdb_id:id}).catch(()=>null);
  if(!result) return <p className="notice" role="alert">Couldn’t find this film. <a className="accent" href={"/movie/"+id}>Retry</a> · <Link href="/discover">Discover more</Link></p>;
  const m=result.movie_details;
  return <>
    <section className="panel featured detail">
      <Artwork kind="art" src={m.backdrop_url}/>
      <div className="poster"><Poster m={m} priority/></div>
      <div className="essentials"><div className="genres">{m.genres?.map(g=><span key={g.id}>{g.name}</span>)}</div>
        <h1>{m.title}</h1><Meta m={m}/>
        {!!m.vote_count&&<div className="score"><Star size={17} fill="currentColor"/>{m.vote_average?.toFixed(1)} <small>· {m.vote_count.toLocaleString("en-US")} votes</small></div>}
      </div>
      <div className="synopsis">
        <p>{m.overview||"No synopsis available."}</p>
        {m.director&&<p><strong>Directed by</strong> {m.director}</p>}
        {m.cast?.length>0&&<p><strong>Starring</strong> {m.cast.join(", ")}</p>}
        {m.trailer&&<a className="accent" href={m.trailer} target="_blank" rel="noreferrer"><Play size={16} fill="currentColor"/> Watch trailer ↗</a>}
        <ReferenceActions movie={m}/>
      </div>
    </section>
    <Providers id={id}/>
    <Shelf title="Similar stories" movies={result.tfidf_recommendations.map(r=>r.tmdb)}/>
    <Shelf title="A similar mood" movies={result.mood_recommendations}/>
    <Shelf title="More in these genres" movies={result.genre_recommendations}/>
  </>;
}
