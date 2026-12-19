"use client";
import {useState,useEffect,useRef} from "react";
import Link from "next/link";
import {SlidersHorizontal, Dices, Sparkles, ArrowUpRight} from "lucide-react";
import {useLibrary,initial,post,profile,language,read,write,useOptions} from "./store";
import {MovieButton,Grid,Actions,Meta,Why,Poster} from "./ui";
import Skeleton from "./skeleton";
import {Artwork} from "./artwork";
import {MoodIcon} from "./moods";
import {useReorder} from "./motion";
import {Choices,Reference} from "./mood/quiz";

const names={hybrid:"Hybrid",mood:"Mood",tfidf:"TF-IDF",ai:"AI rerank"};
const descriptions={hybrid:"Combines mood, genre, rating, novelty and available personal or story signals.",
  tfidf:"Compares shared story terms with your reference. Similar words can describe very different films.",
  mood:"Ranks by mood alone. Tone estimates can miss a film’s ending.",
  ai:"NVIDIA Nemotron reorders the hybrid shortlist via OpenRouter. It can’t introduce new films."};

function Lead({m}) {
  return <div className="featured panel">
    <Artwork kind="art" src={m.backdrop_url}/>
    <MovieButton className="poster" aria-label={"View "+m.title} id={m.tmdb_id}><Poster priority m={m}/></MovieButton>
    <div className="essentials"><b>#1 · Tonight’s pick</b><h2>{m.title}</h2><Meta m={m}/>
      <div className="genres">{m.genres?.map(g=><span key={g.id}>{g.name}</span>)}</div>
      {m.vote_average>0&&<div className="score">★ {m.vote_average.toFixed(1)} {!!m.vote_count&&<small>· {m.vote_count.toLocaleString("en-US")} votes</small>}</div>}
    </div>
    <div className="synopsis">
      <p>{m.reasons?.[0]}</p><Why m={m}/>
      <div className="row"><MovieButton className="primary" id={m.tmdb_id}>View movie <ArrowUpRight size={16}/></MovieButton><Actions movie={m}/></div>
    </div>
  </div>;
}

function RankChange({before,now}) {
  const delta=before-now;
  return <small className={"change "+(!before?"unique":delta>0?"up":delta<0?"down":"")}
    aria-label={!before?"Only on this list":delta===0?"Same position":(delta>0?"Up ":"Down ")+Math.abs(delta)+" positions"}>
    {!before?"Unique":!delta?"Same":(delta>0?"↑ ":"↓ ")+Math.abs(delta)}
  </small>;
}

