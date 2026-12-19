"use client";
import {useEffect,useState,useRef} from "react";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";
import {Bookmark,Heart,Eye,EyeOff,Star,Film,ArrowRight,ChevronRight,ChevronLeft,Sparkles,
  Dices,Compass,FlaskConical,House,Users,ArrowUpRight,Clapperboard} from "lucide-react";
import {Poster,Artwork} from "./artwork";
import {MoodButton} from "./moods";
import {motionAllowed,useReorder} from "./motion";
export {Poster} from "./artwork";
import SearchBox from "./search";
import {useLibrary,language,lists,post,profile,homeProfile,read,write,initial} from "./store";

export function Header(){
  const path = usePathname();
  const header=useRef();
  useEffect(()=>{
    function scroll(){header.current?.style.setProperty("--shade",String(.56+.24*Math.min(scrollY/120,1)));}
    scroll();
    window.addEventListener("scroll",scroll,{passive:true});
    return ()=>window.removeEventListener("scroll",scroll);
  },[]);
  return <header ref={header}><div className="frame bar">
    <Link className="brand" href="/"><img src="/icon.png" width="38" height="38" alt=""/>Cinewatch</Link>
    <nav aria-label="Primary">{[["/","Home",House],["/discover","Discover",Compass],["/mood","Mood quiz",Sparkles],["/compare","Lab",FlaskConical]].map(([url,name,Icon])=>
      <Link key={url} href={url} aria-current={path===url?"page":undefined}><Icon size={18}/>{name}</Link>)}</nav>
    <SearchBox key={path}/>
    <Link className="saved" href="/watchlist" aria-label="My movies" aria-current={path==="/watchlist"?"page":undefined}><Bookmark size={18}/><span>My movies</span></Link>
  </div></header>;
}

export function Actions({movie,compact=false}) {
  const {items,toggle} = useLibrary();
  return <div className="actions">{Object.keys(lists).map((key,i)=>{
    if (compact && i>0) return null;
    const Icon = [Bookmark,Eye,Heart,EyeOff][i];
    const enabled = !!items[movie.tmdb_id]?.[key];
    const label = (enabled?"Remove from ":"Add to ")+lists[key]+" — "+movie.title;
    return <button key={key} data-list={key} title={label} aria-label={label} aria-pressed={enabled} onClick={()=>toggle(movie,key)}>
      <Icon size={compact?18:19} fill={enabled && [0,2].includes(i)?"currentColor":"none"}/></button>;
  })}</div>;
}
export function Why({m}) {
  return m.reasons?.length ? <details className="why"><summary>Why this movie?</summary>
    {m.reasons.map(t=><p key={t}>{t}</p>)}
    {Object.entries(m.signals||{}).map(([s,x])=><label key={s}>{s}<meter value={x}/>{x.toFixed(2)}</label>)}
  </details>:null;
}
export function Meta({m}) {
  return <small>{[m.release_date?.slice(0,4),m.runtime?m.runtime+" min":null,language(m.original_language)].filter(Boolean).join(" · ")}</small>;
}
function Movement({movie,original}){
  const old=original.find(x=>x.tmdb_id===movie.tmdb_id);
  if(!old)return null;
  const diff=old.rank-movie.rank;
  return <small className={"change "+(diff>0?"up":diff<0?"down":"")}>
    {diff?(diff>0?"↑ Up ":"↓ Down ")+Math.abs(diff)+" from #"+old.rank:"Same position"}
  </small>;
}

// Only construct a detail URL on user activation. Never publish it in a link.
export function MovieButton({id, ...props}) {
  const router=useRouter();
  return <button type="button" {...props} onClick={()=>{
    const path="/movie/"+id;
    if (window.location.pathname===path) router.refresh();
    else router.push(path);
  }}/>;
}

