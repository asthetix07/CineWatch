"use client";
import {useState,useEffect,useRef} from "react";
import {MovieButton,Grid,Actions,Poster,Meta} from "../ui";
import {useLibrary,lists,profile,initial,language,read} from "../store";
import {Bookmark,Heart,Eye,EyeOff,Upload,Download,Trash2,Ellipsis,Share2} from "lucide-react";
import {useReorder} from "../motion";
import Skeleton from "../skeleton";
import Link from "next/link";
import Dialog from "../dialog";
import ShareList,{shareLimit} from "./share-list";

function validate(data) {
  if (!data||Array.isArray(data)||typeof data!=="object"||Object.keys(data).length>4000) throw Error();
  return Object.fromEntries(Object.entries(data).map(([id,e])=>{
    const m=e.movie;
    if(!Number.isSafeInteger(m.tmdb_id)||m.tmdb_id<=0||String(m.tmdb_id)!==id||typeof m.title!=="string"
        || !Object.keys(lists).some(k=>e[k]===true)) throw Error();
    const movie={tmdb_id:m.tmdb_id,title:m.title.slice(0,200),poster_url:typeof m.poster_url==="string"&&m.poster_url.startsWith("https://image.tmdb.org/t/p/")?m.poster_url:null,
      release_date:String(m.release_date||"").slice(0,10),original_language:String(m.original_language||"").slice(0,2),
      runtime:Number(m.runtime)||0,genres:(m.genres||[]).filter(g=>Number.isInteger(g.id)).map(g=>({id:g.id,name:String(g.name)})),
      moods:(m.moods||[]).filter(k=>typeof k==="string"&&/^[a-z_]{1,20}$/.test(k)).slice(0,2)};
    return [id,{movie,time:Number(e.time)||0,...Object.fromEntries(Object.keys(lists).map(k=>[k,e[k]===true]))}];
  }));
}
function DNA({items}) {
  const taste=profile(initial,items).taste;
  const genres=Object.values(items).flatMap(e=>e.movie.genres||[]);
  const votes=read("votes",[]);
  const ranked=Object.entries(taste).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,8);
  return <section className="panel"><h2>Your taste</h2>
    <p>{Object.values(items).filter(x=>x.watched).length} watched · {Object.values(items).filter(x=>x.liked).length} favorites
      {votes.length>0 && " · "+votes.length+(votes.length===1?" list comparison":" list comparisons")}</p>
    {ranked.map(([k,v])=><label className="slider" key={k}>{genres.find(g=>String(g.id)===k)?.name||(k.length===2?language(k):k.replace("_"," "))}<meter value={v}/></label>)}
    {!ranked.length&&<p>Favorite or save movies to reveal your preferences.</p>}</section>;
}
export default function Watchlist() {
  const {items,save,ready}=useLibrary();
  const [tab,select]=useState("saved");
  const [sort,order]=useState("recent");
  const [filter,search]=useState("");
  const [editing,edit]=useState(null);
  const activeList=useRef(null);
  const [sharing,share]=useState(false);
  const [shared,setShared]=useState(null);
  const [note,say]=useState("");
  useEffect(()=>{
    const q=new URLSearchParams(location.search).get("ids");
    if(!q) return;
    const list=[...new Set(q.split(",").filter(id=>/^[1-9]\d{0,9}$/.test(id)))].slice(0,shareLimit);
    setShared([]);
    if(!list.length){say("No valid movies in this link.");return;}
    Promise.all(list.map(id=>fetch("/api/movie/id/"+id).then(r=>r.ok?r.json():null).catch(()=>null)))
      .then(m=>{setShared(m.filter(Boolean));if(m.some(x=>!x))say("Some films are unavailable.");});
  },[]);
  const movies=Object.values(items).filter(e=>e[tab]&&e.movie.title.toLowerCase().includes(filter.toLowerCase()))
    .sort((a,b)=>sort==="title"?a.movie.title.localeCompare(b.movie.title):sort==="year"?String(b.movie.release_date).localeCompare(a.movie.release_date):b.time-a.time).map(e=>e.movie);
  const root=useReorder();
  const Icon={saved:Bookmark,watched:Eye,liked:Heart,hidden:EyeOff}[tab];
  if(shared) return <><h1>Shared movie night</h1>{shared.length||note?<Grid movies={shared}/>:<Skeleton type="movies"/>}<p>{note}</p><button className="accent" onClick={()=>{history.replaceState(null,"","/watchlist");setShared(null);say("");}}>My movies</button></>;
  return <>
    <h1>My movies</h1><p>Your lists are saved in this browser. Download a backup to take them with you.</p>
    <div className="row tabs" role="group" aria-label="Movie lists">{Object.entries(lists).map(([k,v])=><button className="chip" key={k} ref={tab===k?activeList:null} aria-pressed={tab===k} onClick={()=>select(k)}>{v}</button>)}</div>
    <div className="row controls library-tools"><input type="search" placeholder="Filter by title" aria-label="Filter by title" value={filter} onChange={e=>search(e.target.value)}/>
      <select aria-label="Sort library" value={sort} onChange={e=>order(e.target.value)}>
        <option value="recent">Recently changed</option><option value="title">Title</option><option value="year">Release year</option>
      </select>
      <button className="secondary" disabled={!movies.length} aria-haspopup="dialog" onClick={()=>share(true)}>
        <Share2 size={16}/> Share list
      </button>
    </div>
    {note&&<p role="status" className="notice">{note}</p>}
    {!ready&&<Skeleton type="movies"/>}
    {!movies.length&&ready&&<div className="empty"><Icon/><h2>{filter?"No titles match your filter":"No movies here yet."}</h2>
      {filter?<button className="accent" onClick={()=>search("")}>Clear filter</button>:<Link className="accent" href="/discover">Explore movies</Link>}</div>}
    <div className="grid library" ref={root}>{movies.map(m=><article className="tile" data-movie={m.tmdb_id} key={m.tmdb_id}>
      <MovieButton className="title" id={m.tmdb_id}><span className="poster"><Poster m={m}/></span>{m.title}</MovieButton>
      <Meta m={m}/>
      <button className="movie-options" aria-label={"Manage "+m.title} aria-haspopup="dialog" onClick={()=>edit(m)}>
        <Ellipsis size={21}/>
      </button>
    </article>)}</div>
    {editing&&<Dialog title={editing.title} subtitle={<Meta m={editing}/>}
      leading={<span className="poster"><Poster m={editing} thumb/></span>}
      onDismiss={()=>{
        if(!items[editing.tmdb_id]?.[tab])activeList.current?.focus();
        edit(null);
      }}>
      <Actions movie={editing} labeled/>
      <form method="dialog" className="sheet-actions"><button className="primary">Done</button></form>
    </Dialog>}
    {sharing&&<ShareList movies={movies} items={items} name={lists[tab]} onDismiss={()=>share(false)}/>}
    {Object.keys(items).length>=5&&<DNA items={items}/>}
    <section className="panel management"><h2>Manage library</h2><div className="row">
      <a download="cinewatch.json" className="chip" href={"data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(items))}><Download size={16}/>Save backup</a>
      <label className="chip upload"><Upload size={16}/>Load backup<input className="sr-only" type="file" accept=".json" onChange={async e=>{
        try {const file=e.target.files[0];e.target.value="";if(!file)return;if(file.size>4000000)throw Error();
          save({...items,...validate(JSON.parse(await file.text()))});say("Library imported.");}
        catch{say("Choose a Cinewatch backup file.");}
      }}/></label>
      <button className="danger" onClick={()=>{if(confirm("Clear Cinewatch history, library and preferences on this device?")){
        for(const s of [localStorage,sessionStorage]) Object.keys(s).filter(k=>k.startsWith("cw.")).forEach(k=>s.removeItem(k));
        save({});say("Your Cinewatch data has been cleared.");
      }}}><Trash2 size={16}/>Clear my data</button>
    </div></section>
  </>;
}
