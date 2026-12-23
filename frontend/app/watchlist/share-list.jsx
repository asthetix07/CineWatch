"use client";
import {useState} from "react";
import {Check,Copy,Share2} from "lucide-react";
import Dialog from "../dialog";
import {Poster} from "../artwork";

export const shareLimit=10;

export default function ShareList({movies,items,name,onDismiss}) {
  // The link is a snapshot of titles in display order. Never preselect hidden films.
  const initial=movies.filter(m=>!items[m.tmdb_id].hidden).slice(0,shareLimit).map(m=>m.tmdb_id);
  const [ids,setIds]=useState(initial);
  const [status,setStatus]=useState("");
  const selected=movies.filter(m=>ids.includes(m.tmdb_id));
  const link=location.origin+"/watchlist?ids="+selected.map(m=>m.tmdb_id).join(",");
  const canShare=typeof navigator.share==="function";
  function change(next){
    setStatus("");
    setIds(next);
  }
  async function copy(){
    try {await navigator.clipboard.writeText(link);setStatus("Link copied");}
    catch {setStatus("Copy the link below");}
  }
  async function share(){
    try {await navigator.share({title:"Movie night on Cinewatch",url:link});}
    catch(error){if(error.name!=="AbortError")setStatus("Copy the link below");}
  }
  return <Dialog title="Share list" onDismiss={onDismiss}>
    <p>Anyone with the link can see the titles you select from <strong>{name}</strong>. Your other lists stay private.</p>
    <div className="row spread selection-count">
      <strong aria-live="polite">{ids.length} {movies.length>shareLimit?"of "+shareLimit:ids.length===1?"movie":"movies"} selected</strong>
      {(ids.length>0||initial.length>0)&&<button className="accent" onClick={()=>change(ids.length?[]:initial)}>
        {ids.length?"Clear all":movies.length===initial.length?"Select all":"Restore selection"}
      </button>}
    </div>
    <div className="share-titles" role="group" aria-label="Movies to share">
      {movies.map(m=>{
        const id=m.tmdb_id,checked=ids.includes(id);
        return <label key={id}>
          <span className="poster"><Poster m={m} thumb/></span>
          <span>{m.title} <small>{[m.release_date?.slice(0,4),items[id].hidden&&"Hidden"].filter(Boolean).join(" · ")}</small></span>
          <input type="checkbox" checked={checked} disabled={!checked&&ids.length>=shareLimit}
            onChange={()=>change(checked?ids.filter(x=>x!==id):[...ids,id])}/>
        </label>;
      })}
    </div>
    {movies.length>shareLimit&&<small>Each link holds up to 10 movies. Uncheck a title to make room for another.</small>}
    {status&&<div role="status">{status}
      {status!=="Link copied"&&<input aria-label="List link" value={link} readOnly onFocus={e=>e.target.select()}/>}
    </div>}
    <div className="row sheet-actions">
      <button className={canShare?"secondary":"primary"} disabled={!ids.length} onClick={copy}>
        {status==="Link copied"?<Check size={17}/>:<Copy size={17}/>} Copy link
      </button>
      {canShare&&<button className="primary" disabled={!ids.length} onClick={share}><Share2 size={17}/> Share</button>}
    </div>
  </Dialog>;
}
