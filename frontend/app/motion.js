"use client";
import {useLayoutEffect,useRef} from "react";

export const motionAllowed=()=>!window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Track actual layout positions so scrolling a shelf never counts as a reorder.
export function useReorder() {
  const root=useRef(null);
  const prior=useRef(new Map());
  useLayoutEffect(()=>{
    const positions=new Map();
    const changes=[];
    const reduced=!motionAllowed();
    for(const el of root.current?.querySelectorAll("[data-movie]")||[]) {
      if (!el.offsetWidth) continue;
      const key=el.dataset.movie;
      const old=prior.current.get(key);
      const x=el.offsetLeft,y=el.offsetTop;
      positions.set(key,{x,y,width:el.offsetWidth});
      if(!old || reduced || old.width!==el.offsetWidth || (old.x===x && old.y===y)) continue;
      changes.push({el,x,y,old});
    }
    for(const {el,x,y,old} of changes){
      el.animate([{transform:"translate("+(old.x-x)+"px,"+(old.y-y)+"px)",opacity:.58},
        {transform:"none",opacity:1}],{duration:320,easing:"cubic-bezier(.2,0,0,1)"});
    }
    prior.current=positions;
  });
  return root;
}
