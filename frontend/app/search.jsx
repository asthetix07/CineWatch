"use client";
import {useEffect,useId,useRef,useState} from "react";
import {flushSync} from "react-dom";
import {useRouter} from "next/navigation";
import {Search,X,History,Sparkles,ArrowLeft} from "lucide-react";
import {read,write} from "./store";
import {Poster} from "./artwork";
import Skeleton from "./skeleton";
import {usePopup} from "./popup";

export default function SearchBox({onPick}) {
  const router=useRouter();
  const id=useId();
  const input=useRef(), trigger=useRef();
  const [value,setValue]=useState("");
  const [active,setActive]=useState(false);
  const [state,setState]=useState("idle");
  const [items,setItems]=useState([]);
  const [recent,setRecent]=useState([]);
  const [index,setIndex]=useState(-1);
  const [retry,setRetry]=useState(0);
  const q=value.trim();
  const choices=q?items:onPick?[]:recent;
  const activeId=active&&choices[index]!==undefined?id+"-"+index:undefined;
  usePopup(input,active,activeId);
  function open(){
    flushSync(()=>setActive(true));
    input.current.focus();input.current.select();
  }
  function close(){
    flushSync(()=>setActive(false));
    input.current.blur();
    trigger.current?.focus();
  }
  useEffect(()=>{
    if(onPick)return;
    function shortcut(e){
      if(!document.querySelector("dialog[open]")&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();open();}
    }
    window.addEventListener("keydown",shortcut);
    return ()=>window.removeEventListener("keydown",shortcut);
  },[onPick]);
  useEffect(()=>{
    setIndex(-1);setItems([]);
    if(!active||!q){setState("idle");return;}
    setState("loading");
    const ctrl=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const res=await fetch("/api/search/suggest?"+new URLSearchParams({query:q,indexed:!!onPick}),{signal:ctrl.signal});
        if(!res.ok)throw Error();
        const data=await res.json();
        if(!ctrl.signal.aborted){setItems(data);setState("done");}
      }catch{if(!ctrl.signal.aborted)setState("error");}
    },300);
    return ()=>{clearTimeout(timer);ctrl.abort();};
  },[active,q,!!onPick,retry]);
  function choose(entry){
    const movie=typeof entry==="string"?null:entry;
    const term=typeof entry==="string"?entry:q;
    if(!movie&&(!term||onPick))return;
    input.current.blur();setActive(false);setValue("");
    if(onPick){onPick(movie);return;}
    if(term)write("recent",[term,...recent.filter(t=>t!==term)].slice(0,5));
    router.push(movie?"/movie/"+movie.tmdb_id:"/search?q="+encodeURIComponent(term));
  }
  return <>
    {!onPick&&<button className="search-trigger" ref={trigger} aria-label="Search movies" onClick={open}><Search size={21}/></button>}
    <form className={"searchbox picker"+(active?" open":"")} role="search" aria-label={onPick?"Similar stories":"Movies"}
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setActive(false);}}
      onKeyDown={e=>{if(e.key==="Escape")close();}}
      onSubmit={e=>{e.preventDefault();choose(choices[index]||(onPick?items[0]:null));}}>
      {!onPick&&<button className="close-search" type="button" aria-label="Close search" onClick={close}><ArrowLeft size={20}/></button>}
      <Search className="lens" size={18}/>
      <input type="text" role="combobox" aria-controls={active?id:undefined} aria-expanded={active}
        aria-activedescendant={activeId} aria-autocomplete="list" enterKeyHint="search"
        ref={input} maxLength={120} placeholder={onPick?"Choose a movie you like…":"Search movies…"}
        aria-label={onPick?"Choose a movie you like":"Search movies"} value={value} autoComplete="off"
        onFocus={()=>{setActive(true);setRecent(read("recent",[]));}}
        onChange={e=>{setValue(e.target.value);setActive(true);}}
        onKeyDown={e=>{
          if(["ArrowDown","ArrowUp"].includes(e.key)&&choices.length){
            e.preventDefault();
            setIndex(i=>e.key==="ArrowDown"?(i+1)%choices.length:(i<1?choices.length:i)-1);
          }
        }}/>
      {value?<button type="button" aria-label="Clear search" onClick={()=>{setValue("");input.current.focus();}}><X size={17}/></button>:!onPick&&<kbd>Ctrl K</kbd>}
      <div className="suggestions" inert={!active} onMouseDown={e=>e.preventDefault()}>
        <div role="listbox" id={id} aria-label={q?"Movies":"Recent searches"}>
          {choices.map((m,i)=><button type="button" tabIndex={-1} key={m.tmdb_id??m} id={id+"-"+i} role="option"
            aria-selected={index===i} onClick={()=>choose(m)}>
            {q?<><span className="poster"><Poster m={m} thumb/></span><span>{m.title}</span><small>{m.release_date?.slice(0,4)}</small></>:<><History size={16}/>{m}</>}
          </button>)}
        </div>
        {state==="loading"&&<Skeleton type="suggest" label="Searching movies"/>}
        {state==="done"&&!items.length&&<p role="status">{onPick?"We couldn’t match that title. Try another movie.":"No matching movies."}</p>}
        {state==="error"&&<button type="button" onClick={()=>setRetry(retry+1)}>Search failed. Retry</button>}
        {!q&&!onPick&&!!recent.length&&<button type="button" onClick={()=>{setRecent([]);write("recent",[]);}}>Clear history</button>}
        {onPick&&!q&&<p>Search by title and optional year.</p>}
        {!onPick&&<button type="button" className="accent" onClick={()=>{setActive(false);router.push("/mood");}}><Sparkles size={16}/> Find a movie by mood</button>}
      </div>
    </form>
  </>;
}
