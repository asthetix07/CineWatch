"use client";
import {useEffect,useId,useRef} from "react";
import {X} from "lucide-react";

export default function Dialog({title,leading,subtitle,onDismiss,children}) {
  const ref=useRef(null);
  const heading=useId();
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} aria-labelledby={heading} className="sheet"
    onClose={e=>{if(!e.currentTarget.open)onDismiss();}}
    onClick={e=>{if(e.target===e.currentTarget)ref.current.close();}}>
    <div className="sheet-body">
      <div className="row spread sheet-title">
        {leading}
        <div className="sheet-heading">
          <h2 id={heading}>{title}</h2>
          {subtitle}
        </div>
        <button aria-label="Close" onClick={()=>ref.current.close()}><X size={20}/></button>
      </div>
      {children}
    </div>
  </dialog>;
}
