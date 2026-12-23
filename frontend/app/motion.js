"use client";
import {useEffect,useLayoutEffect,useRef} from "react";

export const motionAllowed=()=>!window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// One reveal per mounted film, even when its shelf is scrolled back and forth.
// Cards are visible by default, including before hydration and without JS.
function useEntrances(root) {
  const seen=useRef(new WeakSet());
  useEffect(()=>{
    const list=root.current;
    if(!list || !("IntersectionObserver" in window))return;
    const preference=window.matchMedia("(prefers-reduced-motion: reduce)");
    const playing=new Set();
    const observer=new IntersectionObserver(entries=>{
      let order=0;
      for(const {target,isIntersecting} of entries){
        if(!isIntersecting)continue;
        observer.unobserve(target);
        seen.current.add(target);
        if(preference.matches || target.matches(":focus-within"))continue;
        const animation=target.animate([
          {translate:"0 18px",opacity:.28},
          {translate:"0 0",opacity:1}
        ],{duration:430,delay:Math.min(order++,5)*32,fill:"backwards",easing:"cubic-bezier(.16,1,.3,1)"});
        playing.add(animation);
        animation.onfinish=animation.oncancel=()=>playing.delete(animation);
      }
    },{rootMargin:"0px 0px -8px 0px"});
    const watch=()=>{
      for(const item of list.children){
        if(item.hasAttribute("data-movie")&&!seen.current.has(item))observer.observe(item);
      }
    };
    const changes=new MutationObserver(watch);
    changes.observe(list,{childList:true});
    watch();
    function cancel(){for(const animation of playing)animation.cancel();}
    preference.addEventListener("change",cancel);
    list.addEventListener("focusin",cancel);
    return ()=>{
      changes.disconnect();
      observer.disconnect();
      preference.removeEventListener("change",cancel);
      list.removeEventListener("focusin",cancel);
      cancel();
    };
  },[root]);
}

// Track actual layout positions so scrolling a shelf never counts as a reorder.
export function useReorder() {
  const root=useRef(null);
  useEntrances(root);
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
