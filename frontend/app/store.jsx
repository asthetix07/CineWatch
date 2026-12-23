"use client";
import {createContext, useContext, useEffect, useState} from "react";

export function read(key, initial, session=false) {
  try { return JSON.parse((session ? sessionStorage : localStorage).getItem("cw."+key)) ?? initial; }
  catch { return initial; }
}
export function write(key,value,session=false) {
  try { (session ? sessionStorage : localStorage).setItem("cw."+key,JSON.stringify(value)); return true; }
  catch { return false; }
}

export const initial = {current_moods:[], desired_moods:["comfort"], partner_moods:[], preferences:{}};
export const lists = {saved:"Want to watch", watched:"Watched", liked:"Favorites", hidden:"Hidden"};
const Library = createContext(null);
export const useLibrary = () => useContext(Library);

export function LibraryProvider({children}) {
  const [items,setItems] = useState({});
  const [ready,setReady] = useState(false);
  const [warning,warn] = useState(false);
  useEffect(()=>{
    setItems(read("movies",{}));
    setReady(true);
    if ("serviceWorker" in navigator && process.env.NODE_ENV==="production") {
      navigator.serviceWorker.register("/sw.js").catch(()=>{});
    }
  },[]);
  function save(value) {
    setItems(value);
    warn(!write("movies",value));
  }
  function toggle(m,key) {
    const id = m.tmdb_id;
    const prev = items[id] || {};
    const {title, release_date, poster_url, genres, original_language, runtime, vote_average, moods} = m;
    const next = {...prev, movie:{tmdb_id:id,title,release_date,poster_url,genres,original_language,runtime,vote_average,moods},
      time:Date.now(),[key]:!prev[key]};
    if (key==="hidden" && next.hidden) next.liked = false;
    if (key==="liked" && next.liked) next.hidden = false;
    const copy = {...items,[id]:next};
    if (!Object.keys(lists).some(k=>next[k])) delete copy[id];
    save(copy);
  }
  return <Library.Provider value={{ready,items,toggle,save}}>
    {warning && <p role="alert">We can’t save changes in this browser. They’ll last only for this visit.</p>}
    {children}
  </Library.Provider>;
}

export function profile(quiz, items, extra=[]) {
  const {reference,...params} = quiz;
  const taste = {};
  const excluded = new Set(extra);
  for (const entry of Object.values(items)) {
    const m = entry.movie;
    if (entry.watched || entry.hidden) excluded.add(m.tmdb_id);
    const weight = entry.hidden ? -1 : entry.liked ? 1 : entry.saved ? .35 : 0;
    if (!weight) continue;
    for (const key of [...(m.genres||[]).map(g=>g.id),...(m.moods||[]),m.original_language].filter(Boolean)) {
      taste[key] = (taste[key]||0)+weight;
    }
  }
  for (const key in taste) taste[key] = Math.tanh(taste[key]/2);
  return {...params,reference_tmdb_id:reference?.tmdb_id, taste,excluded_movie_ids:[...excluded]};
}

export function homeProfile(quiz, items) {
  const liked_movie_ids=[], saved_movie_ids=[], excluded_movie_ids=[];
  // Watched favorites and bookmarks still describe taste. The server already
  // excludes every seed, so send each movie ID in just one list.
  for (const {movie,liked,saved,hidden,watched} of Object.values(items)) {
    if (!hidden && liked) liked_movie_ids.push(movie.tmdb_id);
    else if (!hidden && saved) saved_movie_ids.push(movie.tmdb_id);
    else if (hidden || watched) excluded_movie_ids.push(movie.tmdb_id);
  }
  if (!liked_movie_ids.length && !saved_movie_ids.length) {
    if (!quiz && Object.keys(items).length<5) return null;
    return {method:"hybrid",data:profile(quiz||initial,items)};
  }
  return {method:"personalized",data:{...profile(quiz||{},items),liked_movie_ids,saved_movie_ids,excluded_movie_ids}};
}

export async function post(method,data,signal) {
  const res = await fetch("/api/recommend/"+method,{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify(data),signal});
  if (!res.ok) throw new Error("Recommendations are unavailable. Check your filters or try again.");
  return res.json();
}
export function language(code) {
  if (!code) return "";
  if (code==="cn") return "Cantonese";
  try {return new Intl.DisplayNames(["en"],{type:"language"}).of(code);} catch {return code;}
}
export function useOptions(initialOptions=null) {
  const [options,set] = useState(initialOptions);
  useEffect(()=>{
    if(initialOptions) return;
    fetch("/api/moods").then(r=>r.ok?r.json():Promise.reject()).then(set).catch(()=>set({error:true}));
  },[initialOptions]);
  return options;
}
