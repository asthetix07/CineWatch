"use client";
import {useState,useEffect,useRef} from "react";
import {useRouter} from "next/navigation";
import {ArrowRight,Check,Sparkles,Users,X} from "lucide-react";
import {useOptions,read,write,initial} from "../store";
import {MoodButton} from "../moods";
import Skeleton from "../skeleton";
import Languages from "./languages";
import SearchBox from "../search";

export function Choices({options,value=[],update,max=2}) {
  return <div className={max===2?"mood-options":"row chips"}>{Object.entries(options).map(([k,label])=>{
    const active=value.includes(k);
    const toggle=()=>update(active?value.filter(x=>x!==k):[...value,k]);
    if(max===2)return <MoodButton name={k} key={k} selected={active} disabled={!active&&value.length>=max} onClick={toggle}>{label}</MoodButton>;
    return <button className="chip genre" key={k} aria-pressed={active} disabled={!active&&value.length>=max}
      onClick={toggle}><Check className="check" size={15}/>{label}</button>;
  })}</div>;
}

export function Reference({value,update}) {
  return value ? <button className="chip chosen-reference" aria-label={"Remove "+value.title} onClick={()=>update(null)}>{value.title} {value.release_date&&"("+value.release_date.slice(0,4)+")"} <X size={16}/></button> :
    <SearchBox onPick={update}/>;
}

export default function Quiz({edit,two,initialOptions}) {
  const router=useRouter();
  const options=useOptions(initialOptions);
  const [step,go] = useState(0);
  const [duo,group] = useState(two);
  const [q,set] = useState({...initial,desired_moods:[]});
  useEffect(()=>{
    if (edit) {
      const saved=read("quiz",initial,true);
      set(saved);group(!!saved.partner_moods?.length);
    }
  },[edit]);
  const heading=useRef();
  const [direction,face]=useState("forward");
  const moved=useRef(false);
  function change(n){
    moved.current=true;face(n>step?"forward":"backward");go(n);
  }
  useEffect(()=>{
    if(!moved.current)return;
    heading.current?.focus({preventScroll:true});
    window.scrollTo({top:0,behavior:"instant"});
  },[step]);
  if(!options) return <Skeleton type="quiz" label="Loading moods"/>;
  if(options.error) return <p role="alert">Couldn’t load the quiz. <button onClick={()=>location.reload()}>Retry</button></p>;
  const prefs=q.preferences;
  function pref(k,v) {set({...q,preferences:{...prefs,[k]:v}});}
  function choice(k,label,values) {
    return <fieldset><legend>{label}</legend><div className="row chips">{[[null,"Any"],...values].map(([v,t])=>
      <button key={t} className="chip" aria-pressed={(prefs[k]??null)===v} onClick={()=>pref(k,v)}>{t}</button>)}</div></fieldset>;
  }
  function next() {
    if (step<2) {change(step+1);return;}
    write("quiz",{...q,partner_moods:duo?q.partner_moods:[]},true);
    router.push("/recommendations");
  }
  const disabled = step===1 && (!q.desired_moods.length || (duo&&!q.partner_moods.length));
  return <section className="panel quiz">
    <div className="row spread"><b>Step {step+1} of 3</b>
      <button className="chip" aria-pressed={duo} onClick={()=>group(!duo)}><Users size={16}/> Movie night for two</button></div>
    <div role="progressbar" aria-label="Quiz progress" aria-valuemin="0" aria-valuemax="3" aria-valuenow={step+1}><span style={{transform:"scaleX("+((step+1)/3)+")"}}/></div>
    <div className={"question "+direction} key={step}>
    <h1 ref={heading} tabIndex={-1}>{["How are you feeling?","How do you want to feel?",duo?"Set your shared preferences":"Any preferences?"][step]}</h1>
    {step<2 && <p>{!step?"Choose up to two moods or skip ahead to how you want your movie to make you feel.":"Choose up to two."}</p>}
    {!step && <Choices options={Object.fromEntries(options.current.map(k=>[k,k[0].toUpperCase()+k.slice(1)]))} value={q.current_moods} update={v=>set({...q,current_moods:v})}/>}
    {step===1 && <>
      <div className={duo?"viewers":""}><div>{duo&&<h3>First viewer</h3>}
      <Choices options={options.desired} value={q.desired_moods} update={v=>set({...q,desired_moods:v})}/>
      </div>{duo&&<div><h3>Second viewer</h3><Choices options={options.desired} value={q.partner_moods} update={v=>set({...q,partner_moods:v})}/></div>}</div>
    </>}
    {step===2 && <>
      {choice("max_runtime","Available time",[[90,"Up to 90 min"],[120,"Up to 2 hours"],[150,"Up to 2½ hours"]])}
      <label className="company">Watching with
        <select value={prefs.company??""} onChange={e=>pref("company",e.target.value||null)}>
          <option value="">Any</option>
          {["alone","partner","friends","family"].map(k=><option key={k} value={k}>{k[0].toUpperCase()+k.slice(1)}</option>)}
        </select>
      </label>
      {prefs.company==="family"&&<p>Some movies may still be unsuitable for children. Check age ratings before watching.</p>}
      <Languages codes={options.languages} value={prefs.languages} update={v=>pref("languages",v)}/>
      <details className="extra"><summary>Intensity, release period & excluded genres</summary>
      {choice("intensity","Intensity",["light","balanced","intense"].map(k=>[k,k[0].toUpperCase()+k.slice(1)]))}
      {choice("period","Release period",[["classic","Before 2000"],["2000s","2000s"],["2010s","2010s"],["2020s","2020 onwards"]])}

      <fieldset><legend>Exclude genres</legend>
        <Choices options={options.genres} max={19} value={prefs.excluded_genres?.map(String)} update={v=>pref("excluded_genres",v.map(Number))}/></fieldset>
      </details>
      <fieldset><legend>A movie you like · optional</legend><Reference value={q.reference} update={v=>set({...q,reference:v})}/></fieldset>
    </>}
    </div>
    <div className="row spread controls">
      <button onClick={()=>step?change(step-1):router.back()}>Back</button>
      <button className="primary" disabled={disabled} onClick={next}>{step===2?<><Sparkles size={18}/>{duo?"Confirm and find our movies":"Find my movie"}</>:<>{!step&&!q.current_moods.length?"Skip":"Continue"}<ArrowRight size={17}/></>}</button>
    </div>
  </section>;
}
