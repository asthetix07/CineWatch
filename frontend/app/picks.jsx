"use client";
import {useState,useEffect,useRef} from "react";
import Link from "next/link";
import {SlidersHorizontal, Dices, Sparkles, ArrowUpRight, CircleHelp} from "lucide-react";
import {useLibrary,initial,post,profile,language,read,write,useOptions} from "./store";
import Dialog from "./dialog";
import {MovieButton,Grid,Actions,Meta,Why,Poster,reasonText} from "./ui";
import Skeleton from "./skeleton";
import {Artwork} from "./artwork";
import {MoodIcon} from "./moods";
import {useReorder} from "./motion";
import {Choices,Reference} from "./mood/quiz";

const names={hybrid:"For you",mood:"By mood",tfidf:"Similar stories",ai:"AI picks"};
const descriptions={
  hybrid:"Picks that balance your mood, genre preferences and viewer ratings.",
  tfidf:"Movies with storylines like the film you chose.",
  mood:"Movies that match how you want to feel tonight.",
  ai:"A second look at the same movies, based on the kind of evening you want."
};
const priorities={mood:"Mood",genre:"Genre",quality:"Viewer ratings",novelty:"Hidden gems",story:"Similar stories",personal:"Your taste"};
const filters={runtime:"movie length",period:"release year","excluded genres":"genres to skip"};

