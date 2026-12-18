import Link from "next/link";
import {cache} from "react";
import {get} from "../api";
import {Grid} from "../ui";
import {absolute,pageMetadata} from "../seo";
import JsonLd from "../json-ld";

const labels={trending:"Trending",popular:"Popular",top_rated:"Top rated",gems:"Hidden gems",now_playing:"Now playing",upcoming:"Upcoming"};
const titles={trending:"Discover Movies",popular:"Popular Movies",top_rated:"Top-Rated Movies",
  gems:"Hidden Gems in Film",now_playing:"Movies Now Playing",upcoming:"Upcoming Movies"};

function discoverUrl(category,page=1,filters={}) {
  const query=new URLSearchParams();
  if(category!=="trending") query.set("category",category);
  if(page>1) query.set("page",page);
  for(const [key,value] of Object.entries(filters)) query.set(key,value);
  return query.size ? "/discover?"+query : "/discover";
}

const discovery=cache(async (category,page,genre,language)=>{
  const filters=Object.fromEntries(Object.entries({genre,language}).filter(([,v])=>v));
  const movies=await get("/home",{category,page,limit:20,...filters}).catch(()=>null);
  return {category,page,filters,movies};
});

async function loadDiscovery(searchParams) {
  const params=await searchParams;
  const category=typeof params.category==="string" && Object.hasOwn(labels,params.category)?params.category:"trending";
  const page=Math.min(500,Math.max(1,parseInt(params.page)||1));
  return discovery(category,page,String(params.genre||""),String(params.language||""));
}

export async function generateMetadata({searchParams}) {
  const {category,page,filters,movies}=await loadDiscovery(searchParams);
  const title=titles[category]+(page>1?" – Page "+page:"");
  return pageMetadata(discoverUrl(category,page,filters),title,
    `${title} on Cinewatch. Browse films by genre or original language, check ratings and find similar movies to add to your watchlist.`,
    {index:!!movies?.length && !Object.keys(filters).length});
}

export default async function Page({searchParams}) {
  const [{category,page,filters,movies},opts]=await Promise.all([loadDiscovery(searchParams),get("/moods").catch(()=>null)]);
  const language=new Intl.DisplayNames(["en"],{type:"language"});
  const url=p=>discoverUrl(category,p,filters);
  return <>
    <h1>{category==="trending"?"Discover movies":titles[category]}</h1>
    <div className="row tabs" role="group" aria-label="Movie category">{Object.entries(labels).map(([id,label])=><Link key={id} className="chip" aria-current={category===id?"page":undefined} href={discoverUrl(id)}>{label}</Link>)}</div>
    {opts&&<form className="row controls filters" key={url(page)} action="/discover">
      <input type="hidden" name="category" value={category==="gems"?category:"popular"}/>
      <select className={filters.genre?"filtered":""} aria-label="Genre" name="genre" defaultValue={filters.genre||""}><option value="">All genres</option>
        {Object.entries(opts.genres).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <select className={filters.language?"filtered":""} aria-label="Original language" name="language" defaultValue={filters.language||""}><option value="">All languages</option>
        {opts.languages.map(k=><option key={k} value={k}>{k==="cn"?"Cantonese":language.of(k)}</option>)}</select>
      <button className="secondary">Filter local catalog</button>
      {!!Object.keys(filters).length&&<Link className="accent" href={discoverUrl(category)}>Clear filters</Link>}
    </form>}
    {movies?.[0]?.source==="catalog"&&<p className="catalog">Showing the local catalog. {category==="trending"&&"Live trends unavailable."}</p>}
    {movies?.length?<Grid movies={movies}/>:<div className="empty" role="status">{movies?"No more movies found.":"This feed is unavailable. Try another category."}{!movies?<a className="accent" href={url(page)}>Retry</a>:<Link href="/discover" className="accent">All movies</Link>}</div>}
    <div className="row controls pagination">{page>1&&<Link className="chip" href={url(page-1)}>Previous</Link>}
      <span aria-current="page">Page {page}</span>
      {movies?.length===20 && page<500&&<Link className="chip" href={url(page+1)}>Next</Link>}</div>
    {!!movies?.length&&<JsonLd data={{"@type":"ItemList", name:titles[category],
      itemListElement:movies.map((m,i)=>({"@type":"ListItem",position:i+1,url:absolute("/movie/"+m.tmdb_id)}))}}/>}
  </>;
}
