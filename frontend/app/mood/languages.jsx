"use client";
import {useId,useMemo,useRef,useState} from "react";
import {Search,Check,X} from "lucide-react";
import {language} from "../store";
import {usePopup} from "../popup";

const limit=20;
export default function Languages({codes,value=[],update}) {
  const [query,search]=useState("");
  const [open,show]=useState(false);
  const [index,move]=useState(0);
  const input=useRef();
  const id=useId();
  const choices=useMemo(()=>codes.map(code=>[code,language(code)]),[codes]);
  const found=choices.filter(([,name])=>name.toLowerCase().includes(query.trim().toLowerCase()));
  const active=open&&found[index]?id+"-"+index:undefined;
  usePopup(input,open,active);
  function toggle(code){
    if(value.includes(code))update(value.filter(k=>k!==code));
    else if(value.length<limit)update([...value,code]);
  }
  function close(){show(false);search("");move(0);}
  return <fieldset className="languages">
    <legend>Original languages</legend>
    <div className="row spread"><small id={id+"-hint"} role="status">{value.length?value.length+" of "+limit+" selected":"Leave empty for any language"}</small>
      {!!value.length&&<button className="accent" onClick={()=>update([])}>Clear selection</button>}</div>
    {!!value.length&&<div className="row selected">{value.map(k=><button className="chip" key={k}
      aria-label={"Remove "+language(k)} onClick={()=>toggle(k)}>{language(k)}<X size={15}/></button>)}</div>}
    <div className={"picker searchbox"+(open?" open":"")} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))close();}}>
      <Search size={18}/>
      <input role="combobox" aria-label="Search languages" placeholder="Search languages…" aria-expanded={open}
        aria-controls={open?id:undefined} aria-autocomplete="list" aria-activedescendant={active} aria-describedby={id+"-hint"}
        ref={input} value={query} onFocus={()=>show(true)} onClick={()=>show(true)}
        onChange={e=>{search(e.target.value);move(0);show(true);}}
        onKeyDown={e=>{
          if(e.key==="Escape"){close();return;}
          if(!["ArrowUp","ArrowDown","Enter","Home","End"].includes(e.key)||e.nativeEvent.isComposing)return;
          e.preventDefault();
          if(!open){show(true);return;}
          if(!found.length)return;
          if(e.key==="Enter")toggle(found[index][0]);
          else if(e.key==="Home"||e.key==="End")move(e.key==="Home"?0:found.length-1);
          else move((index+(e.key==="ArrowUp"?-1:1)+found.length)%found.length);
        }}/>
      {query&&<button aria-label="Clear language search" onClick={()=>{search("");move(0);input.current.focus();}}><X size={16}/></button>}
      {open&&<div className="suggestions" onMouseDown={e=>e.preventDefault()}>
        <div role="listbox" aria-label="Original languages" id={id} aria-multiselectable="true">
          {found.map(([k,name],i)=><button key={k} tabIndex={-1} role="option" id={id+"-"+i}
            aria-selected={value.includes(k)} disabled={value.length>=limit&&!value.includes(k)}
            className={index===i?"highlight":""} onClick={()=>{move(i);toggle(k);}}>
            {name}{value.includes(k)&&<Check size={16}/>}</button>)}
        </div>
        {!found.length&&<p role="status">No languages found. Try another name.</p>}
      </div>}
    </div>
  </fieldset>;
}