function Lead({m}) {
  return <div className="featured panel">
    <Artwork kind="art" src={m.backdrop_url}/>
    <MovieButton className="poster" aria-label={"View "+m.title} id={m.tmdb_id}><Poster priority m={m}/></MovieButton>
    <div className="essentials"><b>#1 · Tonight’s pick</b><h2>{m.title}</h2><Meta m={m}/>
      <div className="genres">{m.genres?.map(g=><span key={g.id}>{g.name}</span>)}</div>
      {m.vote_average>0&&<div className="score">★ {m.vote_average.toFixed(1)} {!!m.vote_count&&<small>· {m.vote_count.toLocaleString("en-US")} votes</small>}</div>}
    </div>
    <div className="synopsis">
      <p>{reasonText(m.reasons?.[0])}</p><Why m={m}/>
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
          {shared>0&&<RankChange before={match?.rank} now={m.rank}/>}
        </div>;
      })}
    </div>;
  }
  return <>
    <div className="panel settings">
      <details><summary>Choose a mood</summary>
      <Choices options={options.desired} value={quiz.desired_moods} update={v=>v.length && update({...quiz,desired_moods:v})}/>
      </details>
      <div className="reference"><Reference value={quiz.reference} update={v=>update({...quiz,reference:v})}/></div>
      <details className="weights"><summary>What matters most?</summary>
        <p>Move a slider to the right to make that choice more important.</p>
        {Object.entries(weights).filter(([k])=>k in result.weights).map(([k,w])=><label className="slider" key={k}>{priorities[k]}
          <input type="range" min="0" max="100" value={quiz.weights?.[k]??w}
            onChange={e=>update({...quiz,weights:{...quiz.weights,[k]:+e.target.value}})}/>
          <span aria-hidden="true">{quiz.weights?.[k]??w}</span></label>)}
        <button className="accent" onClick={()=>update({...quiz,weights:{}})}>Reset sliders</button>
      </details>
    </div>
    <div className="row methods" role="group" aria-label="Compare your picks with">
      {Object.keys(rankings).filter(k=>k!=="hybrid").map(k=><button key={k} data-method={k} className="chip" aria-pressed={active===k} onClick={()=>{select(k);side(true);}}>{names[k]}</button>)}
      {!ai&&<button className="primary" disabled={loading} onClick={()=>requestAI()}><Sparkles size={16}/>{loading?"Comparing…":"Compare with AI"}</button>}
    </div>
    <div className="switch" role="group" aria-label="Which list to show">
      <button aria-pressed={!mobile} onClick={()=>side(false)}>{names.hybrid}</button>
      <button aria-pressed={mobile} onClick={()=>side(true)}>{names[active]}</button>
    </div>
    <p className="overlap">{shared===0?"No movies appear on both lists.":shared===1?"One movie appears on both lists.":shared+" movies appear on both lists."}</p>
    <div className="columns" style={{"--rows":1+Math.max(rankings.hybrid.length,rankings[active].length)}}>{column("hybrid",active,false)}{column(active,"hybrid",true)}</div>
    <div className="row"><strong>Which list do you prefer?</strong>{["hybrid",active].map(k=><button className="chip" key={k} aria-pressed={voted===k} onClick={()=>{
      vote(k);write("votes",[...read("votes",[]),{choice:k,against:active}].slice(-200));
    }}>{names[k]}</button>)}</div>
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
  const [confirmAI,setConfirmAI]=useState(false);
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
    setConfirmAI(false);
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
  function requestAI(approved=false) {
    const current=version.current;
    if(pending || busy) return;
    if(!result.ai_available) {say("AI comparison is unavailable right now. You can still explore your picks.");return;}
    const key="ai.nemotron-3.5-rerank-8b."+result.catalog_version+"."+JSON.stringify(request);
    const hit=read(key,null,true);
    if(hit){setAI(hit);return;}
    if(!approved){setConfirmAI(true);return;}
    compare(current,key);
  }
  async function compare(current,key) {
    setBusy(true);say("");
    try {
      const r=await post("rerank",request);
      if(current!==version.current) return;
      if(r.fallback_used || r.catalog_version!==result.catalog_version) throw Error();
      write(key,r,true);setAI(r);
    } catch {if(current===version.current) say("AI comparison is unavailable right now. Your picks haven’t changed.");}
    finally {if(current===version.current)setBusy(false);}
  }
  const heading = <>
    {!lab&&<b>{quiz?.partner_moods?.length?"Movie night for two":"Cinewatch picks"}</b>}
    <div className="row picks-heading">
      <h1>{lab?"Recommendation Lab":surprise?"Your surprise pick":"Your picks for tonight"}</h1>
      {!surprise&&<Link href="/about" className="accent"><CircleHelp size={17}/> How it works</Link>}
    </div>
    {lab&&<p>Compare your picks with movies that match your mood, or choose a film to find similar stories.</p>}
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
    {quiz.reference&&!result.reference_available && <p>We couldn’t match that movie. These picks follow your mood and preferences.</p>}
    {prefs.company==="family"&&<p>Please check age ratings before watching.</p>}
    {!lab&&!surprise&&<div className="row controls refinements">
      <div className="refinement-options" role="group" aria-label="Refine recommendations">
      <button className="chip" aria-pressed={prefs.intensity==="light"} onClick={()=>update({...quiz,preferences:{...prefs,intensity:"light"}})}>Something lighter</button>
      <button className="chip" aria-pressed={quiz.desired_moods.includes("excitement")&&prefs.intensity==="intense"} onClick={()=>update({...quiz,desired_moods:["excitement"],preferences:{...prefs,intensity:"intense"}})}>More exciting</button>
      <button className="chip" aria-pressed={!!prefs.gems} onClick={()=>update({...quiz,preferences:{...prefs,gems:!prefs.gems}})}>Less mainstream</button>
      <button className="chip" disabled={prefs.max_runtime<=90 && !!prefs.max_runtime} onClick={()=>update({...quiz,preferences:{...prefs,max_runtime:prefs.max_runtime===120?90:120}})}>Shorter movies</button>
      </div>
      {!!shown.length && <button className="primary" disabled={busy||pending} onClick={()=>ai?setAI(null):requestAI()}><Sparkles size={16}/>{busy?"Comparing…":ai?"Show original picks":"Compare with AI"}</button>}
      <Link href="/surprise"><Dices size={17}/> Random pick</Link>
    </div>}
    {confirmAI&&<Dialog title="Compare with AI?" onDismiss={()=>setConfirmAI(false)}>
      <p>An outside service will look at movie descriptions and the kind of film you want. It keeps a record of what we send.</p>
      <p>We leave out your viewing history, saved lists and current feelings.</p>
      <form method="dialog" className="sheet-actions" onSubmit={e=>{if(e.nativeEvent.submitter?.value==="compare")requestAI(true);}}>
        <button className="secondary">Cancel</button>
        <button className="primary" value="compare" disabled={busy||pending}>Compare now</button>
      </form>
    </Dialog>}
    <span className="sr-only" role="status">{pending?"Updating recommendations":shown.length?shown.length+" results. Top pick is "+shown[0].title:"No matches"}</span>
    {busy&&<p className="notice comparing" role="status">Comparing… You can still browse your picks.</p>}
    {message&&<p role="status" className="notice">{message}</p>}
    {result.relax.length>0&&<p>For more choices, review {result.relax.map(k=>filters[k]||k).join(", ")}.</p>}
    {!shown.length && <p>No matches with these filters. <Link href="/mood?edit=1" className="accent">Adjust preferences</Link></p>}
    {lab?<Lab {...{result,ai,quiz,update,options,requestAI}} loading={busy||pending}/>:
      shown.length>0&&<>
        {ai&&<p>Showing AI picks. Switch back to see your original list.</p>}
        <Lead key={shown[0].tmdb_id} m={shown[0]}/>
        {surprise?<button className="primary" disabled={pending} onClick={()=>{refresh(true);retry(attempt+1);}}><Dices size={18}/>{pending?"Finding a movie…":"Try again"}</button>:
          <Grid ranked movies={shown.slice(1)} original={ai?result.results:null}/>}
      </>}
  </div>;
}
