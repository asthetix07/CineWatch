import Link from "next/link";
import {get} from "../api";
import {Grid} from "../ui";
const labels={trending:"Trending",popular:"Popular",top_rated:"Top rated",gems:"Hidden gems",now_playing:"Now playing",upcoming:"Upcoming"};
export default async function Page({searchParams}) {
  const params=await searchParams;
  const category=Object.hasOwn(labels,params.category)?params.category:"trending";
  const page=Math.min(500,Math.max(1,parseInt(params.page)||1));
  const filters=Object.fromEntries(["genre","language"].filter(k=>params[k]).map(k=>[k,params[k]]));
  const [movies,opts]=await Promise.all([get("/home",{category,page,limit:20,...filters}).catch(()=>null),get("/moods").catch(()=>null)]);
  const language=new Intl.DisplayNames(["en"],{type:"language"});
  const url=p=>"/discover?"+new URLSearchParams({category,page:p,...filters});
  return <>
    <h1>Discover movies</h1>
    <div className="row tabs" role="group" aria-label="Movie category">{Object.entries(labels).map(([id,label])=><Link key={id} className="chip" aria-current={category===id?"page":undefined} href={"/discover?category="+id}>{label}</Link>)}</div>
    {opts&&<form className="row controls filters" key={url(page)} action="/discover">
      <input type="hidden" name="category" value={category==="gems"?category:"popular"}/>
      <select className={filters.genre?"filtered":""} aria-label="Genre" name="genre" defaultValue={filters.genre||""}><option value="">All genres</option>
        {Object.entries(opts.genres).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <select className={filters.language?"filtered":""} aria-label="Original language" name="language" defaultValue={filters.language||""}><option value="">All languages</option>
        {opts.languages.map(k=><option key={k} value={k}>{k==="cn"?"Cantonese":language.of(k)}</option>)}</select>
      <button className="secondary">Filter local catalog</button>
      {!!Object.keys(filters).length&&<Link className="accent" href={"/discover?category="+category}>Clear filters</Link>}
    </form>}
    {movies?.[0]?.source==="catalog"&&<p className="catalog">Showing the local catalog. {category==="trending"&&"Live trends unavailable."}</p>}
    {movies?.length?<Grid movies={movies}/>:<div className="empty" role="status">{movies?"No more movies found.":"This feed is unavailable. Try another category."}{!movies?<a className="accent" href={url(page)}>Retry</a>:<Link href="/discover" className="accent">All movies</Link>}</div>}
    <div className="row controls pagination">{page>1&&<Link className="chip" href={url(page-1)}>Previous</Link>}
      <span aria-current="page">Page {page}</span>
      {movies?.length===20 && page<500&&<Link className="chip" href={url(page+1)}>Next</Link>}</div>
  </>;
}