export function Grid({movies=[],ranked=false,rail=false,original}) {
  const {items} = useLibrary();
  const root=useReorder();
  return <div ref={root} className={rail?"rail":ranked?"grid ranked":"grid"}>
    {movies.map(m=><article className="tile" data-movie={m.tmdb_id} key={m.tmdb_id}>
      <div className="poster">
        <MovieButton id={m.tmdb_id} aria-label={"View "+m.title}><Poster m={m}/></MovieButton>
        {m.vote_average>0 && <span className="rating"><Star size={13} fill="currentColor"/>{m.vote_average.toFixed(1)}</span>}
        {!ranked && <Actions movie={m} compact/>}
      </div>
      <MovieButton className="title" id={m.tmdb_id}>{ranked && <b>#{m.rank} </b>}{m.title}</MovieButton>
      {original&&<Movement movie={m} original={original}/>}
      <Meta m={m}/>
      {ranked && <>
        <small>{[m.genres?.map(g=>g.name).join(" · "),m.vote_count?m.vote_count.toLocaleString("en-US")+" votes":null].filter(Boolean).join(" · ")}</small>
        <p>{m.reasons?.[0]}</p><Why m={m}/><Actions movie={m}/>
      </>}
      {!ranked && items[m.tmdb_id]?.watched && <small>Watched</small>}
    </article>)}
  </div>;
}

export function Shelf({title,movies,href,kicker,subtitle}) {
  const box = useRef();
  const {items} = useLibrary();
  const visible = movies?.filter(m=>m && !items[m.tmdb_id]?.hidden && !items[m.tmdb_id]?.watched);
  const [edges,setEdges]=useState([true,false]);
  useEffect(()=>{
    const row=box.current?.querySelector(".rail");
    if(!row) return;
    function measure(){
      const left=row.scrollLeft<2,right=Math.ceil(row.scrollLeft+row.clientWidth)>=row.scrollWidth-1;
      setEdges(prev=>prev[0]===left&&prev[1]===right?prev:[left,right]);
    }
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(row);
    row.addEventListener("scroll",measure,{passive:true});
    return ()=>{observer.disconnect();row.removeEventListener("scroll",measure);};
  },[visible?.length]);
  if (!visible?.length) return null;
  function move(dir) {
    const row=box.current.querySelector(".rail");
    const gap=parseFloat(getComputedStyle(row).columnGap);
    const unit=row.firstElementChild.getBoundingClientRect().width+gap;
    row.scrollBy({left:dir*unit*Math.max(1,Math.floor((row.clientWidth+gap+1)/unit)),behavior:motionAllowed()?"smooth":"instant"});
  }
  function keys(e){
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    const tile=e.target.closest(".tile");
    if(!tile)return;
    e.preventDefault();
    const next=e.key==="ArrowRight"?tile.nextElementSibling:tile.previousElementSibling;
    next?.querySelector(".poster > button")?.focus();
  }
  return <section className="shelf" ref={box} aria-label={title} onKeyDown={keys}>
    <div className="row spread"><div>{kicker && <b>{kicker}</b>}<h2>{title}</h2>{subtitle&&<small>{subtitle}</small>}</div>
      <div className="row">{href&&<Link className="accent" href={href}>View all <ArrowRight size={15}/></Link>}
      <button className="round" disabled={edges[0]} onClick={()=>move(-1)} aria-label={"Previous "+title}><ChevronLeft size={18}/></button>
      <button className="round" disabled={edges[1]} onClick={()=>move(1)} aria-label={"Next "+title}><ChevronRight size={18}/></button></div>
    </div>
    <Grid movies={visible} rail/>
  </section>;
}

export function Hero() {
  const router=useRouter();
  const [choice,select]=useState("");
  const quick=[["comfort","Comfort"],["laughter","Laugh"],["excitement","Thrills"],
    ["romance","Romance"],["escapism","Escape"],["mind_bending","Mind-bending"]];
  return <>
    <section className="hero">
      <Artwork kind="art" src="https://image.tmdb.org/t/p/w1280/8sNiAPPYU14PUepFNeSNGUTiHW.jpg" priority/>
      <div className="copy">
        <b><Sparkles size={15}/> Mood-based discovery</b>
        <h1>What are you in<br/>the mood for <em>tonight?</em></h1>
        <p>Pick a mood and get a shortlist made for your evening.</p>
        <div className="row">
          <Link href="/mood" className="primary"><Sparkles size={18}/>Find my movie</Link>
          <Link href="/surprise" className="secondary"><Dices size={19}/>Surprise me</Link>
        </div>
      </div>
      <MovieButton id={157336} className="credit"><Clapperboard size={15}/>Interstellar <span>2014</span><ArrowUpRight size={15}/></MovieButton>
    </section>
    <div className="quick row"><strong>Quick moods</strong>
      {quick.map(([value,name])=><MoodButton name={value} selected={choice===value} key={value} onClick={()=>{
        select(value);write("quiz",{...initial,desired_moods:[value]},true);router.push("/recommendations");
      }}>{name}</MoodButton>)}
      <Link href="/mood?two=1" className="chip duo"><Users size={17}/>For two</Link>
    </div>
  </>;
}

function librarySummary(picks) {
  if (!picks?.seed_counts || picks.fallback_used) return null;
  const {liked,saved}=picks.seed_counts;
  const sources=[liked && liked+" favorite"+(liked===1?"":"s"),saved && saved+" bookmark"+(saved===1?"":"s")];
  return "Based on "+sources.filter(Boolean).join(" and ");
}

export function Personalized() {
  const {ready,items} = useLibrary();
  const [picks,setPicks] = useState(null);
  const [unavailable,setUnavailable]=useState(false);
  const [attempt,retry]=useState(0);
  const [similar,setSimilar] = useState([]);
  const favorite=Object.values(items).filter(x=>x.liked && !x.hidden && x.movie.moods?.length).sort((a,b)=>b.time-a.time)[0]?.movie;
  useEffect(()=>{
    if(!ready) return;
    const ctrl = new AbortController();
    setUnavailable(false);
    const request=homeProfile(read("quiz",null,true),items);
    if(request) post(request.method,request.data,ctrl.signal)
      .then(r=>{if(!ctrl.signal.aborted) setPicks(r);})
      .catch(()=>{if(!ctrl.signal.aborted) setUnavailable(true);});
    else setPicks(null);
    if(favorite) post("hybrid",profile({...initial,desired_moods:favorite.moods,reference:favorite},items),ctrl.signal)
      .then(r=>{if(!ctrl.signal.aborted) setSimilar(r.results);})
      .catch(()=>{if(!ctrl.signal.aborted) setSimilar([]);});
    return ()=>ctrl.abort();
  },[ready,items,attempt]);
  const movies=picks?.results?.filter(m=>!items[m.tmdb_id]);
  return <>
    {unavailable&&<p className="notice" role="status">Couldn’t refresh your picks. <button className="accent" onClick={()=>retry(attempt+1)}>Retry</button></p>}
    <Shelf title="Picked for you" movies={movies} subtitle={librarySummary(picks)}/>
    {favorite&&<Shelf title={"Because you liked "+favorite.title} movies={similar}/>}</>;
}

export function ReferenceActions({movie}) {
  const router = useRouter();
  function run(path) {
    write("quiz",{...read("quiz",initial,true),reference:movie},true);
    router.push(path);
  }
  return <div className="row reference-actions">
    <Actions movie={movie}/>
    {movie.indexed ? <><button className="primary" onClick={()=>run("/mood?edit=1")}>Use as reference</button>
      <button className="secondary" onClick={()=>run("/compare")}>Compare in Lab</button></> :
      <small>Reference matching is available for indexed releases.</small>}
  </div>;
}