function Lab({result,ai,quiz,update,options,requestAI,loading}) {
  const [tab,select]=useState("mood");
  const [mobile,side]=useState(false);
  const [voted,vote]=useState(null);
  useEffect(()=>{if(ai){select("ai");side(true);}},[ai]);
  const leftRef=useReorder(), rightRef=useReorder();
  const rankings = {...result.rankings,...(ai?{ai:ai.results}:{})};
  const active = rankings[tab]?tab:"mood";
  const shared=rankings.hybrid.filter(m=>rankings[active].some(n=>n.tmdb_id===m.tmdb_id)).length;
  const weights = options.weights[result.reference_available?"reference":"solo"];
  function column(k,other,right) {
    return <div data-method={k} ref={right?rightRef:leftRef} className={"panel order "+(mobile===right?"visible":"")}>
      <div><h2>{names[k]}</h2><p>{descriptions[k]}</p></div>
      {rankings[k].map(m=>{
        const match=rankings[other].find(x=>x.tmdb_id===m.tmdb_id);

        return <div data-movie={m.tmdb_id} key={m.tmdb_id} className="position">
          <b>{m.rank}</b><MovieButton id={m.tmdb_id} className="poster" aria-label={"View "+m.title}><Poster m={m} thumb/></MovieButton>
          <div><MovieButton id={m.tmdb_id}>{m.title}</MovieButton><Meta m={m}/><Why m={m}/></div>
          <RankChange before={match?.rank} now={m.rank}/>
        </div>;
      })}
    </div>;
  }
  return <>
    <div className="panel settings">
      <details><summary>Desired experience</summary>
      <Choices options={options.desired} value={quiz.desired_moods} update={v=>v.length && update({...quiz,desired_moods:v})}/>
      </details>
      <div className="reference"><Reference value={quiz.reference} update={v=>update({...quiz,reference:v})}/></div>
      <details className="weights"><summary>Adjust hybrid weights</summary>
        <p>Available signals are normalized to 100%. Personal taste needs feedback on this device.</p>
        {Object.entries(weights).map(([k,w])=><label className="slider" key={k}>{k}
          <input type="range" min="0" max="100" value={quiz.weights?.[k]??w}
            onChange={e=>update({...quiz,weights:{...quiz.weights,[k]:+e.target.value}})}/>
          {Math.round((result.weights[k]||0)*100)}%</label>)}
        <button className="accent" onClick={()=>update({...quiz,weights:{}})}>Reset weights</button>
      </details>
    </div>
    <div className="row methods" role="group" aria-label="Compare hybrid with">
      {Object.keys(rankings).filter(k=>k!=="hybrid").map(k=><button key={k} data-method={k} className="chip" aria-pressed={active===k} onClick={()=>{select(k);side(true);}}>{names[k]}</button>)}
      {!ai&&<button className="primary" disabled={loading} onClick={requestAI}><Sparkles size={16}/>{loading?"Comparing…":"Compare with AI"}</button>}
    </div>
    <div className="switch" role="group" aria-label="Visible ranking">
      <button aria-pressed={!mobile} onClick={()=>side(false)}>Hybrid</button>
      <button aria-pressed={mobile} onClick={()=>side(true)}>{names[active]}</button>
    </div>
    <p className="timing">{shared} shared picks · Local comparison {result.elapsed_ms} ms {ai && " · OpenRouter "+ai.elapsed_ms+" ms"}</p>
    <div className="columns" style={{"--rows":1+Math.max(rankings.hybrid.length,rankings[active].length)}}>{column("hybrid",active,false)}{column(active,"hybrid",true)}</div>
    <div className="row"><strong>Which list do you prefer?</strong>{["hybrid",active].map(k=><button className="chip" key={k} aria-pressed={voted===k} onClick={()=>{
      vote(k);write("votes",[...read("votes",[]),{choice:k,against:active}].slice(-200));
    }}>{names[k]}</button>)}</div>
    <Link href="/about#benchmark" className="accent">View benchmarks <ArrowUpRight size={16}/></Link>
  </>;
}

