import {notFound} from "next/navigation";
import {cache} from "react";
import Link from "next/link";
import {get} from "../../api";
import {absolute,pageMetadata} from "../../seo";
import JsonLd from "../../json-ld";
import {Meta,Poster,ReferenceActions,Shelf} from "../../ui";
import {Artwork} from "../../artwork";
import {Star,Play} from "lucide-react";
import Providers from "./providers";

const loadMovie = cache(async id => {
  if (!/^[1-9]\d{0,9}$/.test(id)) notFound();
  try {
    return await get("/movie/search",{query:"details",tmdb_id:id});
  } catch (error) {
    if (error.cause===404) notFound();
    return null;
  }
});

export async function generateMetadata({params}) {
  const {id}=await params;
  const m=(await loadMovie(id))?.movie_details;
  if (!m) return {title:"Movie unavailable | Cinewatch", robots:{index:false,follow:true}};
  const name=m.title+(m.release_date ? " ("+m.release_date.slice(0,4)+")" : "");
  const overview=m.overview?.trim().replace(/\s+/g," ");
  const description=overview || "Explore "+name+", check viewing options and find similar movies on Cinewatch.";
  const image=m.backdrop_url || m.poster_url;
  return pageMetadata("/movie/"+m.tmdb_id, name+" – Similar Movies and Where to Watch",
    description.length>160 ? description.slice(0,157).replace(/\s+\S*$/,"")+"…" : description,
    {type:"video.movie",image:image && {url:image,alt:name}});
}

function movieSchema(m) {
  const person=name=>({"@type":"Person", name});
  return {
    "@type":"Movie", name:m.title, url:absolute("/movie/"+m.tmdb_id),
    description:m.overview || undefined, image:m.poster_url || m.backdrop_url || undefined,
    datePublished:m.release_date || undefined, inLanguage:m.original_language || undefined,
    duration:m.runtime ? "PT"+m.runtime+"M" : undefined, genre:m.genres?.map(g=>g.name),
    director:m.director ? person(m.director) : undefined, actor:m.cast?.map(person),
  };
}

export default async function Movie({params}) {
  const {id}=await params;
  const result=await loadMovie(id);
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
    <JsonLd data={movieSchema(m)}/>
  </>;
}
