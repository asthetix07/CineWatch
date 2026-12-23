"use client";
import {useCallback,useState} from "react";
import {Film} from "lucide-react";

const widths = {poster:[185,342,500],thumb:[92,154,185],art:[780,1280]};
export function Artwork({src,kind="poster",title,priority=false,sizes}) {
  const [broken,fail]=useState(null);
  // An SSR image can finish (or fail) before React attaches event handlers.
  const checkImage=useCallback(node=>{
    if(!node?.complete)return;
    if(node.naturalWidth)node.classList.add("loaded");
    else fail(src);
  },[src]);
  const backdrop=kind==="art";
  if(!src || broken===src) return backdrop ? null :
    <span aria-hidden="true" className="missing"><Film size={kind==="thumb"?16:28}/>{kind!=="thumb"&&title}</span>;
  const srcSet=src.startsWith("https://image.tmdb.org/t/p/w") ?
    widths[kind].map(w=>src.replace(/\/w\d+\//,"/w"+w+"/")+" "+w+"w").join(", ") : undefined;
  return <img ref={checkImage} key={src} className={backdrop?"art":"cover"} alt="" src={src} srcSet={srcSet}
    sizes={sizes || (backdrop?"100vw":kind==="thumb"?"56px":"(max-width:540px) 45vw, (max-width:940px) 28vw, 220px")}
    loading={priority?"eager":"lazy"} fetchPriority={priority?"high":"auto"} decoding="async"
    onLoad={e=>e.currentTarget.classList.add("loaded")} onError={()=>fail(src)}/>;
}

export function Poster({m,priority=false,thumb=false}) {
  return <Artwork src={m.poster_url} title={m.title} kind={thumb?"thumb":"poster"} priority={priority}
    sizes={priority?"(max-width:720px) 32vw, 260px":undefined}/>;
}