export default function Picks({lab=false,surprise=false}) {
  const {ready,items}=useLibrary();
  const options=useOptions();
  const [quiz,setQuiz]=useState(null);
  const [result,setResult]=useState(null);
  const [request,setRequest]=useState(null);
  const [ai,setAI]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,say]=useState("");
  const [error,fail]=useState(false);
  const [attempt,retry]=useState(0);
  const version=useRef(0);
  const [pending,refresh]=useState(false);
  const excluded=Object.keys(items).filter(id=>items[id].watched||items[id].hidden).join(",");
  useEffect(()=>{if(ready) setQuiz(read("quiz",initial,true));},[ready]);
  useEffect(()=>{
    if(!quiz) return;
    const controller=new AbortController();
    const data=profile(quiz,items,surprise?read("draws",[],true):[]);
    version.current++;
    refresh(true);setRequest(data);setAI(null);fail(false);say("");setBusy(false);
    const method=lab?"compare":surprise?"surprise":quiz.partner_moods?.length?"group":"hybrid";
    const timer=setTimeout(()=>post(method,data,controller.signal).then(r=>{
      if(controller.signal.aborted) return;
      setResult(r);refresh(false);
      if(surprise && r.results.length) write("draws",[...read("draws",[],true),r.results[0].tmdb_id],true);
    }).catch(()=>{if(!controller.signal.aborted)fail(true);}),lab?160:0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[quiz,attempt,lab,surprise,excluded]);
  function update(next) {write("quiz",next,true);setQuiz(next);}
  async function requestAI() {
    const current=version.current;
    if(pending || busy) return;
    if(!result.ai_available) {say("AI is offline. Local results are still available.");return;}
    const key="ai.nemotron-3.5-rerank-8b."+result.catalog_version+"."+JSON.stringify(request);
    const hit=read(key,null,true);
    if(hit){setAI(hit);return;}
    setBusy(true);say("");
    try {
      const r=await post("rerank",request);
      if(current!==version.current) return;
      if(r.fallback_used || r.catalog_version!==result.catalog_version) throw Error();
      write(key,r,true);setAI(r);
    } catch {if(current===version.current) say("AI comparison unavailable. Your local picks are unchanged.");}
    finally {if(current===version.current)setBusy(false);}
  }
  const heading = <>
    <b>{lab?"Compare recommenders":quiz?.partner_moods?.length?"Movie night for two":"Cinewatch picks"}</b>
    <h1>{lab?"Recommendation Lab":surprise?"Your surprise pick":"Your picks for tonight"}</h1>
    {lab&&<p>Compare movies picked by mood, story or genre. Adjust the weights to see how the rankings change.</p>}
    {surprise&&<p>Get one random movie that fits your preferences. Try another pick or <Link className="accent" style={{display:"inline"}} href="/mood">choose a mood</Link>.</p>}
  </>;
  if(error||options?.error) return <>{heading}<p role="alert">Unable to load picks. <button onClick={()=>location.reload()}>Retry</button></p></>;
  if(!quiz||!result||!options) return <>{heading}<Skeleton type={lab?"lab":"picks"} label="Finding your movies"/></>;
  const prefs=quiz.preferences;
  const shown=(!lab&&ai?ai:result).results;
  return <div className="results" data-mood={quiz.desired_moods[0]}>
    {heading}
    <div className="row preferences">
      <strong><MoodIcon name={quiz.desired_moods[0]}/>{[...quiz.desired_moods,...(quiz.partner_moods||[])].map(k=>options.desired[k]).join(" · ")}</strong>
      {prefs.max_runtime && <small>Up to {prefs.max_runtime} min</small>}
      {!!prefs.languages?.length&&<small>{prefs.languages.map(language).join(", ")}</small>}
      {quiz.reference&&<small>Like {quiz.reference.title}</small>}
      <Link className="accent" href="/mood?edit=1"><SlidersHorizontal size={15}/> Refine</Link>
      <Link href="/mood">Try another mood</Link>
      {!lab&&<Link href="/compare" className="accent">Open Lab</Link>}
    </div>
    {quiz.reference&&!result.reference_available && <p>Reference unavailable for this catalog. Using mood and preferences.</p>}
    {prefs.company==="family"&&<p>Please check age ratings before watching.</p>}
    {!lab&&!surprise&&<div className="row controls refinements">
      <div className="refinement-options" role="group" aria-label="Refine recommendations">
      <button className="chip" aria-pressed={prefs.intensity==="light"} onClick={()=>update({...quiz,preferences:{...prefs,intensity:"light"}})}>Something lighter</button>
      <button className="chip" aria-pressed={quiz.desired_moods.includes("excitement")&&prefs.intensity==="intense"} onClick={()=>update({...quiz,desired_moods:["excitement"],preferences:{...prefs,intensity:"intense"}})}>More exciting</button>
      <button className="chip" aria-pressed={!!prefs.gems} onClick={()=>update({...quiz,preferences:{...prefs,gems:!prefs.gems}})}>Less mainstream</button>
      <button className="chip" disabled={prefs.max_runtime<=90 && !!prefs.max_runtime} onClick={()=>update({...quiz,preferences:{...prefs,max_runtime:prefs.max_runtime===120?90:120}})}>Shorter movies</button>
      </div>
      {!!shown.length && <button className="primary" disabled={busy||pending} onClick={()=>ai?setAI(null):requestAI()}><Sparkles size={16}/>{busy?"Comparing…":ai?"Show local ranking":"Compare with AI"}</button>}
      <Link href="/surprise"><Dices size={17}/> Random pick</Link>
    </div>}
    {!surprise && result.ai_available && <p className="disclosure">Compare with AI sends movie descriptions and the desired movie experience via OpenRouter. NVIDIA logs requests. <Link href="/about">How it works</Link></p>}
    <span className="sr-only" role="status">{pending?"Updating recommendations":shown.length?shown.length+" results. Top pick is "+shown[0].title:"No matches"}</span>
    {busy&&<p className="notice comparing" role="status">Comparing… Your local picks are still available.</p>}
    {message&&<p role="status" className="notice">{message}</p>}
    {result.relax.length>0&&<p>For more choices, review {result.relax.join(", ")}.</p>}
    {!shown.length && <p>No matches with these filters. <Link href="/mood?edit=1" className="accent">Adjust preferences</Link></p>}
    {lab?<Lab {...{result,ai,quiz,update,options,requestAI}} loading={busy||pending}/>:
      shown.length>0&&<>
        {ai&&<p>AI order · {ai.model} · {ai.elapsed_ms} ms</p>}
        <Lead key={shown[0].tmdb_id} m={shown[0]}/>
        {surprise?<button className="primary" disabled={pending} onClick={()=>{refresh(true);retry(attempt+1);}}><Dices size={18}/>{pending?"Finding a movie…":"Try again"}</button>:
          <Grid ranked movies={shown.slice(1)} original={ai?result.results:null}/>}
      </>}
  </div>;
}
