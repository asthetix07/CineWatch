"use client";
import {useEffect,useState} from "react";
import {read,write} from "../../store";

const regions="IN US GB CA AU NZ IE AE SG JP KR BR FR ES IT DE MX NL PH ZA ID PL HK SE TR TH CH DK AT AR PT PK BD FI NO BE CZ CL CO TW MY SA EG IL GR HU RO PE UA VN IS".split(" ");
export default function Providers({id}) {
  const [region,set]=useState("");
  const [data,show]=useState(null);
  const [attempt,retry]=useState(0);
  const countries=new Intl.DisplayNames(["en"],{type:"region"});
  useEffect(()=>set(read("region","IN")),[]);
  useEffect(()=>{
    if(!region) return;
    const controller=new AbortController();
    show(null);
    fetch("/api/movie/"+id+"/providers?region="+region,{signal:controller.signal})
      .then(r=>r.ok?r.json():Promise.reject()).then(show).catch(()=>{if(!controller.signal.aborted)show({failed:true});});
    return ()=>controller.abort();
  },[region,id,attempt]);
  if(!region) return <div className="panel providers pulse" role="status" aria-label="Loading viewing options"/>;
  return <section className="panel providers">
    <div className="row spread"><h2>Where to watch</h2>
      <select value={region} aria-label="Country" onChange={e=>{set(e.target.value);write("region",e.target.value);}}>
        {regions.map(c=><option value={c} key={c}>{countries.of(c)}</option>)}
      </select></div>
    {!data?<p role="status">Checking availability…</p>:data.failed?<p>Couldn’t check availability. <button className="accent" onClick={()=>retry(attempt+1)}>Retry</button></p>:!data.link?<p>No viewing information available in this region.</p>:<>
      {Object.entries({flatrate:"Subscription",free:"Free",ads:"With ads",rent:"Rent",buy:"Buy"}).map(([k,label])=>
        data[k]?.length>0&&<p key={k}><strong>{label}</strong> · {data[k].map(m=>m.provider_name).join(", ")}</p>)}
      <a className="accent" href={data.link} target="_blank" rel="noreferrer">Check viewing options on TMDB ↗</a></>}
    <small>Availability from JustWatch via TMDB. Listings may change.</small>
  </section>;
}
