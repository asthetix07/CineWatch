import Link from "next/link";
import {get} from "../api";
import {Grid} from "../ui";
import {pageMetadata} from "../seo";

export const metadata = pageMetadata("/search", "Search Movies",
  "Search Cinewatch by movie title and year to find a specific release and similar films.", {index:false});

export default async function SearchPage({searchParams}) {
  const {q="",page="1"}=await searchParams;
  const query=String(q).trim().slice(0,120);
  const n=Math.min(10,Math.max(1,parseInt(page)||1));
  const result=query&&await get("/tmdb/search",{query,page:n}).catch(()=>null);
  return <>
    <b>Movie search</b><h1>{query?"Results for “"+query+"”":"Search movies"}</h1>
    {result?.offline && <p className="catalog">Showing local titles while TMDB is unavailable.</p>}
    {result?.cards?.length?<Grid movies={result.cards}/>:<div className="empty" role="status">{!query?"Use the search box above.":result?"No matches. Try the original title or a different year.":"Search unavailable. Try again."}{query&&!result?<a className="accent" href={"/search?"+new URLSearchParams({q:query,page:n})}>Retry</a>:<Link className="accent" href="/discover">Explore movies</Link>}</div>}
    <div className="row pagination">{n>1&&<Link className="chip" href={"/search?"+new URLSearchParams({q:query,page:n-1})}>Previous page</Link>}
    {n<Math.min(result?.total_pages||0,10)&&<Link className="chip" href={"/search?"+new URLSearchParams({q:query,page:n+1})}>Next page</Link>}</div>
  </>;
}
