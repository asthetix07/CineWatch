"use client";
import {useLayoutEffect} from "react";

export function usePopup(input,open,activeId) {
  useLayoutEffect(()=>{
    if(!open)return;
    const field=input.current;
    const viewport=window.visualViewport;
    function measure(){
      const rect=field.getBoundingClientRect();
      const bottom=(viewport?.height??innerHeight)+(viewport?.offsetTop??0);
      const above=rect.top-(viewport?.offsetTop??0)-92;
      const below=bottom-rect.bottom-28;
      const flip=below<190&&above>below;
      const box=field.closest(".picker");
      box.classList.toggle("above",flip);
      box.style.setProperty("--room",Math.max(72,flip?above:below)+"px");
    }
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(field.closest("fieldset")??field);
    window.addEventListener("scroll",measure,{passive:true});
    window.addEventListener("resize",measure);
    viewport?.addEventListener("resize",measure);
    viewport?.addEventListener("scroll",measure);
    return ()=>{
      observer.disconnect();
      window.removeEventListener("scroll",measure);
      window.removeEventListener("resize",measure);
      viewport?.removeEventListener("resize",measure);
      viewport?.removeEventListener("scroll",measure);
    };
  },[open,input]);
  useLayoutEffect(()=>{
    if(open&&activeId)document.getElementById(activeId)?.scrollIntoView({block:"nearest"});
  },[activeId,open]);
}
